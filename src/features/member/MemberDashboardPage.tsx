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
import { Modal } from '../../components/ui/Modal';
import { StateBanner } from '../../components/ui/StateBanner';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import { Avatar } from '../../components/ui/Avatar';
import { NettedBreakdown } from '../../components/ui/NettedBreakdown';
import { formatCurrency, formatRelativeDate, formatMonthDay, pluralize } from '../../utils/format';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  Plus,
  ReceiptText,
  Scale,
  Sparkles,
  UsersRound,
  Wallet,
} from 'lucide-react';
import { motion, type Variants } from 'framer-motion';
import { memberListItemVariants, StaggerGroup, HoverCard } from '../../components/ui/Motion';

interface DashboardData {
  totalOwed: number;
  totalOwe: number;
  netBalance: number;
  groups: Array<{
    group: any;
    memberCount: number;
    totalExpenses: number;
    myBalance: number;
    currentMemberId?: string;
    recentExpenses: any[];
  }>;
  recentExpenses: any[];
  pendingSettlements: any[];
  upcomingSubscriptions: any[];
  personalSummary: { month: string; spent: number; budget: number; utilizationPercent: number } | null;
}

const sectionVariants: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.18, ease: 'easeOut' } },
};

/** Collect member names already present in the dashboard payload (expense shares). */
function collectMemberNames(recentExpenses: any[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const expense of recentExpenses || []) {
    for (const share of Array.isArray(expense?.shares) ? expense.shares : []) {
      const name = share?.member?.name;
      if (typeof name === 'string' && name.trim() && !seen.has(name)) {
        seen.add(name);
        names.push(name);
      }
    }
    const payerName = expense?.paidByName ?? expense?.paidBy?.name;
    if (typeof payerName === 'string' && payerName.trim() && !seen.has(payerName)) {
      seen.add(payerName);
      names.push(payerName);
    }
  }
  return names;
}

