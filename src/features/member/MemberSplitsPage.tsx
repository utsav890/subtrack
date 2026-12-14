import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  type ApiGroupMember,
  type ApiSubscription,
} from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { Button } from '../../components/ui/Button';
import { formatINR } from '../../utils/format';
import { SubscriptionFormModal } from '../admin/modals/SubscriptionFormModal';

const CATEGORY_LABELS: Record<string, string> = {
  streaming: 'Streaming',
  utilities: 'Utilities',
  rent: 'Rent',
  food_groceries: 'Food & Groceries',
  travel: 'Travel',
  other: 'Other',
  shopping: 'Shopping',
  entertainment: 'Entertainment',
};

const getCategoryIcon = (category: string): string => {
  switch (category) {
    case 'travel': return 'flight';
    case 'food_groceries': return 'restaurant';
    case 'shopping': return 'shopping_bag';
    case 'entertainment': return 'movie';
    case 'rent': return 'home';
    default: return 'local_grocery_store';
  }
};

export const MemberSplitsPage: React.FC = () => {
  const { selectedGroup, groups } = useAuth();
  const [expenses, setExpenses] = useState<ApiSubscription[]>([]);
  const [groupMembers, setGroupMembers] = useState<ApiGroupMember[]>([]);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'settled'>('all');

  const canAddExpense =
    Boolean(selectedGroup) &&
    selectedGroup?.my_role !== 'viewer' &&
    Boolean(selectedGroup?.allow_member_expenses);

  const loadExpenses = useCallback(async () => {
    if (!selectedGroup) {
      setExpenses([]);
      setGroupMembers([]);
      return;
    }
    setLoading(true);
    try {
      const [data, members] = await Promise.all([
        apiClient.listMySubscriptions(selectedGroup.id),
        apiClient.listGroupMembers(selectedGroup.id).catch(() => [] as ApiGroupMember[]),
      ]);
      // Filter for one-time expenses
      const oneTimeExpenses = data.filter((s) => s.expense_type === 'one_time');
      setExpenses(oneTimeExpenses);
      setGroupMembers(members);
    } catch (err) {
      // Error handling - could add toast here
    } finally {
      setLoading(false);
    }
  }, [selectedGroup]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const filteredExpenses = expenses.filter((exp) => {
    if (activeFilter === 'active') return exp.status === 'active';
    if (activeFilter === 'settled') return exp.status === 'archived';
    return true;
  });

  // Calculate net balances from expenses
  const netBalances = React.useMemo(() => {
    const balances = new Map<string, { name: string; amount: number }>();
    expenses.forEach((exp) => {
      const paidBy = exp.paid_by_user_id;
      const paidByName = exp.paid_by_name || 'Someone';
      const total = Number(exp.price_amount);
      const perPerson = total / exp.assignments.length;

      exp.assignments.forEach((a) => {
        if (a.member_user_id !== paidBy) {
          const existing = balances.get(a.member_user_id) || { name: a.member_display_name, amount: 0 };
          existing.amount += perPerson;
          balances.set(a.member_user_id, existing);
        }
      });

      if (paidBy) {
        const existing = balances.get(paidBy) || { name: paidByName, amount: 0 };
        existing.amount -= perPerson * (exp.assignments.length - 1);
        balances.set(paidBy, existing);
      }
    });
    return Array.from(balances.entries()).map(([id, data]) => ({ id, ...data }));
  }, [expenses]);

  const youOweTotal = netBalances
    .filter((b) => b.amount > 0)
    .reduce((sum, b) => sum + b.amount, 0);
  const owedToYouTotal = netBalances
    .filter((b) => b.amount < 0)
    .reduce((sum, b) => sum + Math.abs(b.amount), 0);
  const settledTotal = expenses
    .filter((e) => e.status === 'archived')
    .reduce((sum, e) => sum + Number(e.price_amount), 0);

  if (loading && expenses.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeading title="Splits" />
        <LoadingSkeleton variant="list" rows={3} />
      </div>
    );
  }

  return (
    <div className="space-y-section">
      <PageHeading
        title="One-time expense splits"
        description="Split dinners, trips, and shared purchases without the spreadsheet"
        actions={
          canAddExpense && (
            <Button
              leftIcon={<span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>}
              onClick={() => setAddExpenseOpen(true)}
            >
              <span className="text-label-lg font-label">Create expense</span>
            </Button>
          )
        }
      />

      {/* Split Balances Strip */}
      <section aria-label="Split summary" className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md flex items-center justify-between">
          <div>
            <span className="text-label-md font-label text-on-surface-variant block">Amount you owe</span>
            <span className="text-headline-md font-headline text-on-surface tabular-nums money">
              {formatINR(youOweTotal)}
            </span>
          </div>
          <span className="px-gutter-sm py-gutter-xs rounded-sm bg-warning-container text-on-warning-container font-label text-label-md">
            {netBalances.filter(b => b.amount > 0).length} open
          </span>
        </div>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md flex items-center justify-between">
          <div>
            <span className="text-label-md font-label text-on-surface-variant block">Owed to you</span>
            <span className="text-headline-md font-headline text-on-surface tabular-nums money">
              {formatINR(owedToYouTotal)}
            </span>
          </div>
          <span className="px-gutter-sm py-gutter-xs rounded-sm bg-success-container text-on-success-container font-label text-label-md">
            {netBalances.filter(b => b.amount < 0).length} friends
          </span>
        </div>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md flex items-center justify-between">
          <div>
            <span className="text-label-md font-label text-on-surface-variant block">Settled this month</span>
            <span className="text-headline-md font-headline text-on-surface tabular-nums money">
              {formatINR(settledTotal)}
            </span>
          </div>
          <span className="px-gutter-sm py-gutter-xs rounded-sm bg-surface-container text-on-surface-variant font-label text-label-md">
            {expenses.filter(e => e.status === 'archived').length} splits
          </span>
        </div>
      </section>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-gutter-xs">
        <button
          type="button"
          className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md ${
            activeFilter === 'all'
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:text-on-surface'
          }`}
          onClick={() => setActiveFilter('all')}
        >
          All
        </button>
        <button
          type="button"
          className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md ${
            activeFilter === 'active'
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:text-on-surface'
          }`}
          onClick={() => setActiveFilter('active')}
        >
          Active
        </button>
        <button
          type="button"
          className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-md ${
            activeFilter === 'settled'
              ? 'bg-primary text-on-primary'
              : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:text-on-surface'
          }`}
          onClick={() => setActiveFilter('settled')}
        >
          Settled
        </button>
      </div>

      {/* Active Expenses */}
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="text-title-md font-title text-on-surface">Active expenses</h2>
        {filteredExpenses.length === 0 ? (
          <EmptyState
            title="No active expenses"
            description="Create a one-time expense to get started."
          />
        ) : (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-md divide-y divide-outline-variant">
            {filteredExpenses.map((exp) => {
              const myShare = Number(exp.assignments.find(a => a.member_user_id === groups.find(g => g.id === selectedGroup?.id)?.my_role)?.contribution_amount ?? 0);
              const isPaidByYou = exp.paid_by_user_id === groups.find(g => g.id === selectedGroup?.id)?.my_role;
              const isSettled = exp.status === 'archived';

              return (
                <Link
                  key={exp.id}
                  to="/member/splits"
                  className="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-md hover:bg-surface-container-low transition-colors duration-state-change"
                >
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <div className="w-10 h-10 rounded bg-surface-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px] text-on-surface" aria-hidden="true">
                        {getCategoryIcon(exp.category)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-title-md font-title text-on-surface">{exp.name}</p>
                      <p className="text-body-sm font-body text-on-surface-variant tabular-nums">
                        Created by {exp.paid_by_name || 'Someone'} · Total {formatINR(Number(exp.price_amount))} · {exp.assignments.length} participants · {CATEGORY_LABELS[exp.category] || exp.category}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-gutter-lg shrink-0">
                    <div className="text-right">
                      <p className="text-title-md font-title text-on-surface tabular-nums money">
                        {formatINR(myShare)}
                      </p>
                      <p className="text-label-md font-label text-on-surface-variant">
                        {isPaidByYou ? 'you paid' : 'your share'}
                      </p>
                    </div>
                    <StatusBadge
                      status={isSettled ? 'paid' : isPaidByYou ? 'pending' : 'overdue'}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Settled Expenses */}
      <section className="flex flex-col gap-gutter-sm">
        <h2 className="text-title-md font-title text-on-surface">Settled recently</h2>
        {expenses.filter(e => e.status === 'archived').length === 0 ? (
          <EmptyState
            title="No settled expenses yet"
            description="Completed splits will appear here."
          />
        ) : (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-md divide-y divide-outline-variant">
            {expenses.filter(e => e.status === 'archived').map((exp) => {
              const myShare = Number(exp.assignments.find(a => a.member_user_id === groups.find(g => g.id === selectedGroup?.id)?.my_role)?.contribution_amount ?? 0);

              return (
                <Link
                  key={exp.id}
                  to="/member/splits"
                  className="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-md hover:bg-surface-container-low transition-colors duration-state-change"
                >
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <div className="w-10 h-10 rounded bg-surface-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px] text-on-surface" aria-hidden="true">
                        {getCategoryIcon(exp.category)}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-title-md font-title text-on-surface">{exp.name}</p>
                      <p className="text-body-sm font-body text-on-surface-variant tabular-nums">
                        Created by {exp.paid_by_name || 'Someone'} · Total {formatINR(Number(exp.price_amount))} · {exp.assignments.length} participants · {CATEGORY_LABELS[exp.category] || exp.category}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-gutter-lg shrink-0">
                    <div className="text-right">
                      <p className="text-title-md font-title text-on-surface tabular-nums money">
                        {formatINR(myShare)}
                      </p>
                      <p className="text-label-md font-label text-on-surface-variant">your share</p>
                    </div>
                    <StatusBadge status="paid" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {selectedGroup && (
        <SubscriptionFormModal
          open={addExpenseOpen}
          onClose={() => setAddExpenseOpen(false)}
          groupId={selectedGroup.id}
          members={groupMembers}
          defaultExpenseType="one_time"
          allowRecurring={false}
          onSaved={loadExpenses}
        />
      )}
    </div>
  );
};