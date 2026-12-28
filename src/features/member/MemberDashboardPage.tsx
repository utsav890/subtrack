import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useAppState } from '../../context/AppStateContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency, formatRelativeDate, pluralize } from '../../utils/format';
import { Plus, UsersRound, Sparkles, ChevronRight } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { motion } from 'framer-motion';
import { memberListItemVariants, StaggerGroup, HoverCard } from '../../components/ui/Motion';
import { StateBanner } from '../../components/ui/StateBanner';
import { NettedBreakdown } from '../../components/ui/NettedBreakdown';

interface DashboardData {
  totalOwed: number;
  totalOwe: number;
  netBalance: number;
  groups: Array<{
    group: any;
    memberCount: number;
    totalExpenses: number;
    myBalance: number;
    recentExpenses: any[];
  }>;
  recentExpenses: any[];
  pendingSettlements: any[];
  upcomingSubscriptions: any[];
  personalSummary: { month: string; spent: number; budget: number; utilizationPercent: number } | null;
}

export const MemberDashboardPage: React.FC = () => {
  const { user, isSuperAdmin } = useAuth();
  const { role, setRole } = useAppState();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showGroupPicker, setShowGroupPicker] = useState(false);

  const isViewingAsMember = role === 'member' && isSuperAdmin;

  const handleReturnToAdmin = () => {
    setRole('admin');
    navigate('/admin/dashboard');
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const dashboard = await apiClient.getDashboardData();
        setData(dashboard);
      } catch (err) {
        setError('Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const handleQuickAddExpense = () => {
    if (!data?.groups.length) {
      navigate('/member/groups');
      return;
    }
    if (data.groups.length === 1) {
      navigate(`/member/groups/${data.groups[0].group.id}/add-expense`);
      return;
    }
    setShowGroupPicker(true);
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-4xl mx-auto">
        <EmptyState
          icon={<span className="material-symbols-outlined text-[24px] text-on-surface-variant">error</span>}
          title="Unable to load dashboard"
          description={error}
          action={<Button onClick={() => window.location.reload()}>Retry</Button>}
        />
      </div>
    );
  }

  return (
    <div className="space-y-gutter-lg">
      <PageHeading
        title="Dashboard"
        subtitle={user ? `Welcome back, ${user.name.split(' ')[0]}!` : 'Track your shared expenses'}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Sparkles className="h-4 w-4" />}
              onClick={() => navigate('/member/wrapped')}
            >
              Monthly Wrapped
            </Button>
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={handleQuickAddExpense}>
              Add Expense
            </Button>
          </>
        }
      />

      {isViewingAsMember && (
        <StateBanner
          variant="info"
          title="Viewing as member"
          description="You are viewing the app as a member. Switch back to admin mode when ready."
          actionLabel="Return to Admin"
          onAction={handleReturnToAdmin}
        />
      )}

      {/* Balance Summary - all values come from /financial/summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
        <Card>
          <CardHeader className="pb-gutter-sm">
            <div className="flex items-center justify-between">
              <span className="text-label-lg font-label text-on-surface-variant">You are owed</span>
              <span className="text-body-sm text-success">Total: {formatCurrency(data?.totalOwed || 0)}</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-display text-on-surface money tabular-nums text-accent">
              {formatCurrency(data?.totalOwed || 0)}
            </div>
            <p className="text-body-sm text-on-surface-variant mt-1">
              From friends across all groups
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-gutter-sm">
            <div className="flex items-center justify-between">
              <span className="text-label-lg font-label text-on-surface-variant">You owe</span>
              <span className="text-body-sm text-danger">Total: {formatCurrency(data?.totalOwe || 0)}</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-display text-on-surface money tabular-nums text-danger">
              {formatCurrency(data?.totalOwe || 0)}
            </div>
            <p className="text-body-sm text-on-surface-variant mt-1">
              To friends across all groups
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-gutter-sm">
            <span className="text-label-lg font-label text-on-surface-variant">Net balance</span>
          </CardHeader>
          <CardContent>
            <div className={`text-3xl font-display money tabular-nums ${
              (data?.netBalance || 0) > 0 ? 'text-success' : (data?.netBalance || 0) < 0 ? 'text-danger' : 'text-on-surface'
            }`}>
              {(data?.netBalance || 0) > 0 ? '+' : ''}{formatCurrency(data?.netBalance || 0)}
            </div>
            <p className="text-body-sm text-on-surface-variant mt-1">
              {(data?.netBalance || 0) > 0 ? 'You should receive this amount' : (data?.netBalance || 0) < 0 ? 'You should pay this amount' : 'All balances are even'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Monthly personal summary and upcoming renewals */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="text-title-md font-title text-on-surface">Personal spending</span>
              <Link to="/member/personal" className="text-label-md font-label text-primary hover:underline">
                Open
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-display text-on-surface money tabular-nums">
              {formatCurrency(data?.personalSummary?.spent || 0)}
            </p>
            <p className="text-body-sm text-on-surface-variant mt-1">
              {data?.personalSummary?.budget
                ? `Budget ${formatCurrency(data.personalSummary.budget)} • ${data.personalSummary.utilizationPercent}% used`
                : 'No monthly budget set yet'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="text-title-md font-title text-on-surface">Upcoming renewals</span>
              <Link to="/member/subscriptions" className="text-label-md font-label text-primary hover:underline">
                Manage
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {data?.upcomingSubscriptions && data.upcomingSubscriptions.length > 0 ? (
              <div className="space-y-gutter-sm">
                {data.upcomingSubscriptions.slice(0, 3).map((subscription) => (
                  <div key={subscription.id} className="flex items-center justify-between gap-gutter-sm text-body-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-on-surface truncate">{subscription.name}</p>
                      <p className="text-on-surface-variant">
                        {subscription.group?.name || 'Group'} • {formatRelativeDate(subscription.nextRenewalDate)}
                      </p>
                    </div>
                    <span className="font-medium text-on-surface money tabular-nums shrink-0">
                      {formatCurrency(Number(subscription.amount || 0))}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-body-sm text-on-surface-variant">No renewals in the next 30 days.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Pending Settlements */}
      {data?.pendingSettlements && data.pendingSettlements.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-title-md font-title text-on-surface">Pending Settlements</span>
              <Link
                to="/member/settlements"
                className="text-label-md font-label text-primary hover:underline"
              >
                View all
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-gutter-sm">
              {data.pendingSettlements.slice(0, 3).map((settlement) => (
                <div
                  key={settlement.id}
                  className="p-gutter-sm bg-surface-container-lowest rounded-lg"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      <div className="w-2 h-2 rounded-full bg-warning shrink-0" />
                      <div className="min-w-0">
                        <p className="text-body-md font-medium text-on-surface">
                          {settlement.fromMemberName && settlement.toMemberName ? (
                            <>
                              {settlement.fromMemberName === user?.name ? 'You' : settlement.fromMemberName}{' '}
                              {settlement.fromMemberName === user?.name ? 'owe' : 'owes'}{' '}
                              {settlement.toMemberName === user?.name ? 'you' : settlement.toMemberName}
                              {' — '}
                              <span className="tabular-nums">{formatCurrency(settlement.amount)}</span>
                            </>
                          ) : (
                            'Settlement pending'
                          )}
                        </p>
                        <p className="text-body-sm text-on-surface-variant truncate">
                          {settlement.groupName ? `${settlement.groupName} · ` : ''}
                          {settlement.expenseTitle || 'Group settlement'}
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
      )}

      {/* Your Groups */}
      <div className="space-y-gutter-md">
        <div className="flex items-center justify-between">
          <span className="text-title-md font-title text-on-surface">Your Groups</span>
          <Link to="/member/groups" className="text-label-md font-label text-primary hover:underline">
            View all
          </Link>
        </div>

        {data?.groups && data.groups.length > 0 ? (
          <StaggerGroup
            respectReducedMotion
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md"
          >
            {data.groups.map(({ group, memberCount, totalExpenses, myBalance, recentExpenses }) => (
              <motion.div key={group.id} variants={memberListItemVariants} className="block group">
                <Link
                  to={`/member/groups/${group.id}`}
                  className="block"
                >
                  <HoverCard className="h-full">
                    <Card className="h-full">
                      <CardContent className="p-gutter-lg">
                    <div className="flex items-start justify-between gap-gutter-md mb-gutter-md">
                      <div className="flex-1 min-w-0">
                        <h3 className="text-title-md font-title text-on-surface truncate group-hover:text-primary">
                          {group.name}
                        </h3>
                        <p className="text-body-sm text-on-surface-variant mt-0.5 truncate">
                          {group.description || 'No description'}
                        </p>
                      </div>
                      <div
                        className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${
                          myBalance > 0 ? 'bg-success' : myBalance < 0 ? 'bg-danger' : 'bg-secondary'
                        }`}
                      />
                    </div>

                    <div className="flex items-center gap-gutter-sm mb-gutter-md">
                      <div className="w-10 h-10 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                        <UsersRound className="h-5 w-5 text-on-accent-tint" aria-hidden="true" />
                      </div>
                      <span className="text-body-sm text-on-surface-variant">
                        {memberCount} {pluralize(memberCount, 'member')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-body-sm">
                      <span className="text-on-surface-variant">Total expenses</span>
                      <span className="font-medium text-on-surface money tabular-nums">
                        {formatCurrency(totalExpenses)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-body-sm mt-1">
                      <span className="text-on-surface-variant">Your balance</span>
                      <span
                        className={`font-medium money tabular-nums ${
                          myBalance > 0 ? 'text-success' : myBalance < 0 ? 'text-danger' : 'text-on-surface'
                        }`}
                      >
                        {myBalance > 0 ? '+' : ''}{formatCurrency(myBalance)}
                      </span>
                    </div>

                    {recentExpenses.length > 0 && (
                      <div className="mt-gutter-md pt-gutter-md border-t border-outline-variant">
                        <p className="text-label-sm font-label text-on-surface-variant mb-1">
                          Recent activity
                        </p>
                        <div className="space-y-1 max-h-24 overflow-y-auto">
                          {recentExpenses.slice(0, 2).map((expense) => (
                            <div
                              key={expense.id}
                              className="flex items-center justify-between text-body-sm"
                            >
                              <span className="text-on-surface-variant truncate pr-2">
                                {expense.title}
                              </span>
                              <span className="font-medium text-on-surface money tabular-nums shrink-0">
                                {formatCurrency(expense.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </HoverCard>
              </Link>
            </motion.div>
            ))}
          </StaggerGroup>
        ) : (
          <Card>
            <CardContent className="py-gutter-xl text-center">
              <EmptyState
                icon={<span className="material-symbols-outlined text-[24px] text-on-surface-variant">folder_shared</span>}
                title="No groups yet"
                description="Create or join a group to start splitting expenses with friends."
                action={
                  <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/member/groups')}>
                    Create Group
                  </Button>
                }
              />
            </CardContent>
          </Card>
        )}
      </div>

      {/* Recent Expenses Across All Groups */}
      {data?.recentExpenses && data.recentExpenses.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <span className="text-title-md font-title text-on-surface">Recent Expenses</span>
              <Link
                to="/member/activity"
                className="text-label-md font-label text-primary hover:underline"
              >
                View all
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-gutter-sm">
              {data.recentExpenses.slice(0, 5).map((expense) => (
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
                        <p className="text-body-md font-medium text-on-surface truncate">
                          {expense.title}
                        </p>
                        <p className="text-body-sm text-on-surface-variant truncate">
                          {expense.groupName || 'Unknown group'} • {formatRelativeDate(expense.date)}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-gutter-md">
                      <p className="text-body-md font-medium text-on-surface money tabular-nums">
                        {formatCurrency(expense.amount)}
                      </p>
                      <p className="text-body-sm text-on-surface-variant">
                        Paid by {expense.paidByName || 'Unknown'}
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Modal
        open={showGroupPicker}
        onClose={() => setShowGroupPicker(false)}
        title="Choose a group"
        description="Select which group to add this expense to."
        size="sm"
      >
        <div className="space-y-2">
          {(data?.groups || []).map((membership) => (
            <button
              key={membership.group.id}
              type="button"
              onClick={() => {
                setShowGroupPicker(false);
                navigate(`/member/groups/${membership.group.id}/add-expense`);
              }}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 text-left transition-colors hover:border-primary/40 hover:bg-surface-container cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-body-md font-medium text-on-surface truncate">
                  {membership.group.name}
                </p>
                <p className="text-body-xs text-on-surface-variant">
                  {pluralize(membership.group.memberCount ?? 1, 'member')}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
};