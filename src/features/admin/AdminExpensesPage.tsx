import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatCurrency, formatShortDate, pluralize } from '../../utils/format';
import { Search, CreditCard, MoreVertical, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { listItemVariants, StaggerGroup } from '../../components/ui/Motion';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../context/ToastContext';
import { CategoryIcon } from '../../components/ui/CategoryIcon';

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

interface Group {
  id: string;
  name: string;
}

export const AdminExpensesPage: React.FC = () => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [loadError, setLoadError] = useState<string | null>(null);

  const categories = ['all', 'food', 'transport', 'entertainment', 'shopping', 'bills', 'travel', 'health', 'other'];

  const fetchData = useCallback(async () => {
    setLoadError(null);
    setLoading(true);
    try {
      const [expenseList, groupList] = await Promise.all([
        apiClient.adminListAllExpenses(),
        apiClient.listGroups(),
      ]);
      setExpenses(
        expenseList.map((e: any) => ({
          ...e,
          groupName: e.group?.name || 'Unknown group',
          paidByName: e.paidBy?.name || 'Unknown',
        }))
      );
      setGroups(groupList.map((g: any) => ({ id: g.id, name: g.name })));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load expenses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((expense) => {
      const matchesSearch =
        expense.title.toLowerCase().includes(search.toLowerCase()) ||
        expense.groupName?.toLowerCase().includes(search.toLowerCase()) ||
        expense.paidByName?.toLowerCase().includes(search.toLowerCase());
      const matchesGroup = !selectedGroupId || expense.groupId === selectedGroupId;
      const matchesCategory = selectedCategory === 'all' || expense.category.toUpperCase() === selectedCategory.toUpperCase();
      return matchesSearch && matchesGroup && matchesCategory;
    });
  }, [expenses, search, selectedGroupId, selectedCategory]);

  const totalAmount = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);

  const [clearingExpenses, setClearingExpenses] = useState(false);

  const handleClearExpenses = async (groupId: string) => {
    if (!confirm('Are you sure you want to delete ALL expenses in this group? This cannot be undone.')) {
      return;
    }
    setClearingExpenses(true);
    try {
      await apiClient.adminClearGroupExpenses(groupId);
      showToast({ variant: 'success', title: 'Expenses cleared' });
      // Refresh
      const [expenseList] = await Promise.all([
        apiClient.adminListAllExpenses(),
      ]);
      setExpenses(
        expenseList.map((e: any) => ({
          ...e,
          groupName: e.group?.name || 'Unknown group',
          paidByName: e.paidBy?.name || 'Unknown',
        }))
      );
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to clear expenses' });
    } finally {
      setClearingExpenses(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    try {
      await apiClient.deleteExpense(expenseId);
      showToast({ variant: 'success', title: 'Expense deleted' });
      setExpenses(expenses.filter((e) => e.id !== expenseId));
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Failed to delete expense',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg">
      {loadError && (
        <StateBanner
          variant="error"
          title="Could not load expenses"
          description={loadError}
          actionLabel="Retry"
          onAction={fetchData}
        />
      )}

      <PageHeading
        title="All Expenses"
        subtitle={`${filteredExpenses.length} ${pluralize(filteredExpenses.length, 'expense')} • ${formatCurrency(totalAmount)} total`}
        actions={
          <div className="flex items-center gap-gutter-sm">
            <span className="text-body-sm text-on-surface-variant">
              Showing {filteredExpenses.length} of {expenses.length}
            </span>
            {selectedGroupId && (
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 className="h-4 w-4 text-danger" />}
                onClick={() => handleClearExpenses(selectedGroupId)}
                disabled={clearingExpenses}
                aria-label="Clear all expenses in group"
              >
                Clear All Expenses
              </Button>
            )}
          </div>
        }
      />

      {/* Filters */}
      <Card>
        <CardContent className="p-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-md">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
              <input
                type="text"
                placeholder="Search expenses..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-10 pr-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
            </div>
            <select
              value={selectedGroupId || 'all'}
              onChange={(e) => setSelectedGroupId(e.target.value === 'all' ? null : e.target.value)}
              className="h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-gutter-md text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15"
            >
              <option value="all">All Groups</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-gutter-md text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'all' ? 'All Categories' : c.charAt(0).toUpperCase() + c.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {filteredExpenses.length > 0 ? (
        <Card>
          <CardContent className="p-0">
            <div className="space-y-0">
              <StaggerGroup className="space-y-0">
                {filteredExpenses.map((expense) => (
                  <motion.div key={expense.id} variants={listItemVariants}>
                    <div
                      className="p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors"
                    >
                  <div className="flex items-start gap-gutter-md min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                      <CategoryIcon category={expense.category} className="h-5 w-5 text-on-accent-tint" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface break-words">{expense.title}</p>
                          <p className="text-body-sm text-on-surface-variant break-words">
                            Paid by {expense.paidByName || 'Unknown'} • {expense.groupName || 'Unknown group'}
                          </p>
                        </div>
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            className="p-gutter-xs rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                            aria-label="More options"
                            onClick={() => setOpenMenuId(openMenuId === expense.id ? null : expense.id)}
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          {openMenuId === expense.id && (
                            <div className="absolute right-0 mt-gutter-xs w-48 rounded-md border border-outline-variant bg-surface-container-lowest shadow-lg py-gutter-xs z-50">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  navigate(`/member/expenses/${expense.id}`);
                                }}
                                className="w-full text-left p-gutter-sm text-on-surface hover:bg-surface-container-lowest transition-colors text-sm"
                              >
                                View Details
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  if (confirm('Delete this expense? It will be removed from active balances. Settlement history stays available.')) {
                                    handleDeleteExpense(expense.id);
                                  }
                                }}
                                className="w-full text-left p-gutter-sm text-danger hover:bg-danger-container/10 transition-colors text-sm"
                              >
                                Delete Expense
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-gutter-sm mt-gutter-sm">
                        <span
                          className="inline-flex items-center px-gutter-sm py-1 rounded-full text-label-sm font-label bg-surface-container-high text-on-surface-variant"
                        >
                          {expense.category}
                        </span>
                        <span
                          className="inline-flex items-center px-gutter-sm py-1 rounded-full text-label-sm font-label bg-accent-tint text-on-accent-tint"
                        >
                          {expense.splitMethod === 'equal' ? 'Equal' : 'Custom'}
                        </span>
                        <div className="text-right ml-auto">
                          <p className="text-body-lg font-title text-on-surface money tabular-nums leading-tight">
                            {formatCurrency(expense.amount)}
                          </p>
                          <p className="text-body-sm text-on-surface-variant">{formatShortDate(expense.date)}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
              ))}
            </StaggerGroup>
          </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            {!loadError && (
              <EmptyState
                icon={<CreditCard className="h-5 w-5 text-on-surface-variant" />}
                title="No expenses found"
                description={search ? 'Try adjusting your search or filters' : selectedCategory !== 'all' ? 'No expenses match your filters' : 'No expenses in the system yet'}
              />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};