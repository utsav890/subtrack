import React, { useEffect, useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency, formatRelativeDate, formatShortDate } from '../../utils/format';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { ArrowRight, CheckCircle, Clock } from 'lucide-react';
import { motion } from 'framer-motion';
import { memberListItemVariants, StaggerGroup } from '../../components/ui/Motion';
import { StateBanner } from '../../components/ui/StateBanner';

interface Expense {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  category: string;
  date: string;
  paidBy: string;
  participants: string[];
  splitMethod: string;
  shares: Array<{ memberId: string; amount: number; paid: boolean; paidAt?: string }>;
  description?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  paidByName?: string;
  groupName?: string;
}

interface Settlement {
  id: string;
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amount: number;
  expenseId?: string;
  status: 'pending' | 'partial' | 'completed';
  notes?: string;
  createdAt: string;
  completedAt?: string;
  fromMemberName?: string;
  toMemberName?: string;
  expenseTitle?: string;
  groupName?: string;
}

type FilterType = 'all' | 'expenses' | 'settlements' | 'payments';

export const TransactionHistoryPage: React.FC = () => {
  const { user } = useAuth();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterType>('all');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setLoadError(null);
        const groupList = await apiClient.listGroups();
        const [expenseLists, settlementLists] = await Promise.all([
          Promise.all(groupList.map((group) => apiClient.listGroupExpenses(group.id).catch(() => []))),
          Promise.all(groupList.map((group) => apiClient.listGroupSettlements(group.id).catch(() => []))),
        ]);
        const allExpenses = groupList.flatMap((group, index) =>
          expenseLists[index].map((expense: any) => ({
            ...expense,
            groupName: expense.groupName || group.name,
          })),
        );
        const allSettlements = groupList.flatMap((group, index) =>
          settlementLists[index].map((settlement: any) => ({
            ...settlement,
            groupName: settlement.groupName || settlement.group?.name || group.name,
          })),
        );
        setExpenses(allExpenses);
        setSettlements(allSettlements);
        setGroups(groupList);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load activity');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [reloadToken]);

  const filteredItems = useMemo(() => {
    let items: Array<{ type: 'expense' | 'settlement'; data: any; date: string }> = [];

    if (filter === 'all' || filter === 'expenses') {
      expenses.forEach((expense) => {
        if (!selectedGroupId || expense.groupId === selectedGroupId) {
          items.push({
            type: 'expense',
            data: expense,
            date: expense.date,
          });
        }
      });
    }

    if (filter === 'all' || filter === 'settlements' || filter === 'payments') {
      settlements.forEach((settlement) => {
        if (!selectedGroupId || settlement.groupId === selectedGroupId) {
          items.push({
            type: 'settlement',
            data: settlement,
            date: settlement.createdAt,
          });
        }
      });
    }

    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [expenses, settlements, filter, selectedGroupId]);

  const groupByDate = (items: typeof filteredItems) => {
    const groups: Record<string, typeof items> = {};
    items.forEach((item) => {
      const date = formatShortDate(item.date);
      if (!groups[date]) groups[date] = [];
      groups[date].push(item);
    });
    return groups;
  };

  const groupedItems = groupByDate(filteredItems);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Activity"
        subtitle="Your expense and settlement history"
      />

      {loadError && (
        <StateBanner
          variant="error"
          title="Could not load activity"
          description={loadError}
          actionLabel="Retry"
          onAction={() => setReloadToken((value) => value + 1)}
        />
      )}

      {/* Filters */}
      <Card>
        <CardContent className="p-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-md">
            <div className="flex flex-wrap gap-gutter-xs bg-surface-container-lowest rounded-lg p-1">
              {(['all', 'expenses', 'settlements', 'payments'] as FilterType[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  aria-pressed={filter === f}
                  className={[
                  'min-h-11 px-gutter-sm rounded-md text-label-sm font-label transition-colors duration-state-change',
                    filter === f
                      ? 'bg-accent text-on-accent'
                      : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container',
                  ].join(' ')}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            {groups.length > 1 && (
              <select
                value={selectedGroupId || 'all'}
                onChange={(e) => setSelectedGroupId(e.target.value === 'all' ? null : e.target.value)}
                className="min-h-11 rounded-lg border border-outline-variant bg-surface-container-lowest px-gutter-md text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                <option value="all">All Groups</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </CardContent>
      </Card>

      {filteredItems.length > 0 ? (
        <div className="space-y-gutter-lg">
          {Object.entries(groupedItems).map(([date, items]) => (
            <div key={date} className="space-y-gutter-md">
              <div className="flex items-center gap-gutter-md text-label-md font-label text-on-surface-variant">
                <div className="flex-1 h-px bg-outline-variant" />
                <span className="whitespace-nowrap">{date}</span>
                <div className="flex-1 h-px bg-outline-variant" />
              </div>
              <Card>
                <CardContent className="p-0">
                  <div className="space-y-0">
                    <StaggerGroup respectReducedMotion className="space-y-0">
                      {items.map((item) => (
                        <motion.div key={`${item.type}-${item.data.id}`} variants={memberListItemVariants}>
                          <div
                            className="flex flex-col items-start gap-gutter-sm p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors sm:flex-row sm:items-center sm:justify-between"
                          >
                        <div className="flex items-center gap-gutter-md min-w-0">
                          {item.type === 'expense' ? (
                            <div className="w-10 h-10 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                              <CategoryIcon category={item.data.category} className="h-5 w-5 text-on-accent-tint" aria-hidden="true" />
                            </div>
                          ) : (
                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                              item.data.status === 'completed'
                                ? 'bg-success-container/20 text-success'
                                : 'bg-warning-container/20 text-warning'
                            }`}>
                              {item.data.status === 'completed' ? (
                                <CheckCircle className="h-5 w-5" />
                              ) : (
                                <Clock className="h-5 w-5" />
                              )}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-body-md font-medium text-on-surface truncate">
                              {item.data.title || item.data.expenseTitle || 'Settlement'}
                            </p>
                            <p className="text-body-sm text-on-surface-variant truncate">
                              {item.data.groupName || 'Unknown group'}
                              {item.data.paidByName && ` • Paid by ${item.data.paidByName}`}
                              {item.data.fromMemberName && item.data.toMemberName && (
                                <>
                                  {' • '}
                                  {item.data.fromMemberName === user?.name ? 'You paid' : item.data.fromMemberName}
                                  {' '}
                                  <ArrowRight className="h-3 w-3 inline" />
                                  {' '}
                                  {item.data.toMemberName === user?.name ? 'you' : item.data.toMemberName}
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="text-left sm:ml-gutter-md sm:text-right">
                          <p className={`text-body-lg font-title money tabular-nums ${
                            item.type === 'expense'
                              ? 'text-on-surface'
                              : item.data.status === 'completed'
                              ? 'text-success'
                              : 'text-warning'
                          }`}>
                            {item.type === 'expense'
                              ? formatCurrency(item.data.amount)
                              : item.data.fromMemberName === user?.name
                              ? `-${formatCurrency(item.data.amount)}`
                              : `+${formatCurrency(item.data.amount)}`}
                          </p>
                          <p className="text-body-sm text-on-surface-variant">
                            {formatRelativeDate(item.date)}
                          </p>
                        </div>
                      </div>
                        </motion.div>
                      ))}
                    </StaggerGroup>
                  </div>
                </CardContent>
              </Card>
            </div>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            <EmptyState
              icon={<span className="material-symbols-outlined text-[24px] text-on-surface-variant">receipt_long</span>}
              title="No activity yet"
              description={filter !== 'all' ? `No ${filter} found` : 'Expenses and settlements will appear here'}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
};