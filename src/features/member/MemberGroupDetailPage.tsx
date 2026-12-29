import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { NettedBreakdown } from '../../components/ui/NettedBreakdown';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatRelativeDate, pluralize } from '../../utils/format';
import { Plus, Users, Receipt, CreditCard, Settings, Trash2 } from 'lucide-react';
import { motion } from 'framer-motion';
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
  memberCount: number;
  totalExpenses: number;
  myBalance: number;
  recentExpenses: any[];
  currentMember: any;
}

export const MemberGroupDetailPage: React.FC = () => {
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

  useEffect(() => {
    if (!groupId) return;
    const fetchData = async () => {
      try {
        setLoading(true);
        const [groupData, members, expenses, settlements] = await Promise.all([
          apiClient.getGroup(groupId),
          apiClient.listGroupMembers(groupId),
          apiClient.listGroupExpenses(groupId),
          apiClient.listGroupSettlements(groupId),
        ]);
        if (groupData) {
          const currentMember = (groupData as any).currentMember || members.find((m: any) => m.userId === user?.id);
          const myBalance = Number(groupData.balances?.find((b: any) => b.memberId === currentMember?.id)?.netBalance ?? 0);
          const totalExpenses = Number((groupData as any).totalExpenses ?? expenses.reduce((sum: number, e: any) => sum + Number(e.amount ?? 0), 0));
          const memberCount = members.length || (groupData as any).memberCount || 0;
          setData({
            group: groupData.group,
            members,
            expenses,
            settlements,
            nettedSettlements: groupData.nettedSettlements || [],
            memberCount,
            totalExpenses,
            myBalance,
            recentExpenses: groupData.recentExpenses || [],
            currentMember,
          });
        } else {
          setError('Group not found or access denied');
        }
      } catch (err) {
        setError('Failed to load group');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [groupId, user]);

  const handleDeleteExpense = async (expenseId: string) => {
    if (!confirm('Delete this expense? It will be removed from active balances. Settlement history stays available.')) {
      return;
    }
    if (!groupId) return;
    try {
      await apiClient.deleteExpense(expenseId);
      showToast({ variant: 'success', title: 'Expense deleted' });
      // Refresh data
      const [groupData, members, expenses, settlements] = await Promise.all([
        apiClient.getGroup(groupId),
        apiClient.listGroupMembers(groupId),
        apiClient.listGroupExpenses(groupId),
        apiClient.listGroupSettlements(groupId),
      ]);
      if (groupData) {
        const currentMember = (groupData as any).currentMember || members.find((m: any) => m.userId === user?.id);
        const myBalance = Number(groupData.balances?.find((b: any) => b.memberId === currentMember?.id)?.netBalance ?? 0);
        const totalExpenses = Number((groupData as any).totalExpenses ?? expenses.reduce((sum: number, e: any) => sum + Number(e.amount ?? 0), 0));
        setData({
          group: groupData.group!,
          members,
          expenses,
          settlements,
          memberCount: members.length || (groupData as any).memberCount || 0,
          totalExpenses,
          myBalance,
          recentExpenses: groupData.recentExpenses || [],
          currentMember,
        });
      }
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

  const { group, members, expenses, settlements, nettedSettlements = [], memberCount, totalExpenses, myBalance, recentExpenses, currentMember } = data;
  const isAdmin = String(currentMember?.role).toUpperCase() === 'ADMIN';

  const tabs: { id: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: <Receipt className="h-4 w-4" /> },
    { id: 'expenses', label: 'Expenses', icon: <CreditCard className="h-4 w-4" />, count: expenses.length },
    { id: 'members', label: 'Members', icon: <Users className="h-4 w-4" />, count: memberCount },
    { id: 'settlements', label: 'Settlements', icon: <CreditCard className="h-4 w-4" />, count: settlements.filter((s: any) => s.status !== 'completed').length },
  ];

  const renderOverview = () => {
    const pendingSettlements = nettedSettlements.length > 0
      ? nettedSettlements
      : settlements.filter((s: any) => s.status !== 'completed');
    const pendingSettlementsJSX = pendingSettlements.length > 0 ? (
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <span className="text-title-md font-title text-on-surface">Pending Settlements</span>
            <Link to={`/member/groups/${group.id}?tab=settlements`} className="text-label-md font-label text-primary hover:underline">
              View all
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-gutter-sm">
            {pendingSettlements.slice(0, 3).map((settlement: any) => (
              <div
                key={settlement.id}
                className="p-gutter-sm bg-surface-container-lowest rounded-lg"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <div className="w-2 h-2 rounded-full bg-warning shrink-0" />
                    <div className="min-w-0">
                      <p className="text-body-md font-medium text-on-surface">
                        {settlement.fromMemberName || 'Someone'} owes {settlement.toMemberName || 'someone'} —{' '}
                        <span className="tabular-nums">{formatCurrency(settlement.amount)}</span>
                      </p>
                      <p className="text-body-sm text-on-surface-variant truncate">
                        {settlement.expenseTitle || 'Expense'}
                      </p>
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => navigate('/member/settlements')}>
                    Settle
                  </Button>
                </div>
                <NettedBreakdown
                  breakdown={settlement.breakdown}
                  grossForwardAmount={settlement.grossForwardAmount}
                  grossOffsetAmount={settlement.grossOffsetAmount}
                  fromMemberName={settlement.fromMemberName}
                  toMemberName={settlement.toMemberName}
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    ) : null;

    return (
      <div className="space-y-gutter-lg">
        {/* Group Header */}
        <Card>
          <CardContent className="p-gutter-lg">
            <div className="flex items-start justify-between gap-gutter-md">
              <div className="flex-1 min-w-0">
                <h2 className="text-headline-md font-headline text-on-surface">{group.name}</h2>
                <p className="text-body-md text-on-surface-variant mt-1">{group.description || 'No description'}</p>
              </div>
              <div
                className={`w-3 h-3 rounded-full shrink-0 mt-1.5 ${
                  myBalance > 0 ? 'bg-success' : myBalance < 0 ? 'bg-danger' : 'bg-secondary'
                }`}
              />
            </div>

            <div className="mt-gutter-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
              <div className="p-gutter-md bg-surface-container-lowest rounded-lg">
                <p className="text-label-sm font-label text-on-surface-variant">Members</p>
                <p className="text-title-lg font-title text-on-surface money tabular-nums">{memberCount}</p>
              </div>
              <div className="p-gutter-md bg-surface-container-lowest rounded-lg">
                <p className="text-label-sm font-label text-on-surface-variant">Total Expenses</p>
                <p className="text-title-lg font-title text-on-surface money tabular-nums">{formatCurrency(totalExpenses)}</p>
              </div>
              <div className="p-gutter-md bg-surface-container-lowest rounded-lg">
                <p className="text-label-sm font-label text-on-surface-variant">You are owed</p>
                <p className="text-title-lg font-title text-on-surface money tabular-nums text-success">
                  {myBalance > 0 ? formatCurrency(myBalance) : '₹0'}
                </p>
              </div>
              <div className="p-gutter-md bg-surface-container-lowest rounded-lg">
                <p className="text-label-sm font-label text-on-surface-variant">You owe</p>
                <p className="text-title-lg font-title text-on-surface money tabular-nums text-danger">
                  {myBalance < 0 ? formatCurrency(Math.abs(myBalance)) : '₹0'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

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
              <Link to={`/member/groups/${group.id}?tab=expenses`} className="text-label-md font-label text-primary hover:underline">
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
                          <span className="material-symbols-outlined text-[20px] text-on-accent-tint" aria-hidden="true">
                            receipt
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface truncate">{expense.title}</p>
                          <p className="text-body-sm text-on-surface-variant truncate">
                            Paid by {expense.paidByName || 'Unknown'} • {formatRelativeDate(expense.date)}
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
              {expenses.map((expense) => (
                <motion.div key={expense.id} variants={memberListItemVariants} className="flex items-center gap-gutter-sm p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors">
                  <Link
                    to={`/member/expenses/${expense.id}`}
                    className="flex flex-1 items-center justify-between min-w-0"
                  >
                    <div className="flex items-center gap-gutter-md min-w-0">
                      <div className="w-12 h-12 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[24px] text-on-accent-tint" aria-hidden="true">
                          receipt
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-body-md font-medium text-on-surface truncate">{expense.title}</p>
                        <p className="text-body-sm text-on-surface-variant truncate">
                          {expense.category} • Paid by {expense.paidByName || 'Unknown'} • {formatRelativeDate(expense.date)}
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
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Trash2 className="h-4 w-4" />}
                    onClick={() => handleDeleteExpense(expense.id)}
                    aria-label={`Delete ${expense.title}`}
                  />
                </motion.div>
              ))}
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
                {pendingSettlements.map((settlement: any) => (
                  <div
                    key={settlement.id}
                    className="p-gutter-md bg-surface-container-lowest rounded-lg"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-gutter-md min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-warning-container flex items-center justify-center shrink-0">
                          <CreditCard className="h-5 w-5 text-on-warning-container" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface">
                            {settlement.fromMemberName || 'Someone'} owes {settlement.toMemberName || 'someone'}
                          </p>
                          <p className="text-body-sm text-on-surface-variant truncate">
                            {settlement.expenseTitle || 'Expense'} • {formatRelativeDate(settlement.createdAt)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-gutter-md">
                        <p className="text-body-lg font-title text-on-surface money tabular-nums text-warning">
                          {formatCurrency(settlement.amount)}
                        </p>
                        <Button size="sm" variant="secondary" onClick={() => navigate('/member/settlements')}>
                          Record Payment
                        </Button>
                      </div>
                    </div>
                    <NettedBreakdown
                      breakdown={settlement.breakdown}
                      grossForwardAmount={settlement.grossForwardAmount}
                      grossOffsetAmount={settlement.grossOffsetAmount}
                      fromMemberName={settlement.fromMemberName}
                      toMemberName={settlement.toMemberName}
                    />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          {completedSettlements.length > 0 && (
            <Card>
              <CardHeader>
                <span className="text-label-lg font-label text-on-surface-variant">Completed</span>
              </CardHeader>
              <CardContent>
                <div className="space-y-gutter-sm">
                  {completedSettlements.slice(0, 10).map((settlement: any) => (
                    <div
                      key={settlement.id}
                      className="flex items-center justify-between p-gutter-sm rounded-lg"
                    >
                      <div className="flex items-center gap-gutter-sm min-w-0">
                        <div className="w-2 h-2 rounded-full bg-success shrink-0" />
                        <div>
                          <p className="text-body-md text-on-surface">
                            {settlement.fromMemberName || 'Someone'} paid {settlement.toMemberName || 'someone'}
                          </p>
                          <p className="text-body-sm text-on-surface-variant truncate">
                            {settlement.expenseTitle || 'Expense'} • {formatRelativeDate(settlement.completedAt || settlement.createdAt)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 ml-gutter-md">
                        <p className="text-body-md font-medium text-on-surface money tabular-nums text-success">
                          {formatCurrency(settlement.amount)}
                        </p>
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
              <span className="text-label-lg font-label text-on-surface-variant">Completed</span>
            </CardHeader>
            <CardContent>
              <div className="space-y-gutter-sm">
                {completedSettlements.slice(0, 10).map((settlement: any) => (
                  <div
                    key={settlement.id}
                    className="flex items-center justify-between p-gutter-sm rounded-lg"
                  >
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      <div className="w-2 h-2 rounded-full bg-success shrink-0" />
                      <div>
                        <p className="text-body-md text-on-surface">
                          {settlement.fromMemberName || 'Someone'} paid {settlement.toMemberName || 'someone'}
                        </p>
                        <p className="text-body-sm text-on-surface-variant truncate">
                          {settlement.expenseTitle || 'Expense'} • {formatRelativeDate(settlement.completedAt || settlement.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-gutter-md">
                      <p className="text-body-md font-medium text-on-surface money tabular-nums text-success">
                        {formatCurrency(settlement.amount)}
                      </p>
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
      <div className="border-b border-outline-variant">
        <nav className="hide-scrollbar flex gap-gutter-md overflow-x-auto pb-px" aria-label="Group tabs">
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

      {activeTab === 'overview' && renderOverview()}
      {activeTab === 'expenses' && renderExpenses()}
      {activeTab === 'members' && renderMembers()}
      {activeTab === 'settlements' && renderSettlements()}
    </div>
  );
};