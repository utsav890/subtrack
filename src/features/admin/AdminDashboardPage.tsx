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

const TONE_STYLES: Record<Tone, { box: string; badge: string }> = {
  accent: { box: 'bg-accent-tint text-on-accent-tint', badge: 'bg-accent-tint text-on-accent-tint' },
  neutral: { box: 'bg-surface-container-high text-on-surface-variant', badge: 'bg-surface-container-high text-on-surface-variant' },
  warning: { box: 'bg-warning-container text-on-warning-container', badge: 'bg-warning-container text-on-warning-container' },
  success: { box: 'bg-success-container text-on-success-container', badge: 'bg-success-container text-on-success-container' },
  danger: { box: 'bg-danger-container text-on-danger-container', badge: 'bg-danger-container text-on-danger-container' },
};

const gridVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
};

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.98 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 260, damping: 22 } },
};

const listVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05, delayChildren: 0.02 } },
};

const listItemVariants: Variants = {
  hidden: { opacity: 0, x: -8 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.2, ease: 'easeOut' } },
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
      tone: Tone;
      prominent?: boolean;
      to?: string;
    }>
  >(
    () => [
      {
        key: 'expense-volume',
        label: 'Expense Volume',
        value: stats.totalAmount,
        currency: true,
        note: undefined,
        icon: TrendingUp,
        tone: 'accent',
        prominent: true,
        to: '/admin/expenses',
      },
      {
        key: 'total-users',
        label: 'Total Users',
        value: stats.totalUsers,
        note: undefined,
        icon: Users,
        tone: 'neutral',
        to: '/admin/users',
      },
      {
        key: 'active-groups',
        label: 'Active Groups',
        value: stats.activeGroups,
        note: undefined,
        icon: FolderOpen,
        tone: 'neutral',
        to: '/admin/groups',
      },
      {
        key: 'total-expenses',
        label: 'Total Expenses',
        value: stats.totalExpenses,
        note: undefined,
        icon: CreditCard,
        tone: 'neutral',
        to: '/admin/expenses',
      },
      {
        key: 'outstanding',
        label: 'Outstanding Balances',
        value: stats.totalOutstanding,
        currency: true,
        note: undefined,
        icon: AlertCircle,
        tone: 'warning',
        to: '/admin/settlements',
      },
      {
        key: 'settlement-volume',
        label: 'Settlement Volume',
        value: stats.settlementVolume,
        currency: true,
        note: 'Confirmed payments only',
        icon: Wallet,
        tone: 'accent',
        to: '/admin/settlements',
      },
      {
        key: 'pending-settlements',
        label: 'Pending Settlements',
        value: stats.pendingSettlements,
        note: undefined,
        icon: Clock,
        tone: 'warning',
        to: '/admin/settlements',
      },
      {
        key: 'completed-settlements',
        label: 'Completed Settlements',
        value: stats.completedSettlements,
        note: undefined,
        icon: CheckCircle,
        tone: 'success',
        to: '/admin/settlements',
      },
      {
        key: 'active-subscriptions',
        label: 'Active Subscriptions',
        value: stats.activeSubscriptions,
        note: undefined,
        icon: CreditCard,
        tone: 'accent',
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

  const quickActions = [
    {
      key: 'users',
      to: '/admin/users',
      title: 'Manage Users',
      description: 'View, suspend, activate',
      icon: Users,
    },
    {
      key: 'groups',
      to: '/admin/groups',
      title: 'Manage Groups',
      description: 'View all groups',
      icon: FolderOpen,
    },
    {
      key: 'expenses',
      to: '/admin/expenses',
      title: 'All Expenses',
      description: 'Monitor all expenses',
      icon: CreditCard,
    },
    {
      key: 'settlements',
      to: '/admin/settlements',
      title: 'Settlements',
      description: 'Review payments and balances',
      icon: Wallet,
    },
    {
      key: 'feedback',
      to: '/admin/feedback',
      title: 'Feedback',
      description: 'Read and reply to feedback',
      icon: MessageSquare,
    },
  ];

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
      <div className="space-y-gutter-lg min-w-0">
        <header className="flex flex-col gap-gutter-sm pb-gutter-md border-b border-outline-variant">
          <p className="text-label-sm font-label uppercase tracking-[0.2em] text-on-surface-variant">Admin Dashboard</p>
          <h1 className="font-display text-headline-lg text-on-surface leading-tight">Platform overview</h1>
          <p className="text-body-sm font-body text-on-surface-variant">
            Welcome, {user?.name || 'Admin'}. All activity at a glance.
          </p>
          {isSuperAdmin && (
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Wallet className="h-4 w-4" />}
              onClick={handleViewAsMember}
              className="self-start"
            >
              View as Member
            </Button>
          )}
        </header>

        {!isSuperAdmin && (
          <StateBanner
            variant="warning"
            title="Limited access"
            description="You are viewing the admin dashboard with limited permissions."
          />
        )}

        {/* KPI grid: two columns on mobile, three on larger screens */}
        <section aria-label="Key metrics" aria-busy={loading}>
          <div className="mb-2">
            <h2 className="text-title-md font-title text-on-surface">Lifetime Totals</h2>
          </div>
          <motion.div
            variants={gridVariants}
            initial={reducedMotion ? false : 'hidden'}
            animate="visible"
            className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-gutter-sm sm:gap-gutter-md auto-rows-fr"
          >
            {metrics.map((metric) => {
              const Icon = metric.icon;
              const tone = TONE_STYLES[metric.tone];
              return (
                <motion.div
                  key={metric.key}
                  variants={cardVariants}
                  whileHover={reducedMotion ? undefined : { scale: 1.02 }}
                  className={`h-full min-w-0 ${metric.prominent ? 'col-span-2 sm:col-span-1' : ''}`}
                >
                  <Link to={metric.to ?? '#'} className="block h-full group">
                    <Card className={`h-full min-w-0 transition-all hover:shadow-md hover:border-accent/60 ${metric.prominent ? 'bg-accent-tint/40 ring-1 ring-accent' : ''}`}>
                        <CardContent className="p-gutter-md h-full flex flex-col justify-between gap-2 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-label-sm font-label text-on-surface-variant leading-snug min-w-0 ${
                            metric.prominent ? 'text-body-sm' : ''
                          }`}
                        >
                          {metric.label}
                        </p>
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${tone.box}`}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                      </div>
                      <div className="min-w-0">
                        {loading ? (
                          <span
                            className="block h-7 w-24 max-w-full rounded bg-surface-container-high animate-pulse"
                            aria-hidden="true"
                          />
                        ) : (
                          <>
                            <p
                              className={`font-display text-on-surface money tabular-nums leading-tight truncate ${
                                metric.prominent ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                              }`}
                              title={metric.currency ? formatCurrency(metric.value) : String(metric.value)}
                            >
                              <MetricValue value={metric.value} currency={metric.currency} />
                            </p>
                            {metric.note && (
                              <p className="text-body-xs text-on-surface-variant mt-0.5 leading-snug">{metric.note}</p>
                            )}
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                  </Link>
                </motion.div>
              );
            })}
          </motion.div>
        </section>

        {/* Admin Attention Centre */}
        <Card>
          <CardHeader className="flex items-center justify-between gap-gutter-sm">
            <h2 className="text-title-md font-title text-on-surface">Admin Attention Centre</h2>
            {attentionItems.length > 0 && (
              <span className="inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full bg-warning-container text-warning text-label-sm font-label tabular-nums">
                {attentionItems.length}
              </span>
            )}
          </CardHeader>
          <CardContent className="p-gutter-md" aria-busy={loading}>
            {loading ? (
              <ul className="space-y-2" aria-label="Loading attention items">
                {[0, 1, 2].map((row) => (
                  <li
                    key={row}
                    className="flex items-center gap-3 rounded-xl border border-outline-variant px-3 py-2.5 min-h-11"
                  >
                    <span className="w-8 h-8 rounded-lg bg-surface-container-high animate-pulse" aria-hidden="true" />
                    <span className="flex-1 min-w-0 space-y-1.5">
                      <span className="block h-3.5 w-32 max-w-full rounded bg-surface-container-high animate-pulse" aria-hidden="true" />
                      <span className="block h-3 w-48 max-w-full rounded bg-surface-container-high animate-pulse" aria-hidden="true" />
                    </span>
                    <span className="h-6 w-8 rounded-full bg-surface-container-high animate-pulse" aria-hidden="true" />
                  </li>
                ))}
              </ul>
            ) : attentionItems.length === 0 ? (
              <div className="flex items-center gap-2.5 text-body-sm text-on-surface-variant">
                <CheckCircle className="h-4 w-4 text-success shrink-0" aria-hidden="true" />
                <span>No items need attention right now.</span>
              </div>
            ) : (
              <motion.ul
                variants={listVariants}
                initial={reducedMotion ? false : 'hidden'}
                animate="visible"
                className="space-y-2"
              >
                {attentionItems.map((item) => {
                  const Icon = item.icon;
                  const tone = TONE_STYLES[item.tone];
                  return (
                    <motion.li key={item.key} variants={listItemVariants}>
                      <Link
                        to={item.to}
                        className="flex items-center gap-3 rounded-xl border border-outline-variant px-3 py-2.5 min-h-11 hover:border-accent hover:bg-surface-container-low transition-colors"
                      >
                        <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${tone.box}`}>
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
                          className={`inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full text-label-sm font-label tabular-nums shrink-0 ${tone.badge}`}
                        >
                          {item.count.toLocaleString('en-IN')}
                        </span>
                        <ChevronRight className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                      </Link>
                    </motion.li>
                  );
                })}
              </motion.ul>
            )}
          </CardContent>
        </Card>

        {/* Platform Analytics */}
        <AdminAnalytics points={analytics} dailyPoints={analyticsDaily} loading={loading} />

        {/* Recent Activity + Quick Actions / System Status */}
        <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-5 min-w-0">
          <div className="lg:col-span-3 min-w-0">
            <Card>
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
                  <div className="space-y-2" aria-label="Loading recent activity">
                    {[0, 1, 2, 3].map((row) => (
                      <div key={row} className="flex items-center gap-3 px-2.5 py-2.5">
                        <span className="w-9 h-9 rounded-lg bg-surface-container-high animate-pulse" aria-hidden="true" />
                        <span className="flex-1 min-w-0 space-y-1.5">
                          <span className="block h-3.5 w-36 max-w-full rounded bg-surface-container-high animate-pulse" aria-hidden="true" />
                          <span className="block h-3 w-48 max-w-full rounded bg-surface-container-high animate-pulse" aria-hidden="true" />
                        </span>
                      </div>
                    ))}
                  </div>
                ) : recentActivity.length > 0 ? (
                  <motion.ul
                    variants={listVariants}
                    initial={reducedMotion ? false : 'hidden'}
                    animate="visible"
                    className="space-y-1"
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
                        ? 'accent'
                        : completed
                          ? 'success'
                          : 'warning';
                      const iconBox = !isSettlement
                        ? 'bg-accent-tint text-on-accent-tint'
                        : completed
                          ? 'bg-success-container/60 text-success'
                          : 'bg-warning-container/60 text-warning';
                      const subParts = [
                        isSettlement
                          ? item.title
                          : item.payerName
                            ? `Paid by ${item.payerName}`
                            : null,
                        item.groupName,
                        item.date ? formatRelativeDate(item.date) : null,
                      ].filter(Boolean);
                      return (
                        <motion.li key={item.key} variants={listItemVariants}>
                          <Link
                            to={isSettlement ? '/admin/settlements' : '/admin/expenses'}
                            className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 min-h-11 hover:bg-surface-container-low transition-colors"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${iconBox}`}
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
                                <span className="block text-body-sm font-medium text-on-surface truncate">
                                  {mainTitle}
                                </span>
                                <span className="block text-body-xs text-on-surface-variant leading-snug break-words">
                                  {subParts.join(' • ')}
                                </span>
                              </span>
                            </span>
                            <span className="text-right shrink-0">
                              <span
                                className={`block text-body-sm font-title money tabular-nums ${
                                  !isSettlement
                                    ? 'text-on-surface'
                                    : completed
                                      ? 'text-success'
                                      : 'text-warning'
                                }`}
                              >
                                {formatCurrency(item.amount)}
                              </span>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-label-sm font-label ${TONE_STYLES[statusTone].badge}`}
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

          <div className="lg:col-span-2 space-y-gutter-lg min-w-0">
            {/* Quick Actions */}
            <Card>
              <CardHeader>
                <h2 className="text-title-md font-title text-on-surface">Quick Actions</h2>
              </CardHeader>
              <CardContent className="p-gutter-sm sm:p-gutter-md">
                <div className="grid grid-cols-1 gap-2">
                  {quickActions.map((action) => {
                    const Icon = action.icon;
                    return (
                      <motion.div
                        key={action.key}
                        whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                      >
                        <Link
                          to={action.to}
                          className="flex items-center gap-3 rounded-xl border border-outline-variant px-3 py-2.5 min-h-11 hover:border-accent hover:bg-surface-container-lowest transition-colors"
                        >
                          <span className="w-9 h-9 rounded-lg bg-surface-container-high text-on-surface-variant flex items-center justify-center shrink-0">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-body-sm font-medium text-on-surface truncate">
                              {action.title}
                            </span>
                            <span className="block text-body-xs text-on-surface-variant truncate">
                              {action.description}
                            </span>
                          </span>
                          <ChevronRight className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                        </Link>
                      </motion.div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            {/* System Status */}
            <Card variant="outlined">
              <CardHeader>
                <h2 className="text-title-md font-title text-on-surface">System Status</h2>
              </CardHeader>
              <CardContent className="p-gutter-md space-y-2">
                <details open className="group">
                  <summary className="cursor-pointer list-none text-label-sm font-label text-on-surface-variant select-none mb-2">
                    System details
                  </summary>
                <div className="flex items-center justify-between gap-3 p-2.5 bg-surface-container-lowest rounded-lg">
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

                <div className="flex items-center justify-between gap-3 p-2.5 bg-surface-container-lowest rounded-lg">
                  <div className="min-w-0">
                    <p className="text-label-sm font-label text-on-surface-variant">Backend</p>
                    <p className="text-body-sm font-medium text-on-surface">
                      <motion.span
                        key={health.status}
                        initial={reducedMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.2 }}
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-label-sm font-label ${healthBadge.className}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${healthBadge.dot}`} />
                        {healthBadge.label}
                      </motion.span>
                    </p>
                    <p className="text-body-xs text-on-surface-variant mt-0.5">
                      Last checked {formatCheckedTime(health.checkedAt)}
                    </p>
                  </div>
                  <Server className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                </div>

                <div className="flex items-center justify-between gap-3 p-2.5 bg-surface-container-lowest rounded-lg">
                  <div className="min-w-0">
                    <p className="text-label-sm font-label text-on-surface-variant">Database</p>
                    <p className="text-body-sm font-medium text-on-surface">{databaseLabel}</p>
                  </div>
                  <Database className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                </div>

                <div className="flex items-center justify-between gap-3 p-2.5 bg-surface-container-lowest rounded-lg">
                  <div className="min-w-0">
                    <p className="text-label-sm font-label text-on-surface-variant">Current Mode</p>
                    <p className="text-body-sm font-medium text-on-surface">
                      {role.charAt(0).toUpperCase() + role.slice(1)}
                    </p>
                  </div>
                </div>
                </details>
              </CardContent>
            </Card>
          </div>
        </div>

        {isViewingAsMember && (
          <StateBanner
            variant="info"
            title="Viewing as member"
            description="You are viewing the app as a member. Switch back to admin mode when ready."
            actionLabel="Return to Admin"
            onAction={handleReturnToAdmin}
          />
        )}
      </div>
    </ErrorBoundary>
  );
};
