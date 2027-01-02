import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownWideNarrow,
  Check,
  CreditCard,
  Edit,
  Eye,
  MoreVertical,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Input, Select, Textarea } from '../../components/ui/FormControls';
import { CategoryIcon, CATEGORY_LABELS } from '../../components/ui/CategoryIcon';
import { PageWrap, listItemVariants, StaggerGroup } from '../../components/ui/Motion';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatShortDate, pluralize } from '../../utils/format';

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

type SortKey = 'newest' | 'oldest' | 'amount-desc' | 'amount-asc' | 'payer' | 'category' | 'group';

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'amount-desc', label: 'Highest amount' },
  { value: 'amount-asc', label: 'Lowest amount' },
  { value: 'payer', label: 'Payer' },
  { value: 'category', label: 'Category' },
  { value: 'group', label: 'Group' },
];

const CATEGORIES = ['all', 'food', 'transport', 'entertainment', 'shopping', 'bills', 'travel', 'health', 'other'];

function categoryKey(category: string): string {
  return String(category || 'other').toLowerCase();
}

function categoryLabel(category: string): string {
  const key = categoryKey(category);
  return CATEGORY_LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

function expenseTime(expense: Expense): number {
  const date = new Date(expense.date || expense.createdAt || '').getTime();
  return Number.isFinite(date) ? date : 0;
}

function formatPercent(value: number): string {
  return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value)}%`;
}

interface EditFormState {
  title: string;
  amount: string;
  category: string;
  date: string;
  description: string;
}

export const AdminExpensesPage: React.FC = () => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingExpenses, setClearingExpenses] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editForm, setEditForm] = useState<EditFormState>({
    title: '',
    amount: '',
    category: 'other',
    date: '',
    description: '',
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [loadError, setLoadError] = useState<string | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const reducedMotion = Boolean(prefersReducedMotion);
  const actionsRef = useRef<HTMLDivElement | null>(null);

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
          amount: Number(e.amount ?? 0),
          groupName: e.group?.name || e.groupName || 'Unknown group',
          paidByName: e.paidBy?.name || e.paidByName || 'Unknown',
        })),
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

  // Close the action menu on outside click or Escape.
  useEffect(() => {
    if (!openMenuId) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (actionsRef.current && target && actionsRef.current.contains(target)) return;
      setOpenMenuId(null);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openMenuId]);

  const hasSearch = search.trim().length > 0;
  const hasGroupFilter = Boolean(selectedGroupId);
  const hasCategoryFilter = selectedCategory !== 'all';
  const hasActiveFilters = hasSearch || hasGroupFilter || hasCategoryFilter;

  const filteredExpenses = useMemo(() => {
    const query = search.trim().toLowerCase();
    return expenses.filter((expense) => {
      const matchesSearch =
        !query ||
        expense.title.toLowerCase().includes(query) ||
        expense.groupName?.toLowerCase().includes(query) ||
        expense.paidByName?.toLowerCase().includes(query) ||
        categoryLabel(expense.category).toLowerCase().includes(query);
      const matchesGroup = !selectedGroupId || expense.groupId === selectedGroupId;
      const matchesCategory =
        selectedCategory === 'all' || expense.category.toUpperCase() === selectedCategory.toUpperCase();
      return matchesSearch && matchesGroup && matchesCategory;
    });
  }, [expenses, search, selectedGroupId, selectedCategory]);

  const sortedExpenses = useMemo(() => {
    const list = [...filteredExpenses];
    const byDateDesc = (a: Expense, b: Expense) => expenseTime(b) - expenseTime(a);
    switch (sortBy) {
      case 'oldest':
        list.sort((a, b) => expenseTime(a) - expenseTime(b));
        break;
      case 'amount-desc':
        list.sort((a, b) => b.amount - a.amount || byDateDesc(a, b));
        break;
      case 'amount-asc':
        list.sort((a, b) => a.amount - b.amount || byDateDesc(a, b));
        break;
      case 'payer':
        list.sort(
          (a, b) =>
            (a.paidByName || '').localeCompare(b.paidByName || '', undefined, { sensitivity: 'base' }) ||
            byDateDesc(a, b),
        );
        break;
      case 'category':
        list.sort(
          (a, b) =>
            categoryLabel(a.category).localeCompare(categoryLabel(b.category), undefined, {
              sensitivity: 'base',
            }) || byDateDesc(a, b),
        );
        break;
      case 'group':
        list.sort(
          (a, b) =>
            (a.groupName || '').localeCompare(b.groupName || '', undefined, { sensitivity: 'base' }) ||
            byDateDesc(a, b),
        );
        break;
      case 'newest':
      default:
        list.sort(byDateDesc);
        break;
    }
    return list;
  }, [filteredExpenses, sortBy]);

  const summary = useMemo(() => {
    const count = filteredExpenses.length;
    const total = filteredExpenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    return {
      count,
      total,
      average: count > 0 ? total / count : 0,
    };
  }, [filteredExpenses]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const expense of filteredExpenses) {
      const key = categoryKey(expense.category);
      const amount = Number(expense.amount || 0);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      totals.set(key, (totals.get(key) ?? 0) + amount);
    }
    const grandTotal = Array.from(totals.values()).reduce((sum, value) => sum + value, 0);
    return Array.from(totals.entries())
      .map(([category, amount]) => ({
        category,
        label: categoryLabel(category),
        amount,
        percentage: grandTotal > 0 ? (amount / grandTotal) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  }, [filteredExpenses]);

  const selectedGroupName = selectedGroupId
    ? groups.find((group) => group.id === selectedGroupId)?.name ?? 'Selected group'
    : null;

  const clearFilters = () => {
    setSearch('');
    setSelectedGroupId(null);
    setSelectedCategory('all');
  };

  const handleClearExpenses = async (groupId: string) => {
    if (clearingExpenses) return;
    if (!confirm('Are you sure you want to delete ALL expenses in this group? This cannot be undone.')) {
      return;
    }
    setClearingExpenses(true);
    try {
      await apiClient.adminClearGroupExpenses(groupId);
      showToast({ variant: 'success', title: 'Expenses cleared' });
      const [expenseList] = await Promise.all([apiClient.adminListAllExpenses()]);
      setExpenses(
        expenseList.map((e: any) => ({
          ...e,
          amount: Number(e.amount ?? 0),
          groupName: e.group?.name || e.groupName || 'Unknown group',
          paidByName: e.paidBy?.name || e.paidByName || 'Unknown',
        })),
      );
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to clear expenses' });
    } finally {
      setClearingExpenses(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (deletingId) return;
    setDeletingId(expenseId);
    try {
      await apiClient.deleteExpense(expenseId);
      showToast({ variant: 'success', title: 'Expense deleted' });
      setExpenses((current) => current.filter((e) => e.id !== expenseId));
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Failed to delete expense',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const requestDeleteExpense = (expense: Expense) => {
    if (deletingId) return;
    setOpenMenuId(null);
    if (
      confirm(
        'Delete this expense? It will be removed from active balances. Settlement history stays available.',
      )
    ) {
      handleDeleteExpense(expense.id);
    }
  };

  const openEditExpense = (expense: Expense) => {
    setOpenMenuId(null);
    setEditError(null);
    setEditingExpense(expense);
    setEditForm({
      title: expense.title,
      amount: String(expense.amount ?? ''),
      category: categoryKey(expense.category),
      date: String(expense.date || '').slice(0, 10),
      description: expense.description ?? '',
    });
  };

  const closeEditExpense = () => {
    if (savingEdit) return;
    setEditingExpense(null);
    setEditError(null);
  };

  const handleSaveEdit = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!editingExpense || savingEdit) return;
    const title = editForm.title.trim();
    const amount = Number(editForm.amount);
    if (!title) {
      setEditError('Enter an expense title.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setEditError('Enter an amount greater than zero.');
      return;
    }
    if (!editForm.date) {
      setEditError('Choose an expense date.');
      return;
    }
    setEditError(null);
    setSavingEdit(true);
    try {
      await apiClient.updateExpense(editingExpense.id, {
        title,
        amount,
        category: editForm.category as any,
        date: editForm.date,
        description: editForm.description.trim() || undefined,
      } as any);
      setExpenses((current) =>
        current.map((item) =>
          item.id === editingExpense.id
            ? {
                ...item,
                title,
                amount,
                category: editForm.category,
                date: editForm.date,
                description: editForm.description.trim() || undefined,
              }
            : item,
        ),
      );
      showToast({ variant: 'success', title: 'Expense updated' });
      setEditingExpense(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Please try again.';
      setEditError(message);
      showToast({ variant: 'error', title: 'Failed to update expense', description: message });
    } finally {
      setSavingEdit(false);
    }
  };

  if (loading) {
    return (
      <PageWrap className="max-w-4xl mx-auto space-y-gutter-lg" aria-busy="true">
        <div className="h-8 w-56 rounded-lg bg-surface-container-high shimmer" aria-hidden="true" />
        <LoadingSkeleton variant="overview" />
      </PageWrap>
    );
  }

  return (
    <PageWrap className="max-w-4xl mx-auto space-y-gutter-lg">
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
        subtitle={`${expenses.length} ${pluralize(expenses.length, 'expense')} across all groups`}
        actions={
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <span className="text-body-sm text-on-surface-variant">
              Showing {filteredExpenses.length} of {expenses.length}
            </span>
            {selectedGroupId && (
              <Button
                variant="ghost"
                size="sm"
                loading={clearingExpenses}
                leftIcon={<Trash2 className="h-4 w-4 text-danger" />}
                onClick={() => handleClearExpenses(selectedGroupId)}
                disabled={clearingExpenses}
                aria-label="Clear all expenses in group"
              >
                {clearingExpenses ? 'Clearing…' : 'Clear All Expenses'}
              </Button>
            )}
          </div>
        }
      />

      {/* Filtered summary */}
      <section aria-label="Expense summary">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 className="text-title-md font-title text-on-surface">
            {hasActiveFilters ? 'Filtered Summary' : 'Expense Summary'}
          </h2>
          <span className="text-body-xs text-on-surface-variant">
            {hasActiveFilters
              ? `Calculated from ${summary.count} filtered ${pluralize(summary.count, 'expense')}`
              : `Calculated from all ${summary.count} ${pluralize(summary.count, 'expense')}`}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-gutter-md">
          {[
            { key: 'count', label: 'Total expenses', value: summary.count.toLocaleString('en-IN'), tone: 'peach', labelClass: 'text-on-peach/75', valueClass: 'text-on-peach' },
            { key: 'amount', label: 'Total amount', value: formatCurrency(summary.total), tone: 'mint', labelClass: 'text-on-mint/75', valueClass: 'text-on-mint' },
            { key: 'average', label: 'Average expense', value: formatCurrency(summary.average), tone: 'sky', labelClass: 'text-on-sky/75', valueClass: 'text-on-sky' },
          ].map((item) => (
            <motion.div
              key={`${item.key}-${item.value}`}
              initial={reducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
              className="min-w-0"
            >
              <PastelPanel
                tone={item.tone as 'peach' | 'mint' | 'sky'}
                className="relative overflow-hidden h-full px-2 py-2.5 sm:px-gutter-md sm:py-3 min-w-0"
              >
                <PastelDecoration tone={item.tone as 'peach' | 'mint' | 'sky'} />
                <p className={`relative text-[11px] sm:text-label-sm font-label leading-snug ${item.labelClass}`}>
                  {item.label}
                </p>
                <p
                  className={`relative text-[12px] sm:text-body-lg font-title money tabular-nums leading-tight whitespace-nowrap ${item.valueClass}`}
                  title={item.value}
                >
                  {item.value}
                </p>
              </PastelPanel>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Filters and sorting */}
      <Card>
        <CardContent className="p-gutter-sm sm:p-gutter-md space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-0 sm:min-w-[200px]">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search expenses"
                placeholder="Search expenses, payer, group..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-11 sm:h-9 pl-10 pr-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
            </div>
            <div className="grid grid-cols-1 sm:flex sm:items-center gap-2">
              <select
                aria-label="Filter by group"
                value={selectedGroupId || 'all'}
                onChange={(e) => setSelectedGroupId(e.target.value === 'all' ? null : e.target.value)}
                className="h-11 sm:h-9 min-w-0 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 sm:px-gutter-md text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                <option value="all">All Groups</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="h-11 sm:h-9 min-w-0 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 sm:px-gutter-md text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'all' ? 'All Categories' : categoryLabel(c)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sort expenses"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-11 sm:h-9 min-w-0 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 sm:px-gutter-md text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    Sort: {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {hasActiveFilters && (
              <motion.div
                key="active-filters"
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
                className="overflow-hidden"
              >
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5" aria-label="Active filters">
                  <span className="inline-flex items-center gap-1 text-[11px] font-label text-on-surface-variant">
                    <ArrowDownWideNarrow className="h-3.5 w-3.5" aria-hidden="true" />
                    Active filters:
                  </span>
                  {hasSearch && (
                    <span className="inline-flex items-center gap-1 max-w-full rounded-full bg-accent-tint text-on-accent-tint pl-2.5 pr-1 py-0.5 text-[11px] font-label">
                      <span className="truncate max-w-[160px]">Search: {search.trim()}</span>
                      <button
                        type="button"
                        aria-label={`Remove filter: Search ${search.trim()}`}
                        onClick={() => setSearch('')}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-on-accent-tint/10"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                  {hasGroupFilter && selectedGroupName && (
                    <span className="inline-flex items-center gap-1 max-w-full rounded-full bg-accent-tint text-on-accent-tint pl-2.5 pr-1 py-0.5 text-[11px] font-label">
                      <span className="truncate max-w-[160px]">Group: {selectedGroupName}</span>
                      <button
                        type="button"
                        aria-label={`Remove filter: Group ${selectedGroupName}`}
                        onClick={() => setSelectedGroupId(null)}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-on-accent-tint/10"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                  {hasCategoryFilter && (
                    <span className="inline-flex items-center gap-1 max-w-full rounded-full bg-accent-tint text-on-accent-tint pl-2.5 pr-1 py-0.5 text-[11px] font-label">
                      <span className="truncate max-w-[160px]">Category: {categoryLabel(selectedCategory)}</span>
                      <button
                        type="button"
                        aria-label={`Remove filter: Category ${categoryLabel(selectedCategory)}`}
                        onClick={() => setSelectedCategory('all')}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-on-accent-tint/10"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="ml-0.5 inline-flex items-center min-h-6 px-2 rounded-full text-[11px] font-label text-on-surface-variant underline decoration-outline hover:text-on-surface"
                  >
                    Clear all
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>

      {sortedExpenses.length > 0 ? (
        <>
          <Card>
            <CardContent className="p-0">
              <StaggerGroup
                respectReducedMotion
                className="divide-y divide-outline-variant/60"
              >
                {sortedExpenses.map((expense) => {
                  const isMenuOpen = openMenuId === expense.id;
                  const isDeleting = deletingId === expense.id;
                  const label = categoryLabel(expense.category);
                  return (
                    <motion.div
                      key={expense.id}
                      layout={reducedMotion ? false : 'position'}
                      variants={listItemVariants}
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
                    >
                      <div className="flex items-start gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 hover:bg-surface-container-low/60 transition-colors min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-peach text-on-peach flex items-center justify-center shrink-0 mt-0.5">
                          <CategoryIcon
                            category={expense.category}
                            title={expense.title}
                            className="h-5 w-5"
                            aria-hidden="true"
                          />
                        </div>

                        <div className="flex-1 min-w-0">
                          <p
                            className="text-body-sm font-medium text-on-surface leading-snug break-words [overflow-wrap:anywhere]"
                            title={expense.title}
                          >
                            {expense.title}
                          </p>
                          <p className="text-[11px] sm:text-body-xs text-on-surface-variant leading-snug break-words [overflow-wrap:anywhere] mt-0.5">
                            Paid by <span className="text-on-surface">{expense.paidByName || 'Unknown'}</span>
                            <span aria-hidden="true"> • </span>
                            <span className="text-on-surface">{expense.groupName || 'Unknown group'}</span>
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] sm:text-[11px] font-label bg-surface-container-high text-on-surface-variant">
                              {label}
                            </span>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] sm:text-[11px] font-label bg-accent-tint text-on-accent-tint">
                              {expense.splitMethod === 'equal' ? 'Equal' : 'Custom'}
                            </span>
                          </div>
                        </div>

                        <div className="shrink-0 flex flex-col items-end gap-0.5 max-w-[42%] text-right">
                          <p className="text-body-sm sm:text-body-md font-title text-on-surface money tabular-nums leading-tight whitespace-nowrap">
                            {formatCurrency(expense.amount)}
                          </p>
                          <p className="text-[11px] text-on-surface-variant whitespace-nowrap">
                            {formatShortDate(expense.date)}
                          </p>
                          <div
                            className="relative mt-0.5 print:hidden"
                            ref={isMenuOpen ? actionsRef : undefined}
                          >
                            <button
                              type="button"
                              className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                              aria-label={`Actions for ${expense.title}`}
                              aria-haspopup="menu"
                              aria-expanded={isMenuOpen}
                              disabled={isDeleting}
                              onClick={() => setOpenMenuId(isMenuOpen ? null : expense.id)}
                            >
                              <MoreVertical className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <AnimatePresence>
                              {isMenuOpen && (
                                <motion.div
                                  role="menu"
                                  aria-label={`Expense actions for ${expense.title}`}
                                  initial={reducedMotion ? false : { opacity: 0, y: -4, scale: 0.98 }}
                                  animate={{ opacity: 1, y: 0, scale: 1 }}
                                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
                                  transition={
                                    reducedMotion ? { duration: 0 } : { duration: 0.14, ease: 'easeOut' }
                                  }
                                  className="absolute right-0 top-full mt-1 w-44 origin-top-right rounded-lg border border-outline-variant bg-surface-container-lowest shadow-lg py-1 z-50"
                                >
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      navigate(`/member/expenses/${expense.id}`);
                                    }}
                                    className="w-full inline-flex items-center gap-2 text-left px-3 py-2 text-sm text-on-surface hover:bg-surface-container-low transition-colors"
                                  >
                                    <Eye className="h-4 w-4 text-on-surface-variant" aria-hidden="true" />
                                    View details
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => openEditExpense(expense)}
                                    className="w-full inline-flex items-center gap-2 text-left px-3 py-2 text-sm text-on-surface hover:bg-surface-container-low transition-colors"
                                  >
                                    <Edit className="h-4 w-4 text-on-surface-variant" aria-hidden="true" />
                                    Edit expense
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => requestDeleteExpense(expense)}
                                    disabled={isDeleting}
                                    className="w-full inline-flex items-center gap-2 text-left px-3 py-2 text-sm text-danger hover:bg-danger-container/10 transition-colors disabled:opacity-60"
                                  >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    {isDeleting ? 'Deleting…' : 'Delete expense'}
                                  </button>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </StaggerGroup>
            </CardContent>
          </Card>

          {/* Spending breakdown */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-title-md font-title text-on-surface">Spending Breakdown</h2>
                <span className="text-body-xs text-on-surface-variant">
                  {hasActiveFilters ? 'Filtered expenses by category' : 'All expenses by category'}
                </span>
              </div>
            </CardHeader>
            <CardContent className="p-gutter-sm sm:p-gutter-md space-y-2.5">
              {categoryBreakdown.map((row, index) => (
                <div key={row.category} className="min-w-0">
                  <div className="flex items-center justify-between gap-3 mb-1">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-peach text-on-peach flex items-center justify-center shrink-0">
                        <CategoryIcon
                          category={row.category}
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="text-body-sm text-on-surface truncate">{row.label}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0 text-body-sm tabular-nums">
                      <span className="font-medium text-on-surface">{formatCurrency(row.amount)}</span>
                      <span className="text-body-xs text-on-surface-variant w-12 text-right">
                        {formatPercent(row.percentage)}
                      </span>
                    </span>
                  </div>
                  <div
                    className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden"
                    role="progressbar"
                    aria-label={`${row.label} share of spending`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(row.percentage * 10) / 10}
                    aria-valuetext={`${formatCurrency(row.amount)}, ${formatPercent(row.percentage)}`}
                  >
                    <motion.div
                      className={`h-full rounded-full ${
                        index % 3 === 0 ? 'bg-peach-strong' : index % 3 === 1 ? 'bg-sky-strong' : 'bg-sage-strong'
                      }`}
                      initial={reducedMotion ? false : { width: 0 }}
                      animate={{ width: `${Math.max(0, Math.min(100, row.percentage))}%` }}
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : { duration: 0.45, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }
                      }
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            {!loadError && (
              <EmptyState
                icon={<CreditCard className="h-5 w-5 text-on-surface-variant" />}
                title="No expenses found"
                description={
                  hasActiveFilters
                    ? 'Try adjusting your search or filters'
                    : 'No expenses in the system yet'
                }
                action={
                  hasActiveFilters ? (
                    <Button variant="tertiary" size="sm" onClick={clearFilters}>
                      Clear all filters
                    </Button>
                  ) : undefined
                }
              />
            )}
          </CardContent>
        </Card>
      )}

      <Modal
        open={Boolean(editingExpense)}
        onClose={closeEditExpense}
        title="Edit Expense"
        description="Changes are saved through the existing expense API."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={closeEditExpense} disabled={savingEdit}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={savingEdit}
              disabled={savingEdit}
              onClick={() => handleSaveEdit()}
              leftIcon={!savingEdit ? <Check className="h-4 w-4" /> : undefined}
            >
              {savingEdit ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveEdit} className="space-y-3" noValidate>
          {editError && (
            <p className="text-body-xs text-danger" role="alert">
              {editError}
            </p>
          )}
          <Input
            label="Title"
            value={editForm.title}
            onChange={(e) => setEditForm((form) => ({ ...form, title: e.target.value }))}
            required
            disabled={savingEdit}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Amount"
              type="number"
              min="0"
              step="0.01"
              prefixText="₹"
              value={editForm.amount}
              onChange={(e) => setEditForm((form) => ({ ...form, amount: e.target.value }))}
              required
              disabled={savingEdit}
            />
            <Input
              label="Date"
              type="date"
              value={editForm.date}
              onChange={(e) => setEditForm((form) => ({ ...form, date: e.target.value }))}
              required
              disabled={savingEdit}
            />
          </div>
          <Select
            label="Category"
            value={editForm.category}
            onChange={(e) => setEditForm((form) => ({ ...form, category: e.target.value }))}
            disabled={savingEdit}
            options={CATEGORIES.filter((c) => c !== 'all').map((c) => ({
              value: c,
              label: categoryLabel(c),
            }))}
          />
          <Textarea
            label="Description"
            rows={2}
            value={editForm.description}
            onChange={(e) => setEditForm((form) => ({ ...form, description: e.target.value }))}
            disabled={savingEdit}
          />
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
        </form>
      </Modal>
    </PageWrap>
  );
};