function netLabel(net: number): string {
  if (net > 0) return 'Overall, you should receive this amount.';
  if (net < 0) return 'Overall, you should pay this amount.';
  return 'All balances are even.';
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

  const netBalance = data?.netBalance || 0;
  const totalOwed = data?.totalOwed || 0;
  const totalOwe = data?.totalOwe || 0;
  const personalSpent = data?.personalSummary?.spent || 0;
  const personalBudget = data?.personalSummary?.budget || 0;
  const utilization = Math.max(0, Math.min(100, data?.personalSummary?.utilizationPercent || 0));

  return (
    <>
      <StaggerGroup respectReducedMotion className="space-y-gutter-lg sm:space-y-gutter-xl">
        {/* Header */}
        <motion.div variants={sectionVariants}>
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
                  className="flex-1 sm:flex-none"
                >
                  Monthly Wrapped
                </Button>
                <Button
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={handleQuickAddExpense}
                  className="flex-1 sm:flex-none"
                >
                  Add Expense
                </Button>
              </>
            }
          />
        </motion.div>

        {/* Admin preview banner: compact, only in admin preview mode */}
        {isViewingAsMember && (
          <motion.div variants={sectionVariants}>
            <StateBanner
              compact
              variant="info"
              title="Admin preview"
              description="You are viewing the app as a member."
              actionLabel="Return to Admin"
              onAction={handleReturnToAdmin}
            />
          </motion.div>
        )}

        {/* Financial overview: one cohesive card */}
        <motion.div variants={sectionVariants}>
          <Card className="overflow-hidden">
            <div className="p-gutter-lg">
              <div className="flex flex-col gap-gutter-lg md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-gutter-sm">
                    <span className="w-9 h-9 rounded-xl bg-accent-tint flex items-center justify-center shrink-0">
                      <Scale className="h-[18px] w-[18px] text-on-accent-tint" aria-hidden="true" />
                    </span>
                    <span className="text-label-lg font-label text-on-surface-variant">Net balance</span>
                  </div>
                  <div
                    className={`mt-gutter-sm text-display-lg-mobile sm:text-display-lg font-display money tabular-nums break-words ${
                      netBalance > 0
                        ? 'text-success'
                        : netBalance < 0
                          ? 'text-danger'
                          : 'text-on-surface'
                    }`}
                  >
                    {netBalance > 0 ? '+' : ''}
                    {formatCurrency(netBalance)}
                  </div>
                  <p className="text-body-sm text-on-surface-variant mt-1">{netLabel(netBalance)}</p>
                </div>

                <div className="grid grid-cols-2 gap-gutter-sm md:gap-gutter-md md:min-w-[320px]">
                  <div className="rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md min-w-0">
                    <div className="flex items-center gap-1.5 text-label-md font-label text-on-surface-variant">
                      <ArrowDownLeft className="h-4 w-4 text-success shrink-0" aria-hidden="true" />
                      <span className="truncate">You are owed</span>
                    </div>
                    <p className="mt-1.5 text-title-lg sm:text-headline-md font-display text-success money tabular-nums break-words">
                      {formatCurrency(totalOwed)}
                    </p>
                    <p className="text-body-xs text-on-surface-variant mt-0.5">From all groups</p>
                  </div>

                  <div className="rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md min-w-0">
                    <div className="flex items-center gap-1.5 text-label-md font-label text-on-surface-variant">
                      <ArrowUpRight className="h-4 w-4 text-danger shrink-0" aria-hidden="true" />
                      <span className="truncate">You owe</span>
                    </div>
                    <p className="mt-1.5 text-title-lg sm:text-headline-md font-display text-danger money tabular-nums break-words">
                      {formatCurrency(totalOwe)}
                    </p>
                    <p className="text-body-xs text-on-surface-variant mt-0.5">To all groups</p>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>

        {/* Personal spending and upcoming renewals */}
        <motion.div variants={sectionVariants}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <Card className="h-full flex flex-col">
              <CardHeader className="py-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-accent-tint flex items-center justify-center shrink-0">
                      <Wallet className="h-[18px] w-[18px] text-on-accent-tint" aria-hidden="true" />
                    </span>
                    <span className="text-title-md font-title text-on-surface truncate">Personal spending</span>
                  </div>
                  <Link to="/member/personal" className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline shrink-0">
                    Open
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <p className="text-headline-lg font-display text-on-surface money tabular-nums break-words">
                  {formatCurrency(personalSpent)}
                </p>
                {personalBudget > 0 ? (
                  <div className="mt-gutter-sm">
                    <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                      <span className="text-on-surface-variant">Budget {formatCurrency(personalBudget)}</span>
                      <span className="font-medium text-on-surface tabular-nums shrink-0">
                        {data?.personalSummary?.utilizationPercent || 0}% used
                      </span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-surface-container overflow-hidden" aria-hidden="true">
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 ${
                          (data?.personalSummary?.utilizationPercent || 0) > 100
                            ? 'bg-danger'
                            : (data?.personalSummary?.utilizationPercent || 0) > 80
                              ? 'bg-warning'
                              : 'bg-success'
                        }`}
                        style={{ width: `${utilization}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="mt-gutter-sm flex items-center gap-gutter-sm rounded-lg border border-dashed border-outline-variant bg-surface-container-low p-gutter-sm">
                    <Wallet className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                    <p className="text-body-sm text-on-surface-variant">
                      No monthly budget set yet. Open Personal to set one.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="h-full flex flex-col">
              <CardHeader className="py-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-accent-tint flex items-center justify-center shrink-0">
                      <CalendarClock className="h-[18px] w-[18px] text-on-accent-tint" aria-hidden="true" />
                    </span>
                    <span className="text-title-md font-title text-on-surface truncate">Upcoming renewals</span>
                  </div>
                  <Link to="/member/subscriptions" className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline shrink-0">
                    Manage
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                {data?.upcomingSubscriptions && data.upcomingSubscriptions.length > 0 ? (
                  <div className="space-y-gutter-sm">
                    {data.upcomingSubscriptions.slice(0, 3).map((subscription) => (
                      <div
                        key={subscription.id}
                        className="flex items-center justify-between gap-gutter-sm rounded-lg bg-surface-container-low p-gutter-sm"
                      >
                        <div className="flex items-center gap-gutter-sm min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                            <ReceiptText className="h-4 w-4 text-on-accent-tint" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-body-md font-medium text-on-surface truncate">{subscription.name}</p>
                            <p className="text-body-xs text-on-surface-variant truncate">
                              {subscription.group?.name || 'Group'} · {formatMonthDay(subscription.nextRenewalDate)}
                            </p>
                          </div>
                        </div>
                        <span className="text-body-md font-medium text-on-surface money tabular-nums shrink-0">
                          {formatCurrency(Number(subscription.amount || 0))}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-gutter-md rounded-lg border border-dashed border-outline-variant bg-surface-container-low p-gutter-md">
                    <span className="w-10 h-10 rounded-full bg-accent-tint flex items-center justify-center shrink-0">
                      <CalendarClock className="h-5 w-5 text-on-accent-tint" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-body-md font-medium text-on-surface">Nothing due soon</p>
                      <p className="text-body-sm text-on-surface-variant">No renewals in the next 30 days.</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </motion.div>

        {/* Pending Settlements */}
        {data?.pendingSettlements && data.pendingSettlements.length > 0 && (
          <motion.div variants={sectionVariants}>
            <Card>
              <CardHeader className="py-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="text-title-md font-title text-on-surface">Pending settlements</span>
                  <Link to="/member/settlements" className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline shrink-0">
                    View all
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="space-y-gutter-sm">
                {data.pendingSettlements.slice(0, 3).map((settlement) => {
                  const myMemberId = data.groups.find(
                    (entry) => entry.group?.id === settlement.groupId,
                  )?.currentMemberId;
                  const isIOwe = Boolean(myMemberId && settlement.fromMemberId === myMemberId);
                  const isOwedToMe = Boolean(myMemberId && settlement.toMemberId === myMemberId);
                  const fromName = settlement.fromMemberName || 'Someone';
                  const toName = settlement.toMemberName || 'someone';
                  return (
                  <div
                    key={settlement.id}
                    className="p-gutter-sm bg-surface-container-lowest rounded-lg border border-outline-variant"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <div className="flex items-center gap-gutter-sm min-w-0">
                        <span className="w-9 h-9 rounded-full bg-warning-container flex items-center justify-center shrink-0">
                          <CalendarClock className="h-4 w-4 text-warning" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface">
                            {settlement.fromMemberName && settlement.toMemberName ? (
                              <>
                                {isIOwe ? `You owe ${toName}` : isOwedToMe ? `${fromName} owes you` : `${fromName} owes ${toName}`}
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
                      <Button size="sm" variant="secondary" className="shrink-0" onClick={() => navigate('/member/settlements')}>
                        {isIOwe ? 'Settle' : 'View'}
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
                  );
                })}
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Your Groups */}
        <motion.div variants={sectionVariants} className="space-y-gutter-md">
          <div className="flex items-center justify-between">
            <span className="text-title-md font-title text-on-surface">Your Groups</span>
            <Link to="/member/groups" className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline">
              View all
            </Link>
          </div>

          {data?.groups && data.groups.length > 0 ? (
            <StaggerGroup
              respectReducedMotion
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md"
            >
              {data.groups.map(({ group, memberCount, totalExpenses, myBalance, recentExpenses }) => {
                const memberNames = collectMemberNames(recentExpenses);
                const shownNames = memberNames.slice(0, 3);
                const extraMembers = Math.max(0, memberCount - shownNames.length);
                return (
                  <motion.div key={group.id} variants={memberListItemVariants} className="block group">
                    <Link to={`/member/groups/${group.id}`} className="block h-full">
                      <HoverCard className="h-full">
                        <Card className="h-full">
                          <CardContent className="p-gutter-md sm:p-gutter-lg flex flex-col h-full">
                            <div className="flex items-start justify-between gap-gutter-sm mb-gutter-md">
                              <div className="flex items-center gap-gutter-sm min-w-0">
                                <span className="w-10 h-10 rounded-xl bg-accent text-on-accent flex items-center justify-center shrink-0 text-label-lg font-label">
                                  {String(group.name || '?').trim().slice(0, 2).toUpperCase()}
                                </span>
                                <div className="min-w-0">
                                  <h3 className="text-title-md font-title text-on-surface truncate group-hover:text-primary">
                                    {group.name}
                                  </h3>
                                  <p className="text-body-sm text-on-surface-variant mt-0.5 truncate">
                                    {group.description || 'No description'}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-gutter-sm py-0.5 text-label-sm font-label shrink-0 ${
                                  myBalance > 0
                                    ? 'bg-success-container text-on-success-container'
                                    : myBalance < 0
                                      ? 'bg-danger-container text-on-danger-container'
                                      : 'bg-surface-container text-on-surface-variant'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    myBalance > 0 ? 'bg-success' : myBalance < 0 ? 'bg-danger' : 'bg-secondary'
                                  }`}
                                />
                                {myBalance > 0 ? 'Owed to you' : myBalance < 0 ? 'You owe' : 'Settled up'}
                              </span>
                            </div>

                            <div className="flex items-center gap-gutter-sm mb-gutter-md min-w-0">
                              {shownNames.length > 0 ? (
                                <div className="flex items-center -space-x-2 shrink-0">
                                  {shownNames.map((name) => (
                                    <Avatar
                                      key={name}
                                      name={name}
                                      size="sm"
                                      className="ring-2 ring-surface-container-lowest"
                                    />
                                  ))}
                                </div>
                              ) : (
                                <span className="w-8 h-8 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                                  <UsersRound className="h-4 w-4 text-on-accent-tint" aria-hidden="true" />
                                </span>
                              )}
                              <span className="text-body-sm text-on-surface-variant truncate">
                                {memberCount} {pluralize(memberCount, 'member')}
                                {extraMembers > 0 && shownNames.length > 0 ? ` · +${extraMembers} more` : ''}
                              </span>
                            </div>

                            <div className="rounded-lg bg-surface-container-low p-gutter-sm">
                              <div className="flex items-center justify-between gap-gutter-sm">
                                <span className="text-body-sm text-on-surface-variant">Your balance</span>
                                <span
                                  className={`text-title-lg font-title money tabular-nums ${
                                    myBalance > 0
                                      ? 'text-success'
                                      : myBalance < 0
                                        ? 'text-danger'
                                        : 'text-on-surface'
                                  }`}
                                >
                                  {myBalance > 0 ? '+' : ''}
                                  {formatCurrency(myBalance)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-gutter-sm mt-1">
                                <span className="text-body-xs text-on-surface-variant">Total expenses</span>
                                <span className="text-body-sm font-medium text-on-surface money tabular-nums">
                                  {formatCurrency(totalExpenses)}
                                </span>
                              </div>
                            </div>

                            {recentExpenses.length > 0 && (
                              <div className="mt-gutter-md pt-gutter-sm border-t border-outline-variant">
                                <p className="text-label-sm font-label text-on-surface-variant mb-1">
                                  Recent activity
                                </p>
                                <div className="space-y-1">
                                  {recentExpenses.slice(0, 2).map((expense) => (
                                    <div
                                      key={expense.id}
                                      className="flex items-center justify-between gap-gutter-sm text-body-sm"
                                    >
                                      <span className="text-on-surface-variant truncate">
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

                            <div className="mt-auto pt-gutter-md flex items-center justify-end gap-1 text-label-sm font-label text-on-surface-variant group-hover:text-primary transition-colors">
                              <span>Open group</span>
                              <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            </div>
                          </CardContent>
                        </Card>
                      </HoverCard>
                    </Link>
                  </motion.div>
                );
              })}
            </StaggerGroup>
          ) : (
            <Card>
              <CardContent className="py-gutter-xl text-center">
                <EmptyState
                  icon={<UsersRound className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />}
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
        </motion.div>

        {/* Recent Expenses Across All Groups */}
        {data?.recentExpenses && data.recentExpenses.length > 0 && (
          <motion.div variants={sectionVariants}>
            <Card>
              <CardHeader className="py-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="text-title-md font-title text-on-surface">Recent Expenses</span>
                  <Link to="/member/activity" className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline shrink-0">
                    View all
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="space-y-1">
                {data.recentExpenses.slice(0, 5).map((expense) => (
                  <Link
                    key={expense.id}
                    to={`/member/expenses/${expense.id}`}
                    className="block p-gutter-sm rounded-lg hover:bg-surface-container-lowest border border-transparent hover:border-outline-variant transition-colors"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <div className="flex items-center gap-gutter-sm min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-accent-tint flex items-center justify-center shrink-0">
                          <CategoryIcon
                            category={expense.category}
                            className="h-5 w-5 text-on-accent-tint"
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface truncate">
                            {expense.title}
                          </p>
                          <p className="text-body-sm text-on-surface-variant truncate">
                            {expense.paidByName ? `Paid by ${expense.paidByName}` : 'Payer unknown'}
                            <span className="hidden sm:inline"> • {expense.groupName || 'Unknown group'}</span>
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-body-md font-medium text-on-surface money tabular-nums">
                          {formatCurrency(expense.amount)}
                        </p>
                        <p className="text-body-xs text-on-surface-variant">
                          {formatRelativeDate(expense.date)}
                        </p>
                      </div>
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </motion.div>
        )}
      </StaggerGroup>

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
    </>
  );
};
