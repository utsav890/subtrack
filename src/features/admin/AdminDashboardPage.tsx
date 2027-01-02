import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle,
  ChevronRight,
  Clock,
  CreditCard,
  Database,
  FolderOpen,
  MessageSquare,
  Server,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAppState } from '../../context/AppStateContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import { APP_BUILD_DATE, APP_VERSION } from '../../lib/appVersion';
import { Button } from '../../components/ui/Button';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { ErrorBoundary } from '../../components/ui/ErrorBoundary';
import { formatCurrency, formatRelativeDate } from '../../utils/format';
import { AdminAnalytics, type DailyAnalyticsPoint, type MonthlyAnalyticsPoint } from './AdminAnalytics';

interface AdminStats {
  totalUsers: number;
  activeUsers: number;
  totalGroups: number;
  activeGroups: number;
  totalExpenses: number;
  totalAmount: number;
  totalOutstanding: number;
  settlementVolume: number;
  pendingSettlements: number;
  completedSettlements: number;
  activeSubscriptions: number;
  pendingBillingCycles: number;
  pendingFeedback: number;
  suspendedUsers: number;
}

interface ActivityItem {
  key: string;
  type: 'expense' | 'settlement';
  title: string;
  payerName?: string;
  payeeName?: string;
  amount: number;
  date: string;
  groupName: string;
  status?: string;
}

interface HealthState {
  status: 'checking' | 'operational' | 'degraded' | 'unavailable';
  database: 'connected' | 'unavailable' | 'unknown';
  checkedAt: string | null;
}

type Tone = 'accent' | 'neutral' | 'warning' | 'success' | 'danger';
type MetricTone = 'mint' | 'peach' | 'sky' | 'lavender';

const METRIC_TONES: MetricTone[] = ['peach', 'mint', 'sky', 'lavender'];
const METRIC_TONE_TEXT: Record<MetricTone, { label: string; value: string; note: string; icon: string }> = {
  mint: { label: 'text-on-mint/90', value: 'text-on-mint', note: 'text-on-mint/80', icon: 'bg-white/65 dark:bg-black/25 text-on-mint' },
  peach: { label: 'text-on-peach/90', value: 'text-on-peach', note: 'text-on-peach/80', icon: 'bg-white/65 dark:bg-black/25 text-on-peach' },
  sky: { label: 'text-on-sky/90', value: 'text-on-sky', note: 'text-on-sky/80', icon: 'bg-white/65 dark:bg-black/25 text-on-sky' },
  lavender: { label: 'text-on-lavender/90', value: 'text-on-lavender', note: 'text-on-lavender/80', icon: 'bg-white/65 dark:bg-black/25 text-on-lavender' },
};

const statusPill: Record<Tone, string> = {
  accent: 'bg-accent-tint text-on-accent-tint',
  neutral: 'bg-surface-container-high text-on-surface-variant',
  warning: 'bg-warning-container text-on-warning-container',
  success: 'bg-success-container text-on-success-container',
  danger: 'bg-danger-container text-on-danger-container',
};

const ease = [0.22, 1, 0.36, 1] as const;

const pageVariants: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06, delayChildren: 0.02 } },
};

const sectionVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease } },
};

const gridVariants: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.035, delayChildren: 0.05 } },
};

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.38, ease } },
};

const listVariants: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.045, delayChildren: 0.02 } },
};

const listItemVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.28, ease } },
};

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatCheckedTime(iso: string | null): string {
  if (!iso) return 'Not checked yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not checked yet';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

const MetricValue: React.FC<{ value: number; currency?: boolean; className?: string }> = ({
  value,
  currency = false,
  className = '',
}) => {
  const prefersReduced = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState(() => (prefersReduced ? safeValue : 0));

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(safeValue);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const duration = 650;
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(safeValue * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        setDisplay(safeValue);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [safeValue, prefersReduced]);

  const text = currency
    ? formatCurrency(Math.round(display * 100) / 100)
    : Math.round(display).toLocaleString('en-IN');
  return <span className={className}>{text}</span>;
};

const Bone: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`skeleton-bone block rounded-md ${className}`} aria-hidden="true" />
);

