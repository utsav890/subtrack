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
import { Avatar } from '../../components/ui/Avatar';
import { NettedBreakdown } from '../../components/ui/NettedBreakdown';
import { formatCurrency, formatDisplayText, formatRelativeDate, formatMonthDay, pluralize } from '../../utils/format';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Plus,
  Scale,
  Sparkles,
  UsersRound,
} from 'lucide-react';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import {
  AnimatedCurrency,
  memberListItemVariants,
  StaggerGroup,
  HoverCard,
} from '../../components/ui/Motion';
import {
  IllustrationBadge,
  PastelDecoration,
  PastelPanel,
  SegmentedProgress,
  Sparkline,
  TransactionRow,
} from '../../components/finance/FinUI';
import { FinIllustration } from '../../components/illustrations/FinIllustrations';
import type { MemberInsights as MemberInsightsData } from '../../services/apiClient';
import { MemberInsights, insightsMonthLabel } from './MemberInsights';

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
    membersPreview?: Array<{ id?: string; name: string; avatarUrl?: string | null }>;
    recentExpenses: any[];
  }>;
  recentExpenses: any[];
  pendingSettlements: any[];
  upcomingSubscriptions: any[];
  personalSummary: { month: string; spent: number; budget: number; utilizationPercent: number } | null;
  insights?: MemberInsightsData | null;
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

/** Whole days from today to the renewal date. 0 means due today. */
function daysUntil(isoDate: string): number | null {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return null;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfDate = new Date(date);
  startOfDate.setHours(0, 0, 0, 0);
  return Math.round((startOfDate.getTime() - startOfToday.getTime()) / 86400000);
}

