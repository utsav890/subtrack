import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Input, Select, Textarea } from '../../components/ui/FormControls';
import { Modal } from '../../components/ui/Modal';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { CATEGORY_LABELS } from '../../components/ui/CategoryIcon';
import { IllustrationBadge, PastelDecoration, PastelPanel, SegmentedProgress } from '../../components/finance/FinUI';
import { formatCurrency, formatShortDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import { Plus, Pencil, Trash2, Wallet, Target, TrendingUp, ReceiptText } from 'lucide-react';

const CATEGORIES = ['food', 'shopping', 'transport', 'entertainment', 'education', 'utilities', 'health', 'other'];

interface PersonalExpense {
  id: string;
  title: string;
  amount: number;
  amountPaise: number;
  category: string;
  date: string;
  description?: string | null;
}

interface PersonalSummary {
  month: string;
  totalSpent: number;
  totalSpentPaise: number;
  budget: number;
  budgetPaise: number;
  remaining: number;
  remainingPaise: number;
  utilizationPercent: number;
  overBudget: boolean;
  categoryBreakdown: Array<{ category: string; spent: number; spentPaise: number; percentage: number }>;
  trends: Array<{ month: string; spent: number; spentPaise: number }>;
}

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(new Date(year, month - 1, 1));
}

export const PersonalExpensesPage: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const { showToast } = useToast();
  const [month, setMonth] = useState(currentMonthKey());
  const [expenses, setExpenses] = useState<PersonalExpense[]>([]);
  const [summary, setSummary] = useState<PersonalSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingBudget, setSavingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalExpense | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [form, setForm] = useState(() => ({
    title: '',
    amount: '',
    category: 'food',
    date: new Date().toISOString().slice(0, 10),
    description: '',
  }));

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await apiClient.listPersonalExpenses(month);
      setExpenses(result.expenses || []);
      setSummary(result.summary || null);
      setBudgetInput(result.summary?.budget ? String(result.summary.budget) : '');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load personal expenses');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      title: '',
      amount: '',
      category: 'food',
      date: new Date().toISOString().slice(0, 10),
      description: '',
    });
    setModalOpen(true);
  };

  const openEdit = (expense: PersonalExpense) => {
    setEditing(expense);
    setForm({
      title: expense.title,
      amount: String(expense.amount),
      category: expense.category,
      date: expense.date.slice(0, 10),
      description: expense.description || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !form.title.trim() || !form.amount) return;
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        amount: form.amount,
        category: form.category,
        date: new Date(form.date).toISOString(),
        description: form.description.trim() || undefined,
      };
      if (editing) {
        await apiClient.updatePersonalExpense(editing.id, payload);
        showToast({ variant: 'success', title: 'Personal expense updated' });
      } else {
        await apiClient.createPersonalExpense(payload);
        showToast({ variant: 'success', title: 'Personal expense added' });
      }
      setModalOpen(false);
      setEditing(null);
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not save personal expense',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (expense: PersonalExpense) => {
    if (!confirm(`Delete "${expense.title}" from your personal expenses?`)) return;
    setDeletingId(expense.id);
    try {
      await apiClient.deletePersonalExpense(expense.id);
      showToast({ variant: 'success', title: 'Personal expense deleted' });
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not delete personal expense',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBudget) return;
    setSavingBudget(true);
    try {
      await apiClient.setPersonalBudget({ month, amount: budgetInput || '0' });
      showToast({ variant: 'success', title: budgetInput && Number(budgetInput) > 0 ? 'Monthly budget saved' : 'Monthly budget cleared' });
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not save budget',
      });
    } finally {
      setSavingBudget(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Personal Expenses"
        subtitle="Track your own spending separately from group balances."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
            Add Personal Expense
          </Button>
        }
      />

      <Card>
        <CardContent className="p-gutter-md">
          <div className="flex flex-wrap items-end gap-gutter-md">
            <div className="w-full sm:w-52">
              <Input
                label="Month"
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value || currentMonthKey())}
              />
            </div>
            <form onSubmit={handleSaveBudget} className="flex flex-1 flex-wrap items-end gap-gutter-sm">
              <div className="w-full sm:w-52">
                <Input
                  label="Monthly budget (₹)"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                />
              </div>
              <Button type="submit" variant="tertiary" loading={savingBudget}>
                Save Budget
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      {loadError && (
        <StateBanner
          variant="error"
          title="Could not load personal expenses"
          description={loadError}
          actionLabel="Retry"
          onAction={loadData}
        />
      )}

      {loading ? (
        <LoadingSkeleton variant="overview" />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <PastelPanel tone="peach" className="relative overflow-hidden p-gutter-lg">
              <PastelDecoration tone="peach" />
              <div className="relative flex items-center justify-between">
                <p className="text-label-sm font-label text-on-peach/90">Spent in {monthLabel(month)}</p>
                <span className="w-8 h-8 rounded-lg bg-white/75 dark:bg-black/25 text-on-peach flex items-center justify-center shrink-0" aria-hidden="true">
                  <ReceiptText className="h-4 w-4" />
                </span>
              </div>
              <p className="relative text-3xl font-display text-on-peach money tabular-nums mt-1">
                {formatCurrency(summary?.totalSpent || 0)}
              </p>
            </PastelPanel>
            <PastelPanel tone="mint" className="relative overflow-hidden p-gutter-lg">
              <PastelDecoration tone="mint" />
              <div className="relative flex items-center justify-between">
                <p className="text-label-sm font-label text-on-mint/90">Monthly budget</p>
                <span className="w-8 h-8 rounded-lg bg-white/75 dark:bg-black/25 text-on-mint flex items-center justify-center shrink-0" aria-hidden="true">
                  <Target className="h-4 w-4" />
                </span>
              </div>
              <p className="relative text-3xl font-display text-on-mint money tabular-nums mt-1">
                {formatCurrency(summary?.budget || 0)}
              </p>
            </PastelPanel>
            <PastelPanel tone="sky" className="relative overflow-hidden p-gutter-lg">
              <PastelDecoration tone="sky" />
              <div className="relative flex items-center justify-between">
                <p className="text-label-sm font-label text-on-sky/90">Remaining</p>
                <span className="w-8 h-8 rounded-lg bg-white/75 dark:bg-black/25 text-on-sky flex items-center justify-center shrink-0" aria-hidden="true">
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              <p className={`relative text-3xl font-display money tabular-nums mt-1 ${summary?.overBudget ? 'text-text-danger' : 'text-on-sky'}`}>
                {formatCurrency(summary?.remaining || 0)}
              </p>
            </PastelPanel>
          </div>

          {summary && summary.budget > 0 && (
            <Card>
              <CardContent className="p-gutter-lg space-y-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                  <span className="text-on-surface-variant">Budget used</span>
                  <span className={`font-medium ${summary.overBudget ? 'text-danger' : 'text-on-surface'}`}>
                    {summary.utilizationPercent}%{summary.overBudget ? ' • over budget' : ''}
                  </span>
                </div>
                <SegmentedProgress
                  percent={summary.utilizationPercent}
                  label="Budget used"
                  tone={summary.overBudget ? 'peach' : 'mint'}
                />
                <div className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden sm:hidden">
                  <motion.div
                    initial={{ width: prefersReducedMotion ? `${Math.min(100, summary.utilizationPercent)}%` : 0 }}
                    animate={{ width: `${Math.min(100, summary.utilizationPercent)}%` }}
                    transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                    className={`h-full rounded-full ${summary.overBudget ? 'bg-danger' : 'bg-sage-strong'}`}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
            <Card>
              <CardHeader>
                <span className="text-title-md font-title text-on-surface">Category breakdown</span>
              </CardHeader>
              <CardContent>
                {summary && summary.totalSpent > 0 ? (
                  <div className="space-y-gutter-sm">
                    {summary.categoryBreakdown
                      .filter((row) => row.spentPaise > 0)
                      .map((row, index) => (
                        <div key={row.category} className="space-y-1">
                          <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                            <span className="flex items-center gap-gutter-sm text-on-surface min-w-0">
                              <IllustrationBadge category={row.category} size="sm" className="!h-8 !w-8" />
                              <span className="truncate">{CATEGORY_LABELS[row.category] || row.category}</span>
                            </span>
                            <span className="font-medium text-on-surface money tabular-nums shrink-0">
                              {formatCurrency(row.spent)} <span className="text-on-surface-variant font-normal">({row.percentage}%)</span>
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden">
                            <motion.div
                              initial={{ width: prefersReducedMotion ? `${row.percentage}%` : 0 }}
                              animate={{ width: `${row.percentage}%` }}
                              transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: index * 0.04, ease: [0.22, 1, 0.36, 1] }}
                              className={`h-full rounded-full ${
                                index % 3 === 0 ? 'bg-peach-strong' : index % 3 === 1 ? 'bg-sky-strong' : 'bg-sage-strong'
                              }`}
                            />
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="text-body-sm text-on-surface-variant">No spending recorded for this month yet.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <span className="text-title-md font-title text-on-surface">Spending trend</span>
              </CardHeader>
              <CardContent>
                {summary && summary.trends && summary.trends.length > 0 ? (
                  <div className="flex items-end justify-between gap-gutter-sm h-40">
                    {summary.trends.map((row, index) => {
                      const max = Math.max(...summary.trends.map((item) => item.spentPaise), 1);
                      const height = Math.max(4, Math.round((row.spentPaise / max) * 100));
                      return (
                        <div key={row.month} className="flex-1 flex flex-col items-center gap-gutter-xs min-w-0">
                          <span className="text-body-xs text-on-surface-variant money tabular-nums">
                            {row.spentPaise > 0 ? formatCurrency(row.spent) : '—'}
                          </span>
                          <div className="w-full flex items-end h-24">
                            <motion.div
                              initial={{ height: prefersReducedMotion ? `${height}%` : 0 }}
                              animate={{ height: `${height}%` }}
                              transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: index * 0.04, ease: [0.22, 1, 0.36, 1] }}
                              className={`w-full rounded-t-lg ${row.month === month ? 'bg-sky-strong' : 'bg-sky/40'}`}
                              title={`${monthLabel(row.month)}: ${formatCurrency(row.spent)}`}
                            />
                          </div>
                          <span className="text-body-xs text-on-surface-variant truncate">{monthLabel(row.month).split(' ')[0]}</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-body-sm text-on-surface-variant">Trends appear after you add expenses.</p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="text-title-md font-title text-on-surface">Expense history</span>
                <span className="text-body-sm text-on-surface-variant">{expenses.length} item{expenses.length === 1 ? '' : 's'}</span>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {expenses.length > 0 ? (
                <div>
                  {expenses.map((expense) => (
                    <div
                      key={expense.id}
                      className="flex items-center justify-between gap-gutter-sm p-gutter-md border-b border-outline-variant/50 last:border-0"
                    >
                      <div className="flex items-center gap-gutter-md min-w-0 flex-1">
                        <IllustrationBadge category={expense.category} title={expense.title} size="md" />
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface break-words">{expense.title}</p>
                          <p className="text-body-sm text-on-surface-variant">
                            {CATEGORY_LABELS[expense.category] || expense.category} • {formatShortDate(expense.date)}
                          </p>
                          {expense.description && (
                            <p className="text-body-xs text-on-surface-variant break-words">{expense.description}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-gutter-xs shrink-0">
                        <span className="text-body-md font-medium text-on-surface money tabular-nums mr-1">
                          {formatCurrency(expense.amount)}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => openEdit(expense)}
                          aria-label={`Edit ${expense.title}`}
                          leftIcon={<Pencil className="h-4 w-4" />}
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(expense)}
                          disabled={deletingId === expense.id}
                          aria-label={`Delete ${expense.title}`}
                          leftIcon={<Trash2 className="h-4 w-4 text-danger" />}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-gutter-xl">
                  <EmptyState
                    icon={<TrendingUp className="h-5 w-5 text-on-surface-variant" />}
                    title="No personal expenses yet"
                    description="Add your first personal expense to see monthly totals, categories, and budget use."
                    action={
                      <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
                        Add Personal Expense
                      </Button>
                    }
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!saving) {
            setModalOpen(false);
            setEditing(null);
          }
        }}
        title={editing ? 'Edit Personal Expense' : 'Add Personal Expense'}
        size="sm"
        footer={
          <>
            <Button
              variant="tertiary"
              onClick={() => {
                setModalOpen(false);
                setEditing(null);
              }}
              disabled={saving}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="personal-expense-form"
              loading={saving}
              disabled={!form.title.trim() || !form.amount}
              className="w-full sm:w-auto"
            >
              {editing ? 'Save Changes' : 'Add Expense'}
            </Button>
          </>
        }
      >
        <form id="personal-expense-form" onSubmit={handleSubmit} className="space-y-gutter-md">
          <Input
            label="Title"
            placeholder="e.g. Groceries"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
            required
            autoFocus
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <Input
              label="Amount (₹)"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={form.amount}
              onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))}
              required
            />
            <Select
              label="Category"
              options={CATEGORIES.map((category) => ({ value: category, label: CATEGORY_LABELS[category] || category }))}
              value={form.category}
              onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
            />
          </div>
          <Input
            label="Date"
            type="date"
            value={form.date}
            onChange={(e) => setForm((prev) => ({ ...prev, date: e.target.value }))}
            required
          />
          <Textarea
            label="Note (optional)"
            placeholder="Add a note..."
            value={form.description}
            onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            rows={2}
          />
        </form>
      </Modal>
    </div>
  );
};