export const AdminDashboardPage: React.FC = () => {
  const { user, isSuperAdmin } = useAuth();
  const { role, setRole } = useAppState();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const reducedMotion = Boolean(prefersReducedMotion);

  const [stats, setStats] = useState<AdminStats>({
    totalUsers: 0,
    activeUsers: 0,
    totalGroups: 0,
    activeGroups: 0,
    totalExpenses: 0,
    totalAmount: 0,
    totalOutstanding: 0,
    settlementVolume: 0,
    pendingSettlements: 0,
    completedSettlements: 0,
    activeSubscriptions: 0,
    pendingBillingCycles: 0,
    pendingFeedback: 0,
    suspendedUsers: 0,
  });
  const [analytics, setAnalytics] = useState<MonthlyAnalyticsPoint[]>([]);
  const [analyticsDaily, setAnalyticsDaily] = useState<DailyAnalyticsPoint[]>([]);
  const [recentActivity, setRecentActivity] = useState<ActivityItem[]>([]);
  const [health, setHealth] = useState<HealthState>({
    status: 'checking',
    database: 'unknown',
    checkedAt: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setHealth({ status: 'checking', database: 'unknown', checkedAt: null });

    const [dashboardResult, healthResult] = await Promise.allSettled([
      apiClient.adminDashboard({ months: 12 }),
      apiClient.adminHealthCheck(),
    ]);

    if (healthResult.status === 'fulfilled') {
      const payload: any = healthResult.value || {};
      const database = payload.database === 'connected' ? 'connected' : 'unavailable';
      const isHealthy = payload.status === 'ok' && database === 'connected';
      setHealth({
        status: isHealthy ? 'operational' : 'degraded',
        database,
        checkedAt: payload.timestamp || new Date().toISOString(),
      });
    } else {
      setHealth({
        status: 'unavailable',
        database: 'unknown',
        checkedAt: new Date().toISOString(),
      });
    }

    if (dashboardResult.status === 'rejected') {
      const reason = dashboardResult.reason;
      setError(reason instanceof Error ? reason.message : 'Failed to load dashboard');
      setLoading(false);
      return;
    }

    try {
      const dashboard: any = dashboardResult.value || {};
      const apiStats: any = dashboard.stats || {};

      const expensesArray: any[] = Array.isArray(dashboard.recentExpenses)
        ? dashboard.recentExpenses
        : [];
      const settlementsArray: any[] = Array.isArray(dashboard.recentSettlements)
        ? dashboard.recentSettlements
        : Array.isArray(dashboard.nettedSettlements)
          ? dashboard.nettedSettlements
          : [];

      setStats({
        totalUsers: toNumber(apiStats.totalUsers),
        activeUsers: toNumber(apiStats.activeUsers),
        totalGroups: toNumber(apiStats.totalGroups),
        activeGroups: toNumber(apiStats.activeGroups),
        totalExpenses: toNumber(apiStats.totalExpenses),
        totalAmount: toNumber(apiStats.totalAmount),
        totalOutstanding: toNumber(apiStats.totalOutstanding),
        settlementVolume: toNumber(apiStats.settlementVolume),
        pendingSettlements: toNumber(apiStats.pendingSettlements),
        completedSettlements: toNumber(apiStats.completedSettlements),
        activeSubscriptions: toNumber(apiStats.activeSubscriptions),
        pendingBillingCycles: toNumber(apiStats.pendingBillingCycles),
        pendingFeedback: toNumber(apiStats.pendingFeedback),
        suspendedUsers: toNumber(apiStats.suspendedUsers),
      });

      setAnalytics(Array.isArray(dashboard.analytics) ? dashboard.analytics : []);
      setAnalyticsDaily(Array.isArray(dashboard.analyticsDaily) ? dashboard.analyticsDaily : []);

      const expenseActivity: ActivityItem[] = expensesArray.map((expense: any, index) => ({
        key: `expense-${expense.id ?? index}`,
        type: 'expense',
        title: expense.title || 'Expense',
        payerName: expense.paidBy?.name ?? expense.paidByName ?? undefined,
        amount: toNumber(expense.amount),
        date: expense.date ?? expense.createdAt ?? '',
        groupName: expense.group?.name ?? expense.groupName ?? 'Unknown group',
      }));

      const settlementActivity: ActivityItem[] = settlementsArray.map((settlement: any, index) => ({
        key: `settlement-${settlement.id ?? index}`,
        type: 'settlement',
        title: settlement.expenseTitle || settlement.expense?.title || 'Settlement',
        payerName: settlement.fromMemberName ?? settlement.fromMember?.name ?? undefined,
        payeeName: settlement.toMemberName ?? settlement.toMember?.name ?? undefined,
        amount: toNumber(settlement.amount),
        date: settlement.date ?? settlement.createdAt ?? '',
        groupName: settlement.groupName ?? settlement.group?.name ?? 'Unknown group',
        status: String(settlement.status ?? 'pending').toLowerCase(),
      }));

      const activity = [...expenseActivity, ...settlementActivity]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 6);

      setRecentActivity(activity);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleViewAsMember = () => {
    setRole('member');
    navigate('/member/home');
    showToast({ variant: 'info', title: 'Viewing as member' });
  };

  const handleReturnToAdmin = () => {
    setRole('admin');
    navigate('/admin/dashboard');
  };

  const isViewingAsMember = role === 'member' && isSuperAdmin;

  const metrics = useMemo<
    Array<{
      key: string;
      label: string;
      value: number;
      currency?: boolean;
      note?: string;
      icon: LucideIcon;
      to?: string;
    }>
  >(
    () => [
      {
        key: 'expense-volume',
        label: 'Expense Volume',
        value: stats.totalAmount,
        currency: true,
        icon: TrendingUp,
        to: '/admin/expenses',
      },
      {
        key: 'total-users',
        label: 'Total Users',
        value: stats.totalUsers,
        icon: Users,
        to: '/admin/users',
      },
      {
        key: 'active-groups',
        label: 'Active Groups',
        value: stats.activeGroups,
        icon: FolderOpen,
        to: '/admin/groups',
      },
      {
        key: 'total-expenses',
        label: 'Total Expenses',
        value: stats.totalExpenses,
        icon: CreditCard,
        to: '/admin/expenses',
      },
      {
        key: 'outstanding',
        label: 'Outstanding Balances',
        value: stats.totalOutstanding,
        currency: true,
        note: 'Net payables after group offsets',
        icon: AlertCircle,
        to: '/admin/settlements',
      },
      {
        key: 'settlement-volume',
        label: 'Settlement Volume',
        value: stats.settlementVolume,
        currency: true,
        note: 'Confirmed payments only',
        icon: Wallet,
        to: '/admin/settlements',
      },
      {
        key: 'pending-settlements',
        label: 'Netted Open Balances',
        value: stats.pendingSettlements,
        note: 'One per member pair and group',
        icon: Clock,
        to: '/admin/settlements',
      },
      {
        key: 'completed-settlements',
        label: 'Completed Settlements',
        value: stats.completedSettlements,
        icon: CheckCircle,
        to: '/admin/settlements',
      },
      {
        key: 'active-subscriptions',
        label: 'Active Subscriptions',
        value: stats.activeSubscriptions,
        icon: CreditCard,
        to: '/admin/subscriptions',
      },
    ],
    [stats],
  );

  const attentionItems = useMemo(
    () =>
      [
        {
          key: 'suspended-accounts',
          count: stats.suspendedUsers,
          to: '/admin/users',
          title: 'Suspended accounts',
          description: 'Accounts with no active group membership',
          icon: AlertCircle,
          tone: 'danger' as Tone,
          priority: 0,
        },
        {
          key: 'pending-settlements',
          count: stats.pendingSettlements,
          to: '/admin/settlements',
          title: 'Pending settlements',
          description: 'Open settlement pairs to review',
          icon: Clock,
          tone: 'warning' as Tone,
          priority: 1,
        },
        {
          key: 'pending-feedback',
          count: stats.pendingFeedback,
          to: '/admin/feedback',
          title: 'Pending feedback',
          description: 'Open or in-progress reports',
          icon: MessageSquare,
          tone: 'accent' as Tone,
          priority: 2,
        },
        {
          key: 'pending-billing-cycles',
          count: stats.pendingBillingCycles,
          to: '/admin/subscriptions',
          title: 'Pending billing cycles',
          description: 'Subscription cycles waiting for renewal',
          icon: CreditCard,
          tone: 'accent' as Tone,
          priority: 3,
        },
      ]
        .filter((item) => item.count > 0)
        .sort((a, b) => a.priority - b.priority),
    [stats],
  );

  const healthBadge = {
    checking: {
      label: 'Checking…',
      className: 'bg-surface-container-high text-on-surface-variant',
      dot: 'bg-on-surface-variant',
    },
    operational: {
      label: 'Operational',
      className: 'bg-success-container text-on-success-container',
      dot: 'bg-success',
    },
    degraded: {
      label: 'Degraded',
      className: 'bg-warning-container text-on-warning-container',
      dot: 'bg-warning',
    },
    unavailable: {
      label: 'Unavailable',
      className: 'bg-danger-container text-on-danger-container',
      dot: 'bg-danger',
    },
  }[health.status];

  const databaseLabel =
    health.database === 'connected'
      ? 'Connected'
      : health.database === 'unavailable'
        ? 'Unavailable'
        : 'Unknown';

  if (error) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <StateBanner
          variant="error"
          title="Unable to load dashboard"
          description={error}
          actionLabel="Retry"
          onAction={() => {
            setError(null);
            fetchData();
          }}
        />
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <motion.div
        variants={pageVariants}
        initial={reducedMotion ? false : 'hidden'}
        animate="visible"
        className="space-y-gutter-lg min-w-0"
      >
        <motion.header variants={sectionVariants} className="min-w-0">
          <PastelPanel tone="mint" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg">
            <div className="pointer-events-none opacity-70" aria-hidden="true">
              <PastelDecoration tone="mint" />
            </div>
            <div className="relative flex flex-col gap-gutter-sm sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-label-sm font-label uppercase tracking-[0.2em] text-on-mint/75">
                    Admin Dashboard
                  </p>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-label ${healthBadge.className}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${healthBadge.dot} ${
                        health.status === 'operational' && !reducedMotion ? 'animate-pulse' : ''
                      }`}
                    />
                    Platform {healthBadge.label.toLowerCase()}
                  </span>
                </div>
                <h1 className="font-display text-headline-lg text-on-mint leading-tight mt-1">
                  Platform overview
                </h1>
                <p className="text-body-sm font-body text-on-mint/80 mt-1">
                  Welcome, {user?.name || 'Admin'}. All activity at a glance.
                </p>
              </div>
              {isSuperAdmin && (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Wallet className="h-4 w-4" />}
                  onClick={handleViewAsMember}
                  className="self-start sm:self-auto shrink-0"
                >
                  View as Member
                </Button>
              )}
            </div>
          </PastelPanel>
        </motion.header>

        {!isSuperAdmin && (
          <motion.div variants={sectionVariants}>
            <StateBanner
              variant="warning"
              title="Limited access"
              description="You are viewing the admin dashboard with limited permissions."
            />
          </motion.div>
        )}

        {/* KPI grid: two columns on mobile, three on larger screens */}
        <motion.section
          variants={sectionVariants}
          aria-label="Key metrics"
          aria-busy={loading}
          className="min-w-0"
        >
          <div className="mb-3">
            <h2 className="text-title-md font-title text-on-surface">Lifetime Totals</h2>
          </div>
          <motion.div
            variants={gridVariants}
            initial={reducedMotion ? false : 'hidden'}
            animate="visible"
            className="grid grid-cols-2 sm:grid-cols-3 gap-3 auto-rows-fr"
          >
            {metrics.map((metric, index) => {
              const Icon = metric.icon;
              const tone = METRIC_TONES[index % METRIC_TONES.length];
              const colors = METRIC_TONE_TEXT[tone];
              const isLastOddMobile =
                metrics.length % 2 === 1 && index === metrics.length - 1;
              return (
                <motion.div
                  key={metric.key}
                  variants={cardVariants}
                  className={`h-full min-w-0 ${isLastOddMobile ? 'col-span-2 sm:col-span-1' : ''}`}
                >
                  <Link to={metric.to ?? '#'} className="block h-full group">
                    <motion.div
                      whileHover={reducedMotion ? undefined : { y: -3 }}
                      whileTap={reducedMotion ? undefined : { scale: 0.985 }}
                      transition={{ duration: 0.18, ease }}
                      className="h-full min-w-0"
                    >
                      <PastelPanel
                        tone={tone}
                        className="relative overflow-hidden h-full p-gutter-md flex flex-col justify-between gap-3 transition-shadow duration-200 group-hover:shadow-card"
                      >
                        <div className="pointer-events-none opacity-50" aria-hidden="true">
                          <PastelDecoration tone={tone} />
                        </div>
                        <div className="relative flex items-start justify-between gap-2">
                          <p className={`text-label-sm font-label leading-snug min-w-0 pr-1 ${colors.label}`}>
                            {metric.label}
                          </p>
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${colors.icon}`}
                            aria-hidden="true"
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                        </div>
                        <div className="relative min-w-0">
                          {loading ? (
                            <Bone className="h-7 w-24 max-w-full" />
                          ) : (
                            <>
                              <p
                                className={`font-display text-xl sm:text-2xl money tabular-nums leading-tight truncate ${colors.value}`}
                                title={metric.currency ? formatCurrency(metric.value) : String(metric.value)}
                              >
                                <MetricValue value={metric.value} currency={metric.currency} />
                              </p>
                              {metric.note && (
                                <p className={`text-body-xs mt-0.5 leading-snug ${colors.note}`}>
                                  {metric.note}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </PastelPanel>
                    </motion.div>
                  </Link>
                </motion.div>
              );
            })}
          </motion.div>
        </motion.section>

        {/* Admin Attention Centre */}
        <motion.div variants={sectionVariants}>
          <Card>
            <CardHeader className="flex items-center justify-between gap-gutter-sm">
              <h2 className="text-title-md font-title text-on-surface">Admin Attention Centre</h2>
              {attentionItems.length > 0 && (
                <span className="inline-flex items-center gap-1.5 justify-center min-w-6 h-6 px-2.5 rounded-full bg-warning-container text-on-warning-container text-label-sm font-label tabular-nums">
                  {!reducedMotion && (
                    <span className="h-1.5 w-1.5 rounded-full bg-warning animate-pulse" aria-hidden="true" />
                  )}
                  {attentionItems.length}
                </span>
              )}
            </CardHeader>
            <CardContent className="p-gutter-sm sm:p-gutter-md" aria-busy={loading}>
              {loading ? (
                <ul className="space-y-1" aria-label="Loading attention items">
                  {[0, 1, 2].map((row) => (
                    <li key={row} className="flex items-center gap-3 px-3 py-2.5 min-h-11">
                      <Bone className="w-8 h-8 rounded-lg" />
                      <span className="flex-1 min-w-0 space-y-1.5">
                        <Bone className="h-3.5 w-32 max-w-full" />
                        <Bone className="h-3 w-48 max-w-full" />
                      </span>
                      <Bone className="h-6 w-8 rounded-full" />
                    </li>
                  ))}
                </ul>
              ) : attentionItems.length === 0 ? (
                <div className="flex items-center gap-2.5 px-3 py-2 text-body-sm text-on-surface-variant">
                  <CheckCircle className="h-4 w-4 text-success shrink-0" aria-hidden="true" />
                  <span>No items need attention right now.</span>
                </div>
              ) : (
                <motion.ul
                  variants={listVariants}
                  initial={reducedMotion ? false : 'hidden'}
                  animate="visible"
                  className="divide-y divide-outline-variant/60"
                >
                  {attentionItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <motion.li key={item.key} variants={listItemVariants}>
                        <Link
                          to={item.to}
                          className="group flex items-center gap-3 px-3 py-2.5 min-h-11 rounded-lg transition-colors hover:bg-surface-container-low"
                        >
                          <span className="w-8 h-8 rounded-lg bg-surface-container-high text-on-surface-variant flex items-center justify-center shrink-0 transition-colors group-hover:text-on-surface">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-body-sm font-medium text-on-surface truncate">
                              {item.title}
                            </span>
                            <span className="block text-body-xs text-on-surface-variant truncate">
                              {item.description}
                            </span>
                          </span>
                          <span
                            className={`inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full text-label-sm font-label tabular-nums shrink-0 ${statusPill[item.tone]}`}
                          >
                            {item.count.toLocaleString('en-IN')}
                          </span>
                          <ChevronRight
                            className="h-4 w-4 text-on-surface-variant shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </motion.li>
                    );
                  })}
                </motion.ul>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* Platform Analytics */}
        <motion.div variants={sectionVariants}>
          <AdminAnalytics points={analytics} dailyPoints={analyticsDaily} loading={loading} />
        </motion.div>

        {/* Recent Activity + System Status */}
        <motion.div
          variants={sectionVariants}
          className="grid grid-cols-1 gap-gutter-md lg:grid-cols-5 min-w-0"
        >
          <div className="lg:col-span-3 min-w-0">
            <Card className="h-full">
              <CardHeader className="flex items-center justify-between gap-gutter-sm">
                <h2 className="text-title-md font-title text-on-surface">Recent Activity</h2>
                <Link
                  to="/admin/expenses"
                  aria-label="View all transactions"
                  className="inline-flex items-center gap-1 min-h-11 sm:min-h-8 px-2 rounded-lg text-label-sm font-label text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors"
                >
                  View All
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </CardHeader>
              <CardContent className="p-gutter-sm sm:p-gutter-md" aria-busy={loading}>
                {loading ? (
                  <div className="space-y-1" aria-label="Loading recent activity">
                    {[0, 1, 2, 3].map((row) => (
                      <div key={row} className="flex items-center gap-3 px-2.5 py-2.5">
                        <Bone className="w-9 h-9 rounded-lg" />
                        <span className="flex-1 min-w-0 space-y-1.5">
                          <Bone className="h-3.5 w-36 max-w-full" />
                          <Bone className="h-3 w-48 max-w-full" />
                        </span>
                      </div>
                    ))}
                  </div>
                ) : recentActivity.length > 0 ? (
                  <motion.ul
                    variants={listVariants}
                    initial={reducedMotion ? false : 'hidden'}
                    animate="visible"
                    className="space-y-0.5"
                  >
                    {recentActivity.map((item) => {
                      const isSettlement = item.type === 'settlement';
                      const status = item.status ?? '';
                      const completed = isSettlement && status === 'completed';
                      const partial = isSettlement && status === 'partial';
                      const mainTitle =
                        isSettlement && item.payerName && item.payeeName
                          ? `${item.payerName} → ${item.payeeName}`
                          : item.title;
                      const statusLabel = !isSettlement
                        ? 'Expense'
                        : completed
                          ? 'Completed'
                          : partial
                            ? 'Partial'
                            : 'Pending';
                      const statusTone: Tone = !isSettlement
                        ? 'neutral'
                        : completed
                          ? 'success'
                          : 'warning';
                      const subParts = [
                        isSettlement
                          ? item.title
                          : item.payerName
                            ? `Paid by ${item.payerName}`
                            : null,
                        item.groupName,
                        item.date ? formatRelativeDate(item.date).replace(' ', '\u00A0') : null,
                      ].filter(Boolean);
                      return (
                        <motion.li key={item.key} variants={listItemVariants}>
                          <Link
                            to={isSettlement ? '/admin/settlements' : '/admin/expenses'}
                            className="group flex items-center justify-between gap-3 rounded-lg px-2.5 py-2.5 min-h-11 transition-colors hover:bg-surface-container-low"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                  !isSettlement
                                    ? 'bg-sky text-on-sky'
                                    : completed
                                      ? 'bg-mint text-on-mint'
                                      : 'bg-peach text-on-peach'
                                }`}
                              >
                                {!isSettlement ? (
                                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                                ) : completed ? (
                                  <CheckCircle className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Clock className="h-4 w-4" aria-hidden="true" />
                                )}
                              </span>
                              <span className="min-w-0">
                                <span className="block text-body-sm font-medium text-on-surface leading-snug break-words">
                                  {mainTitle}
                                </span>
                                <span className="block text-body-xs text-on-surface-variant leading-snug break-words">
                                  {subParts.join(' • ')}
                                </span>
                              </span>
                            </span>
                            <span className="text-right shrink-0">
                              <span className="block text-body-sm font-title money tabular-nums text-on-surface">
                                {formatCurrency(item.amount)}
                              </span>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-label-sm font-label ${statusPill[statusTone]}`}
                              >
                                {statusLabel}
                              </span>
                            </span>
                          </Link>
                        </motion.li>
                      );
                    })}
                  </motion.ul>
                ) : (
                  <EmptyState
                    icon={<CreditCard className="h-5 w-5 text-on-surface-variant" />}
                    title="No recent activity"
                    description="Activity will appear here as users create expenses and settlements."
                  />
                )}
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-2 space-y-gutter-md min-w-0">
            {/* System Status */}
            <Card variant="outlined">
              <CardHeader>
                <h2 className="text-title-md font-title text-on-surface">System Status</h2>
              </CardHeader>
              <CardContent className="p-gutter-sm sm:p-gutter-md">
                <details open className="group">
                  <summary className="cursor-pointer list-none text-label-sm font-label text-on-surface-variant select-none px-2.5 mb-1">
                    System details
                  </summary>
                  <div className="divide-y divide-outline-variant/60">
                    <div className="flex items-center justify-between gap-3 px-2.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-label-sm font-label text-on-surface-variant">Platform</p>
                        <p className="text-body-sm font-medium text-on-surface truncate">
                          SubTrack v{APP_VERSION}
                        </p>
                        {APP_BUILD_DATE && (
                          <p className="text-body-xs text-on-surface-variant">Build {APP_BUILD_DATE}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 px-2.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-label-sm font-label text-on-surface-variant">Backend</p>
                        <p className="text-body-sm font-medium text-on-surface">
                          <motion.span
                            key={health.status}
                            initial={reducedMotion ? false : { opacity: 0, y: 2 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease }}
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-label-sm font-label ${healthBadge.className}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${healthBadge.dot} ${
                                health.status === 'operational' && !reducedMotion ? 'animate-pulse' : ''
                              }`}
                            />
                            {healthBadge.label}
                          </motion.span>
                        </p>
                        <p className="text-body-xs text-on-surface-variant mt-0.5">
                          Last checked {formatCheckedTime(health.checkedAt)}
                        </p>
                      </div>
                      <Server className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                    </div>

                    <div className="flex items-center justify-between gap-3 px-2.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-label-sm font-label text-on-surface-variant">Database</p>
                        <p className="text-body-sm font-medium text-on-surface">{databaseLabel}</p>
                      </div>
                      <Database className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                    </div>

                    <div className="flex items-center justify-between gap-3 px-2.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-label-sm font-label text-on-surface-variant">Current Mode</p>
                        <p className="text-body-sm font-medium text-on-surface">
                          {role.charAt(0).toUpperCase() + role.slice(1)}
                        </p>
                      </div>
                    </div>
                  </div>
                </details>
              </CardContent>
            </Card>
          </div>
        </motion.div>

        {isViewingAsMember && (
          <motion.div variants={sectionVariants}>
            <StateBanner
              variant="info"
              title="Viewing as member"
              description="You are viewing the app as a member. Switch back to admin mode when ready."
              actionLabel="Return to Admin"
              onAction={handleReturnToAdmin}
            />
          </motion.div>
        )}
      </motion.div>
    </ErrorBoundary>
  );
};