function renewalDueLabel(days: number | null): string {
  if (days === null) return 'Date unknown';
  if (days < 0) return 'Overdue';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

const settlementStatusPill: Record<'warning' | 'success' | 'neutral', string> = {
  warning: 'bg-warning-container text-on-warning-container',
  success: 'bg-success-container text-on-success-container',
  neutral: 'bg-surface-container-high text-on-surface-variant',
};

function settlementStatus(settlement: any): { label: string; tone: 'warning' | 'success' | 'neutral' } {
  if (Number(settlement.pendingAmount || 0) > 0.005) {
    return { label: 'Awaiting confirmation', tone: 'warning' };
  }
  const raw = String(settlement.status || '').toUpperCase();
  if (raw === 'PARTIAL') return { label: 'Partially paid', tone: 'warning' };
  if (raw === 'COMPLETED') return { label: 'Completed', tone: 'success' };
  return { label: 'Unpaid', tone: 'neutral' };
}

export const MemberDashboardPage: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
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
          icon={<CircleAlert className="h-6 w-6 text-on-surface-variant" aria-hidden="true" />}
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
  const rawUtilization = data?.personalSummary?.utilizationPercent || 0;
  const overBudget = personalBudget > 0 && personalSpent > personalBudget;
  const budgetRemaining = Math.max(0, personalBudget - personalSpent);
  const insights = data?.insights ?? null;
  const pendingSettlements = data?.pendingSettlements ?? [];
  const upcomingSubscriptions = data?.upcomingSubscriptions ?? [];
  const monthText = data?.personalSummary?.month
    ? insightsMonthLabel(data.personalSummary.month)
    : insights
      ? insightsMonthLabel(insights.month)
      : 'This month';

  return (
    <>
      <StaggerGroup respectReducedMotion className="space-y-gutter-lg sm:space-y-gutter-xl">
        {/* Header */}
        <motion.div variants={prefersReducedMotion ? undefined : sectionVariants}>
          <PageHeading
            title="Dashboard"
            subtitle={user ? `Welcome back, ${formatDisplayText(user.name.split(' ')[0])}!` : 'Track your shared expenses'}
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
          <motion.div variants={prefersReducedMotion ? undefined : sectionVariants}>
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

        {/* Financial hero card */}
        <motion.div variants={prefersReducedMotion ? undefined : sectionVariants}>
          <PastelPanel tone="mint" className="p-gutter-lg shadow-card">
            <PastelDecoration tone="mint" />
            <div className="relative flex items-start justify-between gap-gutter-md">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/60 px-2.5 py-1 text-label-sm font-label text-on-mint dark:bg-black/25">
                    <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                    Net group balance
                  </span>
                  <span className="inline-flex items-center rounded-full bg-white/40 px-2.5 py-1 text-label-sm font-label text-on-mint dark:bg-black/20">
                    {monthText}
                  </span>
                </div>
                <AnimatedCurrency
                  value={netBalance}
                  showPlusSign
                  className="mt-gutter-sm block text-display-lg-mobile sm:text-display-lg font-display money tabular-nums break-words text-on-mint"
                />
                <p className="mt-1 text-body-sm font-medium text-on-mint/90">{netLabel(netBalance)}</p>
                <p className="mt-0.5 text-body-xs text-on-mint/85">
                  This is what groups owe you minus what you owe. It is not cash in a wallet.
                  Pending confirmations are listed separately below and are not included until confirmed.
                </p>
              </div>
              <FinIllustration
                kind="wallet"
                animated
                className="w-20 h-20 sm:w-24 sm:h-24 shrink-0"
              />
            </div>
            <div className="relative mt-gutter-md grid grid-cols-2 gap-gutter-sm md:max-w-[420px]">
              <motion.div
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className="rounded-xl bg-white/75 p-gutter-sm min-w-0 dark:bg-black/30 shadow-xs"
              >
                <div className="flex items-center gap-1.5 text-label-md font-label text-on-mint/85">
                  <ArrowDownLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">You are owed</span>
                </div>
                <AnimatedCurrency
                  value={totalOwed}
                  className="mt-1 block text-title-lg sm:text-headline-md font-display text-on-mint money tabular-nums break-words"
                />
                <p className="text-body-xs text-on-mint/75 mt-0.5">From all groups</p>
              </motion.div>
              <motion.div
                whileHover={prefersReducedMotion ? undefined : { y: -2 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className="rounded-xl bg-white/75 p-gutter-sm min-w-0 dark:bg-black/30 shadow-xs"
              >
                <div className="flex items-center gap-1.5 text-label-md font-label text-on-mint/85">
                  <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">You owe</span>
                </div>
                <AnimatedCurrency
                  value={totalOwe}
                  className="mt-1 block text-title-lg sm:text-headline-md font-display text-on-mint money tabular-nums break-words"
                />
                <p className="text-body-xs text-on-mint/75 mt-0.5">To all groups</p>
              </motion.div>
            </div>
          </PastelPanel>
        </motion.div>

        {/* Smart Financial Insights */}
        {insights && (
          <motion.div variants={prefersReducedMotion ? undefined : sectionVariants}>
            <MemberInsights
              insights={insights}
              totalOwed={totalOwed}
              totalOwe={totalOwe}
              upcomingSubscriptions={data?.upcomingSubscriptions || []}
              budget={personalBudget}
              utilizationPercent={rawUtilization}
            />
          </motion.div>
        )}

        {/* Personal spending and upcoming renewals */}
        <motion.div variants={prefersReducedMotion ? undefined : sectionVariants}>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
            <PastelPanel tone="peach" className="h-full flex flex-col shadow-card">
              <PastelDecoration tone="peach" />
              <div className="relative flex items-center justify-between gap-gutter-sm px-gutter-lg pt-gutter-md pb-gutter-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <IllustrationBadge kind="coins" tone="peach" size="sm" className="bg-white/85 dark:bg-black/30 shadow-xs" />
                  <div className="min-w-0">
                    <p className="text-title-md font-title text-on-peach truncate">Personal spending</p>
                    <p className="text-label-sm font-label text-on-peach/90 truncate">Spending · {monthText}</p>
                  </div>
                </div>
                <Link
                  to="/member/personal"
                  className="inline-flex min-h-9 items-center rounded-full bg-white/80 dark:bg-black/25 px-3 text-label-sm font-label text-on-peach hover:bg-white dark:hover:bg-black/40 transition-colors shrink-0"
                >
                  Open
                </Link>
              </div>
              <div className="relative flex-1 flex flex-col gap-gutter-sm px-gutter-lg pb-gutter-lg">
                <div className="flex items-end justify-between gap-gutter-sm">
                  <div className="min-w-0">
                    <p className="text-label-sm font-label text-on-peach/90">Personal expenses</p>
                    <AnimatedCurrency
                      value={personalSpent}
                      className="block text-headline-lg font-display text-on-peach money tabular-nums break-words"
                    />
                  </div>
                  <div className="w-24 sm:w-28 shrink-0 text-peach-strong">
                    <Sparkline values={(insights?.monthly ?? []).map((row) => row.amount)} height={34} />
                  </div>
                </div>
                <div className="rounded-xl bg-white/85 dark:bg-black/30 p-gutter-sm space-y-1.5 border border-black/[0.04] dark:border-white/[0.06]">
                  <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                    <span className="text-on-peach/90">Your share of group expenses</span>
                    <span className="font-semibold text-on-peach money tabular-nums shrink-0">
                      {formatCurrency(insights?.current.personalShare ?? 0)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                    <span className="text-on-peach/90">Paid by you</span>
                    <span className="font-semibold text-on-peach money tabular-nums shrink-0">
                      {formatCurrency(insights?.current.totalPaid ?? 0)}
                    </span>
                  </div>
                  {personalBudget > 0 && (
                    <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                      <span className="text-on-peach/90">Budget used</span>
                      <span className={`font-semibold tabular-nums shrink-0 ${overBudget ? 'text-text-danger' : 'text-on-peach'}`}>
                        {rawUtilization}%{overBudget ? ' · over' : ''}
                      </span>
                    </div>
                  )}
                </div>
                <p className="mt-auto text-body-xs text-on-peach/90">
                  Settlement transfers are not counted as expenses.
                </p>
              </div>
            </PastelPanel>

            <PastelPanel tone="mint" className="h-full flex flex-col shadow-card">
              <PastelDecoration tone="mint" />
              <div className="relative flex items-center justify-between gap-gutter-sm px-gutter-lg pt-gutter-md pb-gutter-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <IllustrationBadge kind="piggy" tone="mint" size="sm" className="bg-white/85 dark:bg-black/30 shadow-xs" />
                  <div className="min-w-0">
                    <p className="text-title-md font-title text-on-mint truncate">Monthly budget</p>
                    <p className="text-label-sm font-label text-on-mint/90 truncate">Budget tracker</p>
                  </div>
                </div>
                <Link
                  to="/member/personal"
                  className="inline-flex min-h-9 items-center rounded-full bg-white/80 dark:bg-black/25 px-3 text-label-sm font-label text-on-mint hover:bg-white dark:hover:bg-black/40 transition-colors shrink-0"
                >
                  Edit
                </Link>
              </div>
              <div className="relative flex-1 flex flex-col gap-gutter-sm px-gutter-lg pb-gutter-lg">
                {personalBudget > 0 ? (
                  <>
                    <div>
                      <p className="text-label-sm font-label text-on-mint/90">Budget target</p>
                      <AnimatedCurrency
                        value={personalBudget}
                        className="block text-headline-lg font-display text-on-mint money tabular-nums break-words"
                      />
                    </div>
                    <SegmentedProgress percent={utilization} label="Budget used" tone="mint" />
                    <div className="rounded-xl bg-white/85 dark:bg-black/30 p-gutter-sm space-y-1.5 border border-black/[0.04] dark:border-white/[0.06]">
                      <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                        <span className="text-on-mint/90">Budget remaining</span>
                        <span className={`font-semibold tabular-nums ${overBudget ? 'text-text-danger' : 'text-on-mint'}`}>
                          {formatCurrency(budgetRemaining)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                        <span className="text-on-mint/90">Used</span>
                        <span className={`font-semibold tabular-nums ${overBudget ? 'text-text-danger' : 'text-on-mint'}`}>
                          {rawUtilization}% used{overBudget ? ' · over budget' : ''}
                        </span>
                      </div>
                    </div>
                    {overBudget ? (
                      <p className="text-body-xs font-medium text-text-danger">
                        Over budget by {formatCurrency(personalSpent - personalBudget)}.
                      </p>
                    ) : rawUtilization >= 100 ? (
                      <p className="text-body-xs font-medium text-on-mint">You have reached your budget limit.</p>
                    ) : rawUtilization >= 80 ? (
                      <p className="text-body-xs font-medium text-on-mint">You are approaching your budget limit.</p>
                    ) : null}
                  </>
                ) : (
                  <div className="flex items-center gap-gutter-md rounded-xl bg-white/85 dark:bg-black/30 p-gutter-md border border-black/[0.04] dark:border-white/[0.06]">
                    <FinIllustration kind="piggy" animated className="w-16 h-16 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-body-sm font-medium text-on-mint">No monthly budget set yet.</p>
                    </div>
                    <Link
                      to="/member/personal"
                      className="inline-flex items-center justify-center min-h-11 rounded-md bg-primary px-gutter-md text-label-md font-label text-on-primary transition-colors hover:brightness-95 shrink-0"
                    >
                      Set budget
                    </Link>
                  </div>
                )}
                <p className="mt-auto text-body-xs text-on-mint/90">
                  SubTrack tracks your personal spending only. It does not hold money.
                </p>
              </div>
            </PastelPanel>

            <PastelPanel tone="lavender" className="h-full flex flex-col shadow-card md:col-span-2 lg:col-span-1">
              <PastelDecoration tone="lavender" />
              <div className="relative flex items-center justify-between gap-gutter-sm px-gutter-lg pt-gutter-md pb-gutter-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <IllustrationBadge kind="calendar" tone="lavender" size="sm" className="bg-white/85 dark:bg-black/30 shadow-xs" />
                  <div className="min-w-0">
                    <p className="text-title-md font-title text-on-lavender truncate">Upcoming renewals</p>
                    <p className="text-label-sm font-label text-on-lavender/90 truncate">Next 30 days</p>
                  </div>
                </div>
                <Link
                  to="/member/subscriptions"
                  className="inline-flex min-h-9 items-center rounded-full bg-white/80 dark:bg-black/25 px-3 text-label-sm font-label text-on-lavender hover:bg-white dark:hover:bg-black/40 transition-colors shrink-0"
                >
                  Manage
                </Link>
              </div>
              <div className="relative flex-1 px-gutter-lg pb-gutter-lg">
                {upcomingSubscriptions.length > 0 ? (
                  <div className="space-y-gutter-sm">
                    {upcomingSubscriptions.slice(0, 3).map((subscription) => {
                      const days = daysUntil(subscription.nextRenewalDate);
                      const dueLabel = renewalDueLabel(days);
                      const urgent = days !== null && days <= 3;
                      return (
                        <div
                          key={subscription.id}
                          className="flex items-center justify-between gap-gutter-sm rounded-xl bg-white/85 dark:bg-black/30 p-gutter-sm border border-black/[0.04] dark:border-white/[0.06]"
                        >
                          <div className="flex items-center gap-gutter-sm min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-lavender text-on-lavender flex items-center justify-center shrink-0">
                              <CalendarClock className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-body-md font-medium text-on-lavender truncate">
                                {subscription.name}
                              </p>
                              <p className="text-body-xs text-on-lavender/90 truncate">
                                {subscription.group?.name || 'Group'} · {formatMonthDay(subscription.nextRenewalDate)}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-label-sm font-label ${
                                    urgent
                                      ? 'bg-warning-container text-on-warning-container'
                                      : 'bg-lavender/70 text-on-lavender dark:bg-black/30'
                                  }`}
                                >
                                  {dueLabel}
                                </span>
                                {subscription.isActive !== false && (
                                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-label-sm font-label bg-lime-soft text-on-accent-tint">
                                    Active
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <span className="text-body-md font-semibold text-on-lavender money tabular-nums shrink-0">
                            {formatCurrency(Number(subscription.amount || 0))}
                          </span>
                        </div>
                      );
                    })}
                    {upcomingSubscriptions.length > 3 && (
                      <p className="text-body-xs text-on-lavender/90">
                        + {upcomingSubscriptions.length - 3} more{' '}
                        {pluralize(upcomingSubscriptions.length - 3, 'renewal')} in the next 30 days.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center text-center gap-2 rounded-xl bg-white/85 dark:bg-black/30 p-gutter-md border border-black/[0.04] dark:border-white/[0.06]">
                    <FinIllustration kind="calendar" animated className="w-16 h-16" />
                    <div className="min-w-0">
                      <p className="text-body-md font-medium text-on-lavender">No upcoming renewals</p>
                      <p className="text-body-sm text-on-lavender/90">Nothing is due in the next 30 days.</p>
                    </div>
                    <Link
                      to="/member/subscriptions"
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-9 rounded-md border border-black/10 bg-white/70 px-gutter-md text-label-md font-label text-on-lavender transition-colors hover:bg-white dark:border-white/10 dark:bg-black/30 dark:hover:bg-black/40"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Manage subscriptions
                    </Link>
                  </div>
                )}
              </div>
            </PastelPanel>
          </div>
        </motion.div>

        {/* Pending Settlements */}
        {(data?.groups?.length ?? 0) > 0 && (
          <motion.div variants={prefersReducedMotion ? undefined : sectionVariants}>
            <Card>
              <CardHeader className="py-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <span className="text-title-md font-title text-on-surface">Pending settlements</span>
                    {pendingSettlements.length > 0 && (
                      <span className="inline-flex min-w-6 h-6 items-center justify-center rounded-full bg-surface-container px-2 text-label-sm font-label text-on-surface-variant tabular-nums">
                        {pendingSettlements.length}
                      </span>
                    )}
                  </div>
                  <Link to="/member/settlements" className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline shrink-0">
                    View all
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="space-y-gutter-sm">
                {pendingSettlements.length === 0 ? (
                  <div className="flex items-center gap-gutter-md rounded-lg border border-dashed border-outline-variant bg-surface-container-low p-gutter-md">
                    <span className="w-10 h-10 rounded-full bg-success-container flex items-center justify-center shrink-0">
                      <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-body-md font-medium text-on-surface">No pending settlements</p>
                      <p className="text-body-sm text-on-surface-variant">You have no open balances to settle.</p>
                    </div>
                  </div>
                ) : (
                  pendingSettlements.slice(0, 3).map((settlement) => {
                    const myMemberId = data?.groups.find(
                      (entry) => entry.group?.id === settlement.groupId,
                    )?.currentMemberId;
                    const isIOwe = Boolean(myMemberId && settlement.fromMemberId === myMemberId);
                    const isOwedToMe = Boolean(myMemberId && settlement.toMemberId === myMemberId);
                    const fromName = settlement.fromMemberName || 'Someone';
                    const toName = settlement.toMemberName || 'someone';
                    const obligationCount =
                      settlement.breakdown?.length ?? settlement.settlementIds?.length ?? 0;
                    const status = settlementStatus(settlement);
                    const awaitingConfirmation = status.label === 'Awaiting confirmation';
                    const headline = isIOwe
                      ? `You owe ${toName}`
                      : isOwedToMe
                        ? `${fromName} owes you`
                        : `${fromName} owes ${toName}`;
                    const target = `/member/settlements?group=${encodeURIComponent(settlement.groupId)}${
                      isIOwe ? `&settle=${encodeURIComponent(settlement.id)}` : ''
                    }`;
                    return (
                      <div
                        key={settlement.id}
                        className="p-gutter-sm bg-surface-container-lowest rounded-lg border border-outline-variant transition-colors hover:border-accent/50"
                      >
                        <div className="flex items-start justify-between gap-gutter-sm">
                          <div className="flex items-start gap-gutter-sm min-w-0">
                            <span className="w-9 h-9 rounded-full bg-warning-container flex items-center justify-center shrink-0">
                              <CalendarClock className="h-4 w-4 text-warning" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-body-md font-medium text-on-surface break-words">
                                {settlement.fromMemberName && settlement.toMemberName
                                  ? headline
                                  : 'Settlement pending'}
                              </p>
                              <p className="mt-0.5 text-title-lg font-display text-on-surface money tabular-nums">
                                {formatCurrency(settlement.amount)}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-body-xs text-on-surface-variant">
                                {settlement.groupName && (
                                  <span className="min-w-0 break-words">{settlement.groupName}</span>
                                )}
                                {settlement.groupName && obligationCount > 0 && (
                                  <span aria-hidden="true">•</span>
                                )}
                                {obligationCount > 0 && (
                                  <span>
                                    {obligationCount} {pluralize(obligationCount, 'obligation')}
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-label-sm font-label ${settlementStatusPill[status.tone]}`}
                                >
                                  {status.label}
                                </span>
                              </div>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant={isIOwe && !awaitingConfirmation ? 'primary' : 'secondary'}
                            className="shrink-0"
                            rightIcon={<ChevronRight className="h-4 w-4" aria-hidden="true" />}
                            disabled={isIOwe && awaitingConfirmation}
                            onClick={() => {
                              if (!awaitingConfirmation) navigate(target);
                            }}
                          >
                            {isIOwe ? (awaitingConfirmation ? 'Awaiting' : 'Settle') : 'View'}
                          </Button>
                        </div>
                        <NettedBreakdown
                          breakdown={settlement.breakdown}
                          grossForwardAmount={settlement.grossForwardAmount}
                          grossOffsetAmount={settlement.grossOffsetAmount}
                          netAmount={settlement.amount}
                          fromMemberName={settlement.fromMemberName}
                          toMemberName={settlement.toMemberName}
                        />
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Your Groups */}
        <motion.div
          variants={prefersReducedMotion ? undefined : sectionVariants}
          className="space-y-gutter-md"
        >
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
              {data.groups.map(({ group, memberCount, totalExpenses, myBalance, recentExpenses, membersPreview }) => {
                const fallbackNames = collectMemberNames(recentExpenses);
                const previewMembers =
                  Array.isArray(membersPreview) && membersPreview.length > 0
                    ? membersPreview.map((member) => ({ name: member.name, avatarUrl: member.avatarUrl ?? null }))
                    : fallbackNames.map((name) => ({ name, avatarUrl: null }));
                const shownMembers = previewMembers.slice(0, 3);
                const extraMembers = Math.max(0, memberCount - shownMembers.length);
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
                              {shownMembers.length > 0 ? (
                                <div className="flex items-center -space-x-1 shrink-0">
                                  {shownMembers.map((member, index) => (
                                    <span key={`${member.name}-${index}`} className="relative" style={{ zIndex: shownMembers.length - index }}>
                                      <Avatar
                                        name={member.name}
                                        src={member.avatarUrl}
                                        size="sm"
                                        className="ring-2 ring-surface-container-lowest"
                                      />
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="w-8 h-8 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                                  <UsersRound className="h-4 w-4 text-on-accent-tint" aria-hidden="true" />
                                </span>
                              )}
                              <span className="text-body-sm text-on-surface-variant truncate">
                                {memberCount} {pluralize(memberCount, 'member')}
                                {extraMembers > 0 && shownMembers.length > 0 ? ` · +${extraMembers} more` : ''}
                              </span>
                            </div>

                            <div className="rounded-lg bg-surface-container-low p-gutter-sm">
                              <div className="flex items-center justify-between gap-gutter-sm">
                                <span className="text-body-sm text-on-surface-variant">Your net balance</span>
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
                                <span className="text-body-xs text-on-surface-variant">Group spending</span>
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
                                        {formatDisplayText(expense.title)}
                                      </span>
                                      <span className="font-medium text-on-surface money tabular-nums shrink-0">
                                        {formatCurrency(expense.amount)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="mt-auto pt-gutter-md flex items-center justify-end">
                              <span className="inline-flex items-center gap-1 rounded-md border border-outline-variant px-2.5 py-1 text-label-sm font-label text-on-surface-variant transition-colors group-hover:border-primary/40 group-hover:text-primary">
                                Open group
                                <ChevronRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                              </span>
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
          <motion.div variants={prefersReducedMotion ? undefined : sectionVariants}>
            <Card>
              <CardHeader className="py-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="text-title-md font-title text-on-surface">Recent Expenses</span>
                  <Link to="/member/activity" className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline shrink-0">
                    View all
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="p-gutter-sm sm:p-gutter-md space-y-0.5">
                {data.recentExpenses.slice(0, 5).map((expense) => (
                  <TransactionRow
                    key={expense.id}
                    to={`/member/expenses/${expense.id}`}
                    title={expense.title}
                    meta={
                      <>
                        {expense.paidByName
                          ? `Paid by ${formatDisplayText(expense.paidByName)}`
                          : 'Payer unknown'}{' '}
                        • {formatDisplayText(expense.groupName || 'Unknown group')} •{' '}
                        <span className="whitespace-nowrap tabular-nums">
                          {formatRelativeDate(expense.date)}
                        </span>
                      </>
                    }
                    category={expense.category}
                    amount={Number(expense.amount || 0)}
                    tone="expense"
                  />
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
