import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { StateBanner } from '../../components/ui/StateBanner';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { formatCurrency, formatRelativeDate, formatShortDate } from '../../utils/format';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  ReceiptText,
  RotateCcw,
  Search,
  Wallet,
  XCircle,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { StaggerGroup, memberListItemVariants } from '../../components/ui/Motion';
import { MonthlyActivitySummary } from './MonthlyActivitySummary';

type FilterType = 'all' | 'expenses' | 'settlements' | 'payments';
type DatePreset = 'all' | '7d' | '30d' | 'month' | 'custom';
type ItemKind = 'expense' | 'settlement' | 'payment';
type Direction = 'neutral' | 'in' | 'out';
type StatusKind = 'completed' | 'partial' | 'pending' | 'rejected' | 'expense';

interface ActivityItem {
  key: string;
  kind: ItemKind;
  id: string;
  date: string;
  title: string;
  description: string;
  amount: number;
  direction: Direction;
  status: StatusKind;
  groupId: string;
  groupName: string;
  memberNames: string[];
  searchText: string;
  raw: any;
}

const PAGE_SIZE = 20;
const FILTER_TABS: { value: FilterType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'expenses', label: 'Expenses' },
  { value: 'settlements', label: 'Settlements' },
  { value: 'payments', label: 'Payments' },
];

function normalizeStatus(value: unknown): StatusKind {
  const status = String(value || '').toLowerCase();
  if (status === 'completed' || status === 'confirmed') return 'completed';
  if (status === 'partial') return 'partial';
  if (status === 'rejected') return 'rejected';
  if (status === 'expense') return 'expense';
  return 'pending';
}

