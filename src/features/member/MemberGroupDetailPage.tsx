import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { FinIllustration } from '../../components/illustrations/FinIllustrations';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { NettedBreakdown } from '../../components/ui/NettedBreakdown';
import { NettedSettlementConfirmDialog, type NettedSettlementConfirmPayload } from '../../components/ui/NettedSettlementConfirmDialog';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatDisplayText, formatRelativeDate, pluralize } from '../../utils/format';
import { Plus, Users, Receipt, CreditCard, Settings, Trash2, CheckCircle2 } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { memberListItemVariants, StaggerGroup } from '../../components/ui/Motion';

type Tab = 'overview' | 'expenses' | 'members' | 'settlements';

function isTab(value: string | null): value is Tab {
  return value === 'overview' || value === 'expenses' || value === 'members' || value === 'settlements';
}

interface GroupData {
  group: any;
  members: any[];
  expenses: any[];
  settlements: any[];
  nettedSettlements?: any[];
  pairwiseBalances?: Array<{ fromMemberId: string; toMemberId: string; amount: string | number }>;
  memberCount: number;
  totalExpenses: number;
  myBalance: number;
  recentExpenses: any[];
  currentMember: any;
}

export const MemberGroupDetailPage: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const { groupId } = useParams<{ groupId: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Derived from searchParams on every render instead of useState+useEffect,
  // avoiding a cascading setState-in-effect render on mount and tab changes.
  const activeTab = useMemo<Tab>(() => {
    const tab = searchParams.get('tab');
    return isTab(tab) ? tab : 'overview';
  }, [searchParams]);
  const [data, setData] = useState<GroupData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmingSettlement, setConfirmingSettlement] = useState<any | null>(null);
  const currentUserId = user?.id;

  const loadGroupData = useCallback(async () => {
    if (!groupId) return;
    const [groupData, members, expenses, settlements] = await Promise.all([
      apiClient.getGroup(groupId),
      apiClient.listGroupMembers(groupId),
      apiClient.listGroupExpenses(groupId),
      apiClient.listGroupSettlements(groupId),
    ]);
    if (!groupData) {
      setError('Group not found or access denied');
      return;
    }
    const currentMember = (groupData as any).currentMember || members.find((m: any) => m.userId === currentUserId);
    const myBalance = Number(groupData.balances?.find((b: any) => b.memberId === currentMember?.id)?.netBalance ?? 0);
    const totalExpenses = Number((groupData as any).totalExpenses ?? expenses.reduce((sum: number, e: any) => sum + Number(e.amount ?? 0), 0));
    const memberCount = members.length || (groupData as any).memberCount || 0;
    setData({
      group: groupData.group,
      members,
      expenses,
      settlements,
      nettedSettlements: groupData.nettedSettlements || [],
      pairwiseBalances: (groupData as any).pairwiseBalances || [],
      memberCount,
      totalExpenses,
      myBalance,
      recentExpenses: groupData.recentExpenses || [],
      currentMember,
    });
    setError(null);
  }, [groupId, currentUserId]);

  useEffect(() => {
    if (!groupId) return;
    let active = true;
    (async () => {
      try {
        setLoading(true);
        await loadGroupData();
      } catch (err) {
        if (active) setError('Failed to load group');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [groupId, loadGroupData]);

  const handleConfirmSettlement = async (payload: NettedSettlementConfirmPayload) => {
    if (!groupId || !confirmingSettlement) return;
    try {
      await apiClient.reportNettedPayment(groupId, {
        toMemberId: confirmingSettlement.toMemberId,
        amount: payload.amount,
        method: payload.method,
        reference: payload.reference,
        notes: payload.notes,
        idempotencyKey: payload.idempotencyKey,
      });
      showToast({
        variant: 'success',
        title: 'Payment reported',
        description: 'The creditor must confirm receipt before balances clear.',
      });
      await loadGroupData();
    } catch (err) {
      throw err instanceof Error ? err : new Error('Failed to report payment');
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!confirm('Delete this expense? It will be removed from active balances. Settlement history stays available.')) {
      return;
    }
    if (!groupId) return;
    try {
      await apiClient.deleteExpense(expenseId);
      showToast({ variant: 'success', title: 'Expense deleted' });
      await loadGroupData();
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
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-4xl mx-auto">
        <EmptyState
          icon={<Settings className="h-5 w-5 text-on-surface-variant" />}
          title="Unable to load group"
          description={error || 'Group not found'}
          action={<Button onClick={() => navigate('/member/groups')}>Back to Groups</Button>}
        />
      </div>
    );
  }

  const { group, members, expenses, settlements, nettedSettlements = [], pairwiseBalances = [], memberCount, totalExpenses, myBalance, recentExpenses, currentMember } = data;
  const isAdmin = String(currentMember?.role).toUpperCase() === 'ADMIN';
  const myMemberId = currentMember?.id;
  const pairwise = pairwiseBalances || [];
  const pairwiseOwedToMe = pairwise
    .filter((pair) => pair.toMemberId === myMemberId)
    .reduce((sum, pair) => sum + Number(pair.amount ?? 0), 0);
  const pairwiseIOwe = pairwise
    .filter((pair) => pair.fromMemberId === myMemberId)
    .reduce((sum, pair) => sum + Number(pair.amount ?? 0), 0);
  const amountOwedToMe = pairwise.length > 0 ? pairwiseOwedToMe : Math.max(0, myBalance);
  const amountIOwe = pairwise.length > 0 ? pairwiseIOwe : Math.max(0, -myBalance);

  const tabs: { id: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: <Receipt className="h-4 w-4" /> },
    { id: 'expenses', label: 'Expenses', icon: <CreditCard className="h-4 w-4" />, count: expenses.length },
    { id: 'members', label: 'Members', icon: <Users className="h-4 w-4" />, count: memberCount },
    { id: 'settlements', label: 'Settlements', icon: <CreditCard className="h-4 w-4" />, count: nettedSettlements.length > 0 ? nettedSettlements.length : settlements.filter((s: any) => s.status !== 'completed').length },
  ];

  const renderOverview = () => {
    const pendingSettlements = nettedSettlements.length > 0
      ? nettedSettlements
      : settlements.filter((s: any) => s.status !== 'completed');
    const pendingSettlementsJSX = pendingSettlements.length > 0 ? (
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <span className="text-title-md font-title text-on-surface">Pending Settlements</span>
              <p className="text-body-sm text-on-surface-variant mt-0.5">
                {pendingSettlements.length} consolidated {pluralize(pendingSettlements.length, 'settlement')} across member pairs
              </p>
            </div>
            <Link to={`/member/groups/${group.id}?tab=settlements`} className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline">
              View all
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-gutter-md">
            {pendingSettlements.map((settlement: any) => {
              const isDebtor = settlement.fromMemberId === myMemberId;
              const obligationCount = settlement.breakdown?.length ?? 0;
              const payable = Number(settlement.payableRemainingAmount ?? settlement.amount);
              return (
                <div
                  key={settlement.id}
                  className="p-gutter-sm sm:p-gutter-md bg-surface-container-lowest rounded-lg border border-outline-variant"
                >
                  <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex items-start gap-gutter-sm min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-warning-container flex items-center justify-center shrink-0">
                        <CreditCard className="h-5 w-5 text-on-warning-container" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-body-md font-medium text-on-surface">
                          {formatDisplayText(settlement.fromMemberName || 'Someone')} owes {formatDisplayText(settlement.toMemberName || 'someone')} —{' '}
                          <span className="tabular-nums">{formatCurrency(settlement.amount)}</span>
                        </p>
                        <p className="text-body-sm text-on-surface-variant">
                          {obligationCount} outstanding {pluralize(obligationCount, 'obligation')}
                          {settlement.expenseTitle ? ` · ${settlement.expenseTitle}` : ''}
                        </p>
                        {isDebtor && payable <= 0 && (
                          <p className="text-body-xs text-warning mt-1">Payment reported — awaiting creditor confirmation</p>
                        )}
                        {isDebtor && payable > 0 && payable < Number(settlement.amount) && (
                          <p className="text-body-xs text-warning mt-1">
                            Remaining to report: {formatCurrency(payable)} of {formatCurrency(settlement.amount)}
                          </p>
                        )}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="shrink-0"
                      disabled={isDebtor && payable <= 0}
                      onClick={() => {
                        if (isDebtor) setConfirmingSettlement(settlement);
                        else navigate('/member/settlements');
                      }}
                    >
                      Settle
                    </Button>
                  </div>
                  <NettedBreakdown
                    breakdown={settlement.breakdown}
                    grossForwardAmount={settlement.grossForwardAmount}
                    grossOffsetAmount={settlement.grossOffsetAmount}
                    netAmount={Number(settlement.amount)}
                    fromMemberName={settlement.fromMemberName}
                    toMemberName={settlement.toMemberName}
                  />
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    ) : null;

    return (
      <div className="space-y-gutter-lg">
        {/* Group Header */}
        <PastelPanel tone="sky" className="p-gutter-lg shadow-card">
          <PastelDecoration tone="sky" />
          <div className="relative flex items-start justify-between gap-gutter-md">
            <div className="flex-1 min-w-0">
              <h2 className="text-headline-lg font-headline text-on-sky break-words">{group.name}</h2>
              <p className="text-body-md text-on-sky/80 mt-1 break-words">{group.description || 'No description'}</p>
            </div>
            <FinIllustration kind="gift" animated className="w-16 h-16 sm:w-20 sm:h-20 shrink-0" />
          </div>

          <div className="relative mt-gutter-lg grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-gutter-sm">
            <div className="p-gutter-sm rounded-xl bg-white/60 dark:bg-black/20">
              <p className="text-label-sm font-label text-on-sky/75">Members</p>
              <p className="text-title-lg font-title text-on-sky money tabular-nums">{memberCount}</p>
            </div>
            <div className="p-gutter-sm rounded-xl bg-white/60 dark:bg-black/20">
              <p className="text-label-sm font-label text-on-sky/75">Total Expenses</p>
              <p className="text-title-lg font-title text-on-sky money tabular-nums">{formatCurrency(totalExpenses)}</p>
            </div>
            <div className="p-gutter-sm rounded-xl bg-white/60 dark:bg-black/20">
              <p className="text-label-sm font-label text-on-sky/75">Owed to you</p>
              <p className="text-title-lg font-title text-on-sky money tabular-nums">
                {formatCurrency(amountOwedToMe)}
              </p>
            </div>
            <div className="p-gutter-sm rounded-xl bg-white/60 dark:bg-black/20">
              <p className="text-label-sm font-label text-on-sky/75">You owe</p>
              <p className="text-title-lg font-title text-on-sky money tabular-nums">
                {formatCurrency(amountIOwe)}
              </p>
            </div>
            <div className="p-gutter-sm rounded-xl bg-white/60 dark:bg-black/20">
              <p className="text-label-sm font-label text-on-sky/75">Pending settlements</p>
              <p className="text-title-lg font-title text-on-sky money tabular-nums">{pendingSettlements.length}</p>
            </div>
          </div>
        </PastelPanel>

        {/* Quick Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <Button
            variant="primary"
            size="lg"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => navigate(`/member/groups/${group.id}/add-expense`)}
            className="h-14"
          >
            Add Expense
          </Button>
          <Button
            variant="secondary"
            size="lg"
            leftIcon={<CreditCard className="h-4 w-4" />}
            onClick={() => navigate('/member/settlements')}
            className="h-14"
          >
            View Settlements
          </Button>
        </div>

        {/* Recent Expenses */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-title-md font-title text-on-surface">Recent Expenses</span>
              <Link to={`/member/groups/${group.id}?tab=expenses`} className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline">
                View all
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {recentExpenses.length > 0 ? (
              <div className="space-y-gutter-sm">
                {recentExpenses.slice(0, 5).map((expense) => (
                  <Link
                    key={expense.id}
                    to={`/member/expenses/${expense.id}`}
                    className="block p-gutter-sm rounded-lg hover:bg-surface-container-lowest transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-gutter-sm min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                          <Receipt className="h-5 w-5 text-on-accent-tint" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface break-words">{formatDisplayText(expense.title)}</p>
                          <p className="text-body-sm text-on-surface-variant break-words">
                            Paid by {formatDisplayText(expense.paidByName || 'Unknown')} • {formatRelativeDate(expense.date)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-gutter-md">
                        <p className="text-body-md font-medium text-on-surface money tabular-nums">
                          {formatCurrency(expense.amount)}
                        </p>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<Receipt className="h-5 w-5 text-on-surface-variant" />}
                title="No expenses yet"
                description="Add your first expense to start tracking."
                action={
                  <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`/member/groups/${group.id}/add-expense`)}>
                    Add Expense
                  </Button>
                }
              />
            )}
          </CardContent>
        </Card>

        {pendingSettlementsJSX}
      </div>
    );
  };

  const renderExpenses = () => (
    <div className="space-y-gutter-lg">
      <div className="flex items-center justify-between">
        <span className="text-title-md font-title text-on-surface">All Expenses</span>
      </div>

      {expenses.length > 0 ? (
        <Card>
          <CardContent className="p-0">
            <StaggerGroup respectReducedMotion className="space-y-0">
              {expenses.map((expense) => {
                const createdBy = expense.createdBy ?? expense.createdById;
                const canDelete = isAdmin || user?.role === 'super_admin' || (Boolean(currentUserId) && createdBy === currentUserId);
                return (
                <motion.div key={expense.id} variants={memberListItemVariants} className="flex items-center gap-gutter-sm p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors">
                  <Link
                    to={`/member/expenses/${expense.id}`}
                    className="flex flex-1 items-center justify-between min-w-0"
                  >
                    <div className="flex flex-1 items-center gap-gutter-md min-w-0">
                      <div className="w-12 h-12 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                        <Receipt className="h-6 w-6 text-on-accent-tint" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-body-md font-medium text-on-surface break-words">{formatDisplayText(expense.title)}</p>
                        <p className="text-body-sm text-on-surface-variant break-words">
                          {formatDisplayText(expense.category)} • Paid by {formatDisplayText(expense.paidByName || 'Unknown')} • {formatRelativeDate(expense.date)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-gutter-md">
                      <p className="text-body-lg font-title text-on-surface money tabular-nums">
                        {formatCurrency(expense.amount)}
                      </p>
                      <p className="text-body-sm text-on-surface-variant">
                        {expense.participants?.length || 0} {pluralize(expense.participants?.length || 0, 'participant')}
                      </p>
                    </div>
                  </Link>
                  {canDelete && (
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Trash2 className="h-4 w-4" />}
                      onClick={() => handleDeleteExpense(expense.id)}
                      aria-label={`Delete ${formatDisplayText(expense.title)}`}
                    />
                  )}
                </motion.div>
                );
              })}
            </StaggerGroup>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            <EmptyState
              icon={<CreditCard className="h-5 w-5 text-on-surface-variant" />}
              title="No expenses yet"
              description="Add your first expense to start splitting with the group."
              action={
                <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`/member/groups/${group.id}/add-expense`)}>
                  Add Expense
                </Button>
              }
            />
          </CardContent>
        </Card>
      )}
    </div>
  );

  const renderMembers = () => (
    <div className="space-y-gutter-lg">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <span className="text-title-md font-title text-on-surface">Members</span>
        {isAdmin && (
          <Link
            to={`/member/groups/${group.id}/members/add`}
            className="inline-flex min-h-11 items-center justify-center gap-gutter-sm whitespace-nowrap rounded-md bg-primary px-gutter-lg text-label-lg font-label text-on-primary transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add member
          </Link>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          <StaggerGroup respectReducedMotion className="space-y-0">
            {members.map((member) => (
              <motion.div key={member.id} variants={memberListItemVariants}>
                <div
                  className="flex flex-col gap-gutter-sm p-gutter-md border-b border-outline-variant/50 last:border-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-gutter-md">
                    <Avatar name={member.name} size="md" />
                    <div className="min-w-0">
                      <p className="break-words text-body-md font-medium text-on-surface">{member.name}</p>
                      <p className="break-all text-body-sm text-on-surface-variant">{member.email}</p>
                    </div>
                  </div>
                <div className="flex flex-wrap items-center gap-gutter-sm sm:pl-12">
                  <span
                    className={`inline-flex items-center px-gutter-sm py-1 rounded-full text-label-sm font-label ${
                      member.role === 'admin'
                        ? 'bg-accent-tint text-on-accent-tint'
                        : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {member.role === 'admin' ? 'Admin' : 'Member'}
                  </span>
                  {member.upiHandle && (
                    <span className="break-all text-body-sm text-on-surface-variant font-mono">
                      {member.upiHandle}
                    </span>
                  )}
                </div>
              </div>
                </motion.div>
              ))}
            </StaggerGroup>
        </CardContent>
      </Card>
    </div>
  );

  const renderSettlements = () => {
    const pendingSettlements = nettedSettlements.length > 0
      ? nettedSettlements
      : settlements.filter((s: any) => s.status !== 'completed');
    const completedSettlements = settlements.filter((s: any) => s.status === 'completed');

    if (pendingSettlements.length > 0) {
      return (
        <div className="space-y-gutter-lg">
          <span className="text-title-md font-title text-on-surface">Settlements</span>
          <Card>
            <CardHeader>
              <span className="text-label-lg font-label text-on-surface-variant">Pending (Netted)</span>
            </CardHeader>
            <CardContent>
              <div className="space-y-gutter-sm">
                {pendingSettlements.map((settlement: any) => {
                  const isDebtor = settlement.fromMemberId === myMemberId;
                  const obligationCount = settlement.breakdown?.length ?? 0;
                  const payable = Number(settlement.payableRemainingAmount ?? settlement.amount);
                  return (
                    <div
                      key={settlement.id}
                      className="p-gutter-md bg-surface-container-lowest rounded-lg border border-outline-variant"
                    >
                      <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-start sm:justify-between">
                        <div className="flex items-start gap-gutter-md min-w-0">
                          <div className="w-10 h-10 rounded-lg bg-warning-container flex items-center justify-center shrink-0">
                            <CreditCard className="h-5 w-5 text-on-warning-container" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-body-md font-medium text-on-surface">
                              {formatDisplayText(settlement.fromMemberName || 'Someone')} owes {formatDisplayText(settlement.toMemberName || 'someone')} —{' '}
                              <span className="tabular-nums">{formatCurrency(settlement.amount)}</span>
                            </p>
                            <p className="text-body-sm text-on-surface-variant">
                              {obligationCount} outstanding {pluralize(obligationCount, 'obligation')}
                              {settlement.expenseTitle ? ` · ${settlement.expenseTitle}` : ''} • {formatRelativeDate(settlement.createdAt)}
                            </p>
                            {isDebtor && payable <= 0 && (
                              <p className="text-body-xs text-warning mt-1">Payment reported — awaiting creditor confirmation</p>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 sm:ml-gutter-md flex flex-col items-end gap-gutter-xs">
                          <p className="text-body-lg font-title text-on-surface money tabular-nums text-warning">
                            {formatCurrency(settlement.amount)}
                          </p>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={isDebtor && payable <= 0}
                            onClick={() => {
                              if (isDebtor) setConfirmingSettlement(settlement);
                              else navigate('/member/settlements');
                            }}
                          >
                            Settle
                          </Button>
                        </div>
                      </div>
                      <NettedBreakdown
                        breakdown={settlement.breakdown}
                        grossForwardAmount={settlement.grossForwardAmount}
                        grossOffsetAmount={settlement.grossOffsetAmount}
                        netAmount={Number(settlement.amount)}
                        fromMemberName={settlement.fromMemberName}
                        toMemberName={settlement.toMemberName}
                      />
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
          {completedSettlements.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="text-title-md font-title text-on-surface">Completed Settlements</span>
                  <span className="inline-flex items-center rounded-full bg-success-container px-2.5 py-0.5 text-label-sm font-label text-on-success-container shrink-0">
                    {completedSettlements.length} completed
                  </span>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-gutter-sm">
                  {completedSettlements.slice(0, 10).map((settlement: any) => (
                    <div
                      key={settlement.id}
                      className="flex items-center justify-between gap-gutter-md rounded-xl border border-outline-variant/70 bg-surface-container-low/80 dark:bg-surface-container/50 px-gutter-md py-gutter-sm"
                    >
                      <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
                        <span
                          className="h-9 w-9 rounded-xl bg-success-container text-on-success-container flex items-center justify-center shrink-0"
                          aria-hidden="true"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-body-md font-medium text-on-surface truncate">
                            {formatDisplayText(settlement.fromMemberName || 'Someone')} paid {formatDisplayText(settlement.toMemberName || 'someone')}
                          </p>
                          <p className="text-body-xs text-on-surface-variant truncate">
                            {formatDisplayText(settlement.expenseTitle || 'Expense')} · {formatRelativeDate(settlement.completedAt || settlement.createdAt)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-body-md font-semibold text-success money tabular-nums">
                          {formatCurrency(settlement.amount)}
                        </p>
                        <p className="text-label-xs font-label text-on-success-container/80">Settled</p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      );
    }

    if (completedSettlements.length > 0) {
      return (
        <div className="space-y-gutter-lg">
          <span className="text-title-md font-title text-on-surface">Settlements</span>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="text-title-md font-title text-on-surface">Completed Settlements</span>
                <span className="inline-flex items-center rounded-full bg-success-container px-2.5 py-0.5 text-label-sm font-label text-on-success-container shrink-0">
                  {completedSettlements.length} completed
                </span>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-gutter-sm">
                {completedSettlements.slice(0, 10).map((settlement: any) => (
                  <div
                    key={settlement.id}
                    className="flex items-center justify-between gap-gutter-md rounded-xl border border-outline-variant/70 bg-surface-container-low/80 dark:bg-surface-container/50 px-gutter-md py-gutter-sm"
                  >
                    <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
                      <span
                        className="h-9 w-9 rounded-xl bg-success-container text-on-success-container flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-body-md font-medium text-on-surface truncate">
                          {formatDisplayText(settlement.fromMemberName || 'Someone')} paid {formatDisplayText(settlement.toMemberName || 'someone')}
                        </p>
                        <p className="text-body-xs text-on-surface-variant truncate">
                          {formatDisplayText(settlement.expenseTitle || 'Expense')} · {formatRelativeDate(settlement.completedAt || settlement.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-body-md font-semibold text-success money tabular-nums">
                        {formatCurrency(settlement.amount)}
                      </p>
                      <p className="text-label-xs font-label text-on-success-container/80">Settled</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }

    return (
      <div className="space-y-gutter-lg">
        <span className="text-title-md font-title text-on-surface">Settlements</span>
        <Card>
          <CardContent className="py-gutter-xl text-center">
            <EmptyState
              icon={<CreditCard className="h-5 w-5 text-on-surface-variant" />}
              title="No settlements"
              description="All settled up! New expenses will appear here."
            />
          </CardContent>
        </Card>
      </div>
    );
  };

  return (
    <div className="space-y-gutter-xl">
      <PageHeading
        title={group.name}
        subtitle={group.description}
        actions={
          activeTab !== 'overview' ? (
            <Button variant="secondary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`/member/groups/${group.id}/add-expense`)}>
              Add Expense
            </Button>
          ) : undefined
        }
      />

      {/* Tab Navigation */}
      <div className="relative border-b border-outline-variant after:pointer-events-none after:absolute after:right-0 after:top-0 after:h-full after:w-7 after:bg-gradient-to-l after:from-surface after:to-transparent md:after:hidden">
        <nav className="hide-scrollbar flex gap-gutter-md overflow-x-auto pb-px pr-7 md:pr-0" aria-label="Group tabs">
          {tabs.map((tab) => (
            <Link
              key={tab.id}
              to={{ search: `?tab=${tab.id}` }}
              aria-current={activeTab === tab.id ? 'page' : undefined}
              className={[
                'flex min-h-11 items-center gap-gutter-sm px-gutter-sm border-b-2 font-label text-label-lg whitespace-nowrap transition-colors duration-state-change',
                activeTab === tab.id
                  ? 'border-accent text-on-surface'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface hover:border-on-surface-variant/30',
              ].join(' ')}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-gutter-xs rounded-full bg-accent text-on-accent tabular-nums">
                  <span className="text-label-md font-label">{tab.count}</span>
                </span>
              )}
            </Link>
          ))}
        </nav>
      </div>

      <motion.div
        key={activeTab}
        initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
      >
        {activeTab === 'overview' && renderOverview()}
        {activeTab === 'expenses' && renderExpenses()}
        {activeTab === 'members' && renderMembers()}
        {activeTab === 'settlements' && renderSettlements()}
      </motion.div>

      <NettedSettlementConfirmDialog
        open={Boolean(confirmingSettlement)}
        settlement={confirmingSettlement}
        currentMemberId={myMemberId}
        onClose={() => setConfirmingSettlement(null)}
        onConfirm={handleConfirmSettlement}
      />
    </div>
  );
};