function statusLabel(status: StatusKind): string {
  switch (status) {
    case 'completed':
      return 'Completed';
    case 'partial':
      return 'Partial';
    case 'rejected':
      return 'Rejected';
    case 'expense':
      return 'Expense';
    default:
      return 'Pending';
  }
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateKey(value: unknown): string {
  const date = toDate(value);
  if (!date) return 'unknown';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function dateLabel(key: string): string {
  if (key === 'unknown') return 'Unknown date';
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date();
  const todayKey = dateKey(today);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (key === todayKey) return 'Today';
  if (key === dateKey(yesterday)) return 'Yesterday';
  return formatShortDate(date.toISOString());
}

function formatFullDate(value: unknown): string {
  const date = toDate(value);
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function hasStatusVisual(status: StatusKind): boolean {
  return status !== 'expense';
}

const statusStyles: Record<Exclude<StatusKind, 'expense'>, string> = {
  completed: 'bg-success-container text-on-success-container',
  partial: 'bg-warning-container text-on-warning-container',
  pending: 'bg-warning-container text-on-warning-container',
  rejected: 'bg-danger-container text-on-danger-container',
};

const StatusBadge: React.FC<{ status: StatusKind; reducedMotion: boolean }> = ({ status, reducedMotion }) => {
  if (!hasStatusVisual(status)) return null;
  const Icon = status === 'completed' ? CheckCircle2 : status === 'rejected' ? XCircle : Clock;
  return (
    <motion.span
      key={status}
      initial={reducedMotion ? false : { opacity: 0, y: 2 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-label-sm font-label shrink-0 ${
        statusStyles[status as Exclude<StatusKind, 'expense'>]
      }`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {statusLabel(status)}
    </motion.span>
  );
};

export const TransactionHistoryPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [filter, setFilter] = useState<FilterType>('all');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [selectedMember, setSelectedMember] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDateValue, setToDateValue] = useState('');
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedItem, setSelectedItem] = useState<ActivityItem | null>(null);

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

  const isCurrentUser = (member?: { userId?: string; name?: string } | null, name?: string) => {
    if (!user) return false;
    if (member?.userId && member.userId === user.id) return true;
    return Boolean(name && name === user.name);
  };

  const allItems = useMemo<ActivityItem[]>(() => {
    const items: ActivityItem[] = [];

    expenses.forEach((expense) => {
      const memberNames = new Set<string>();
      if (expense.paidByName) memberNames.add(expense.paidByName);
      if (Array.isArray(expense.shares)) {
        expense.shares.forEach((share: any) => {
          if (share?.member?.name) memberNames.add(share.member.name);
        });
      }
      const title = expense.title || 'Expense';
      const description = expense.paidByName ? `Paid by ${expense.paidByName}` : 'Expense';
      const amount = Number(expense.amount ?? 0);
      items.push({
        key: `expense-${expense.id}`,
        kind: 'expense',
        id: expense.id,
        date: expense.date || expense.createdAt,
        title,
        description,
        amount,
        direction: 'neutral',
        status: 'expense',
        groupId: expense.groupId,
        groupName: expense.groupName || 'Unknown group',
        memberNames: Array.from(memberNames),
        searchText: [title, description, expense.groupName, expense.category, expense.description, ...memberNames]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
        raw: expense,
      });
    });

    settlements.forEach((settlement) => {
      const fromName = settlement.fromMemberName || settlement.fromMember?.name || '';
      const toName = settlement.toMemberName || settlement.toMember?.name || '';
      const fromMatches = isCurrentUser(settlement.fromMember, settlement.fromMemberName);
      const toMatches = isCurrentUser(settlement.toMember, settlement.toMemberName);
      const direction: Direction = toMatches && !fromMatches ? 'in' : fromMatches ? 'out' : 'neutral';
      const memberNames = new Set<string>();
      [fromName, toName].forEach((name) => name && memberNames.add(name));
      if (settlement.expense && (settlement.expense.paidBy?.name || settlement.expense.paidByName)) {
        memberNames.add(settlement.expense.paidBy?.name || settlement.expense.paidByName);
      }
      const title = settlement.expenseTitle || settlement.expense?.title || 'Settlement';
      const description = fromName || toName
        ? `${fromName || 'Someone'} → ${toName || 'someone'}`
        : 'Settlement';
      const amount = Number(settlement.amount ?? 0);
      const status = normalizeStatus(settlement.status);
      items.push({
        key: `settlement-${settlement.id}`,
        kind: 'settlement',
        id: settlement.id,
        date: settlement.createdAt,
        title,
        description,
        amount,
        direction,
        status,
        groupId: settlement.groupId,
        groupName: settlement.groupName || settlement.group?.name || 'Unknown group',
        memberNames: Array.from(memberNames),
        searchText: [title, description, settlement.groupName, status, fromName, toName, settlement.notes]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
        raw: settlement,
      });

      const payments = Array.isArray(settlement.payments) ? settlement.payments : [];
      payments.forEach((payment: any) => {
        const payerName = payment.member?.name || fromName || 'Someone';
        const method = String(payment.method || '').toLowerCase().replace(/_/g, ' ');
        const title = fromName || toName ? `Payment to ${toName || 'member'}` : 'Settlement payment';
        const description = method
          ? `${payerName} paid by ${method}${payment.reference ? ` · ${payment.reference}` : ''}`
          : `${payerName} → ${toName || 'member'}`;
        const paymentMemberNames = new Set<string>();
        [payerName, toName].forEach((name) => name && paymentMemberNames.add(name));
        const paymentStatus = normalizeStatus(payment.status);
        const amount = Number(payment.amount ?? 0);
        items.push({
          key: `payment-${payment.id}`,
          kind: 'payment',
          id: payment.id,
          date: payment.paidAt || payment.createdAt || settlement.createdAt,
          title,
          description,
          amount,
          direction,
          status: paymentStatus,
          groupId: settlement.groupId,
          groupName: settlement.groupName || settlement.group?.name || 'Unknown group',
          memberNames: Array.from(paymentMemberNames),
          searchText: [title, description, settlement.groupName, paymentStatus, payerName, toName, payment.reference]
            .filter(Boolean)
            .join(' ')
            .toLowerCase(),
          raw: { payment, settlement },
        });
      });
    });

    return items.sort((a, b) => {
      const ta = toDate(a.date)?.getTime() ?? 0;
      const tb = toDate(b.date)?.getTime() ?? 0;
      return tb - ta;
    });
  }, [expenses, settlements, user]);

  const memberOptions = useMemo(() => {
    const names = new Set<string>();
    allItems.forEach((item) => item.memberNames.forEach((name) => names.add(name)));
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [allItems]);

  const dateBounds = useMemo(() => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    let start: Date | null = null;
    if (datePreset === '7d') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    } else if (datePreset === '30d') {
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    } else if (datePreset === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (datePreset === 'custom') {
      const from = fromDate ? new Date(`${fromDate}T00:00:00`) : null;
      const to = toDateValue ? new Date(`${toDateValue}T23:59:59.999`) : null;
      return {
        start: from && !Number.isNaN(from.getTime()) ? from : null,
        end: to && !Number.isNaN(to.getTime()) ? to : end,
      };
    }
    return { start, end };
  }, [datePreset, fromDate, toDateValue]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (filter === 'expenses' && item.kind !== 'expense') return false;
      if (filter === 'settlements' && item.kind !== 'settlement') return false;
      if (filter === 'payments' && item.kind !== 'payment') return false;
      if (selectedGroupId !== 'all' && item.groupId !== selectedGroupId) return false;
      if (selectedMember !== 'all' && !item.memberNames.includes(selectedMember)) return false;
      if (query && !item.searchText.includes(query)) return false;
      const date = toDate(item.date);
      if (date) {
        if (dateBounds.start && date.getTime() < dateBounds.start.getTime()) return false;
        if (dateBounds.end && date.getTime() > dateBounds.end.getTime()) return false;
      }
      return true;
    });
  }, [allItems, filter, selectedGroupId, selectedMember, dateBounds, search]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filter, selectedGroupId, selectedMember, datePreset, fromDate, toDateValue, search]);

  const visibleItems = filteredItems.slice(0, visibleCount);
  const hasMore = filteredItems.length > visibleItems.length;

  const groupedItems = useMemo(() => {
    const map = new Map<string, ActivityItem[]>();
    visibleItems.forEach((item) => {
      const key = dateKey(item.date);
      const bucket = map.get(key) ?? [];
      bucket.push(item);
      map.set(key, bucket);
    });
    return Array.from(map.entries());
  }, [visibleItems]);

  const hasActiveFilters =
    filter !== 'all' ||
    selectedGroupId !== 'all' ||
    selectedMember !== 'all' ||
    datePreset !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDateValue) ||
    Boolean(search.trim());

  const clearFilters = () => {
    setFilter('all');
    setSelectedGroupId('all');
    setSelectedMember('all');
    setDatePreset('all');
    setFromDate('');
    setToDateValue('');
    setSearch('');
  };

  const iconFor = (item: ActivityItem) => {
    if (item.kind === 'expense') {
      return (
        <span className="w-9 h-9 rounded-xl bg-accent-tint flex items-center justify-center shrink-0">
          <CategoryIcon category={item.raw?.category} className="h-[18px] w-[18px] text-on-accent-tint" aria-hidden="true" />
        </span>
      );
    }
    if (item.kind === 'payment') {
      return (
        <span className="w-9 h-9 rounded-xl bg-surface-container-high flex items-center justify-center shrink-0">
          <Wallet className="h-[18px] w-[18px] text-on-surface-variant" aria-hidden="true" />
        </span>
      );
    }
    if (item.direction === 'in') {
      return (
        <span className="w-9 h-9 rounded-xl bg-success-container flex items-center justify-center shrink-0">
          <ArrowDownLeft className="h-[18px] w-[18px] text-success" aria-hidden="true" />
        </span>
      );
    }
    if (item.direction === 'out') {
      return (
        <span className="w-9 h-9 rounded-xl bg-danger-container flex items-center justify-center shrink-0">
          <ArrowUpRight className="h-[18px] w-[18px] text-danger" aria-hidden="true" />
        </span>
      );
    }
    return (
      <span className="w-9 h-9 rounded-xl bg-warning-container flex items-center justify-center shrink-0">
        <Wallet className="h-[18px] w-[18px] text-warning" aria-hidden="true" />
      </span>
    );
  };

  const amountFor = (item: ActivityItem) => {
    if (item.kind === 'expense') return formatCurrency(item.amount);
    if (item.direction === 'in') return `+${formatCurrency(item.amount)}`;
    if (item.direction === 'out') return `-${formatCurrency(item.amount)}`;
    return formatCurrency(item.amount);
  };

  const amountClass = (item: ActivityItem) => {
    if (item.direction === 'in') return 'text-success';
    if (item.direction === 'out') return 'text-danger';
    return 'text-on-surface';
  };

  const kindLabel = (item: ActivityItem) => {
    if (item.kind === 'expense') return 'Expense';
    if (item.kind === 'payment') return 'Payment';
    return item.direction === 'in' ? 'Settlement received' : item.direction === 'out' ? 'Settlement paid' : 'Settlement';
  };

  const detailPayments = (item: ActivityItem): any[] => {
    if (item.kind === 'payment') return [item.raw.payment];
    if (item.kind === 'settlement') return Array.isArray(item.raw?.payments) ? item.raw.payments : [];
    return [];
  };

  const detailRows: Array<{ label: string; value: string }> = selectedItem
    ? [
        { label: 'Type', value: kindLabel(selectedItem) },
        { label: 'Group', value: selectedItem.groupName },
        { label: 'Date', value: formatFullDate(selectedItem.date) },
        { label: 'Amount', value: formatCurrency(selectedItem.amount) },
        ...(selectedItem.kind === 'expense'
          ? [
              { label: 'Paid by', value: selectedItem.raw?.paidByName || 'Unknown' },
              ...(selectedItem.raw?.category ? [{ label: 'Category', value: String(selectedItem.raw.category) }] : []),
              ...(selectedItem.raw?.description ? [{ label: 'Description', value: selectedItem.raw.description }] : []),
            ]
          : selectedItem.kind === 'settlement'
            ? [
                { label: 'From', value: selectedItem.raw?.fromMemberName || selectedItem.raw?.fromMember?.name || 'Unknown' },
                { label: 'To', value: selectedItem.raw?.toMemberName || selectedItem.raw?.toMember?.name || 'Unknown' },
                ...(selectedItem.raw?.status ? [{ label: 'Status', value: statusLabel(selectedItem.status) }] : []),
                ...(selectedItem.raw?.notes ? [{ label: 'Notes', value: selectedItem.raw.notes }] : []),
              ]
            : [
                {
                  label: 'Paid by',
                  value:
                    selectedItem.raw?.payment?.member?.name ||
                    selectedItem.raw?.settlement?.fromMemberName ||
                    'Unknown',
                },
                {
                  label: 'Paid to',
                  value: selectedItem.raw?.settlement?.toMemberName || 'Unknown',
                },
                { label: 'Status', value: statusLabel(selectedItem.status) },
                ...(selectedItem.raw?.payment?.method
                  ? [{ label: 'Method', value: String(selectedItem.raw.payment.method).toUpperCase() }]
                  : []),
                ...(selectedItem.raw?.payment?.reference
                  ? [{ label: 'Reference', value: selectedItem.raw.payment.reference }]
                  : []),
                ...(selectedItem.raw?.payment?.notes
                  ? [{ label: 'Notes', value: selectedItem.raw.payment.notes }]
                  : []),
              ]),
      ]
    : [];

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg">
      <PageHeading title="Activity" subtitle="Your expense and settlement history" />

      <MonthlyActivitySummary />

      {loading ? (
        <>
          <Card>
            <CardContent className="p-gutter-md space-y-gutter-sm">
              <div className="h-11 rounded-lg bg-surface-container-high shimmer" />
              <div className="h-11 rounded-lg bg-surface-container-high shimmer" />
            </CardContent>
          </Card>
          <LoadingSkeleton variant="list" rows={6} />
        </>
      ) : (
        <>
      {loadError && (
        <StateBanner
          variant="error"
          title="Could not load activity"
          description={loadError}
          actionLabel="Retry"
          onAction={() => setReloadToken((value) => value + 1)}
        />
      )}

      {/* Search and filters */}
      <Card>
        <CardContent className="p-gutter-md space-y-gutter-sm">
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, member, group..."
              aria-label="Search transactions"
              className="w-full h-11 pl-10 pr-gutter-md rounded-lg border border-outline-variant bg-surface-container-low text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/15 outline-none"
            />
          </div>

          <div className="flex items-center gap-gutter-sm">
            <div
              className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-4 gap-1 bg-surface-container-low rounded-lg p-1"
              role="tablist"
              aria-label="Transaction type"
            >
              {FILTER_TABS.map((tab) => {
                const active = filter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-pressed={active}
                    onClick={() => setFilter(tab.value)}
                    className={[
                      'flex-1 min-h-11 sm:min-h-10 px-3 rounded-md text-label-md font-label whitespace-nowrap transition-colors duration-state-change focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                      active
                        ? 'bg-accent text-on-accent font-semibold'
                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container',
                    ].join(' ')}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm">
            {groups.length > 1 && (
              <label className="relative block min-w-0">
                <span className="visually-hidden">Filter by group</span>
                <select
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  aria-label="Filter by group"
                  className="w-full h-11 appearance-none rounded-lg border border-outline-variant bg-surface-container-low pl-3 pr-8 text-body-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15 outline-none"
                >
                  <option value="all">All groups</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant pointer-events-none"
                  aria-hidden="true"
                />
              </label>
            )}

            <label className="relative block min-w-0">
              <span className="visually-hidden">Filter by member</span>
              <select
                value={selectedMember}
                onChange={(e) => setSelectedMember(e.target.value)}
                aria-label="Filter by member"
                className="w-full h-11 appearance-none rounded-lg border border-outline-variant bg-surface-container-low pl-3 pr-8 text-body-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15 outline-none"
              >
                <option value="all">All members</option>
                {memberOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant pointer-events-none"
                aria-hidden="true"
              />
            </label>

            <label className="relative block min-w-0 col-span-2 sm:col-span-1">
              <span className="visually-hidden">Filter by date range</span>
              <select
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value as DatePreset)}
                aria-label="Filter by date range"
                className="w-full h-11 appearance-none rounded-lg border border-outline-variant bg-surface-container-low pl-3 pr-8 text-body-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15 outline-none"
              >
                <option value="all">All time</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="month">This month</option>
                <option value="custom">Custom range</option>
              </select>
              <ChevronDown
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant pointer-events-none"
                aria-hidden="true"
              />
            </label>
          </div>

          {datePreset === 'custom' && (
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="block min-w-0">
                <span className="block text-label-sm font-label text-on-surface-variant mb-1">From</span>
                <input
                  type="date"
                  value={fromDate}
                  max={toDateValue || undefined}
                  onChange={(e) => setFromDate(e.target.value)}
                  aria-label="From date"
                  className="w-full h-11 rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15 outline-none"
                />
              </label>
              <label className="block min-w-0">
                <span className="block text-label-sm font-label text-on-surface-variant mb-1">To</span>
                <input
                  type="date"
                  value={toDateValue}
                  min={fromDate || undefined}
                  onChange={(e) => setToDateValue(e.target.value)}
                  aria-label="To date"
                  className="w-full h-11 rounded-lg border border-outline-variant bg-surface-container-low px-3 text-body-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15 outline-none"
                />
              </label>
            </div>
          )}

          {hasActiveFilters && (
            <div className="flex items-center justify-between gap-gutter-sm pt-0.5">
              <span className="text-label-sm font-label text-on-surface-variant">
                {filteredItems.length} {filteredItems.length === 1 ? 'transaction' : 'transactions'}
              </span>
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-2 rounded-md text-label-sm font-label text-primary hover:bg-surface-container transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Clear filters
              </button>
            </div>
          )}
        </CardContent>
      </Card>

      {filteredItems.length > 0 ? (
        <div className="space-y-gutter-md">
          {groupedItems.map(([key, items]) => (
            <motion.section
              key={key}
              layout={prefersReducedMotion ? false : 'position'}
              aria-label={dateLabel(key)}
              className="space-y-gutter-sm"
            >
              <div className="flex items-center gap-gutter-sm">
                <h2 className="text-label-md font-label text-on-surface-variant whitespace-nowrap">
                  {dateLabel(key)}
                </h2>
                <span className="text-label-sm font-label text-on-surface-variant/80">
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                </span>
                <div className="flex-1 h-px bg-outline-variant" aria-hidden="true" />
              </div>

              <Card>
                <CardContent className="p-0">
                  <StaggerGroup respectReducedMotion className="divide-y divide-outline-variant/50">
                    {items.map((item) => (
                      <motion.div key={item.key} variants={memberListItemVariants}>
                        <motion.button
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          whileTap={prefersReducedMotion ? undefined : { scale: 0.995 }}
                          className="w-full flex items-center gap-gutter-sm px-gutter-md py-2.5 text-left transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                          aria-label={`${kindLabel(item)}: ${item.title}, ${formatCurrency(item.amount)}`}
                        >
                          {iconFor(item)}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-gutter-sm min-w-0">
                              <p className="text-body-md font-medium text-on-surface leading-snug break-words min-w-0 flex-1">
                                {item.title}
                              </p>
                              <p className={`text-body-md font-title money tabular-nums shrink-0 ${amountClass(item)}`}>
                                {amountFor(item)}
                              </p>
                            </div>
                            <div className="flex items-center gap-gutter-sm min-w-0 mt-0.5">
                              <p className="text-body-sm text-on-surface-variant truncate min-w-0 flex-1">
                                {item.description}
                                <span className="text-on-surface-variant/70"> · {item.groupName}</span>
                              </p>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="hidden sm:inline text-label-sm font-label text-on-surface-variant/80 whitespace-nowrap">
                                  {formatRelativeDate(item.date)}
                                </span>
                                <StatusBadge status={item.status} reducedMotion={Boolean(prefersReducedMotion)} />
                              </div>
                            </div>
                          </div>
                        </motion.button>
                      </motion.div>
                    ))}
                  </StaggerGroup>
                </CardContent>
              </Card>
            </motion.section>
          ))}

          {hasMore && (
            <div className="flex justify-center pt-gutter-xs">
              <Button
                variant="tertiary"
                size="sm"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              >
                Load more ({filteredItems.length - visibleItems.length} left)
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Card>
          <CardContent className="py-gutter-lg">
            <EmptyState
              icon={<ReceiptText className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />}
              title={hasActiveFilters ? 'No matching transactions' : 'No activity yet'}
              description={
                hasActiveFilters
                  ? 'Try another search, member, group, or date range.'
                  : 'Expenses and settlements will appear here.'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="secondary" size="sm" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      )}

      {/* Transaction detail modal */}
      <Modal
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={selectedItem ? kindLabel(selectedItem) : 'Transaction'}
        description={selectedItem ? selectedItem.title : undefined}
        size="sm"
        footer={
          selectedItem?.kind === 'expense' ? (
            <Button
              size="sm"
              onClick={() => {
                const id = selectedItem.id;
                setSelectedItem(null);
                navigate(`/member/expenses/${id}`);
              }}
            >
              Open expense
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setSelectedItem(null)}>
              Close
            </Button>
          )
        }
      >
        {selectedItem && (
          <div className="space-y-gutter-md">
            <div className="rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md flex items-center justify-between gap-gutter-md">
              <div className="min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">{kindLabel(selectedItem)}</p>
                <p className="text-body-md font-medium text-on-surface break-words">{selectedItem.title}</p>
              </div>
              <p className={`text-headline-md font-display money tabular-nums shrink-0 ${amountClass(selectedItem)}`}>
                {amountFor(selectedItem)}
              </p>
            </div>

            <dl className="divide-y divide-outline-variant/60">
              {detailRows.map((row) => (
                <div key={row.label} className="flex items-start justify-between gap-gutter-md py-2">
                  <dt className="text-body-sm text-on-surface-variant shrink-0">{row.label}</dt>
                  <dd className="text-body-sm font-medium text-on-surface text-right break-words min-w-0">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>

            {detailPayments(selectedItem).length > 0 && (
              <div>
                <p className="text-label-md font-label text-on-surface-variant mb-gutter-sm">
                  Payments {selectedItem.kind === 'settlement' ? `(${detailPayments(selectedItem).length})` : ''}
                </p>
                <div className="space-y-gutter-sm">
                  {detailPayments(selectedItem).map((payment: any) => {
                    const paymentStatus = normalizeStatus(payment.status);
                    const method = String(payment.method || '').toLowerCase().replace(/_/g, ' ');
                    return (
                      <div
                        key={payment.id}
                        className="flex items-center justify-between gap-gutter-sm rounded-lg border border-outline-variant bg-surface-container-low p-gutter-sm"
                      >
                        <div className="min-w-0">
                          <p className="text-body-sm font-medium text-on-surface truncate">
                            {payment.member?.name || 'Member'}
                            {method ? ` · ${method}` : ''}
                          </p>
                          <p className="text-body-xs text-on-surface-variant truncate">
                            {formatFullDate(payment.paidAt)}
                            {payment.reference ? ` · ${payment.reference}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-body-sm font-medium text-on-surface money tabular-nums">
                            {formatCurrency(Number(payment.amount ?? 0))}
                          </p>
                          <StatusBadge status={paymentStatus} reducedMotion={Boolean(prefersReducedMotion)} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
        </>
      )}
    </div>
  );
};
