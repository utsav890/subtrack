import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useAppState } from '../../context/AppStateContext';
import { apiClient } from '../../services/apiClient';
import { APP_VERSION } from '../../lib/appVersion';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatCurrency, formatRelativeDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import type { Expense } from '../../types/domain';
import { Users, FolderOpen, CreditCard, AlertCircle, CheckCircle, LogOut, Wallet, TrendingUp } from 'lucide-react';
import { motion } from 'framer-motion';
import { StaggerGroup } from '../../components/ui/Motion';
import { AnimatedCounter, staggerItem } from '../../components/motion/MotionPrimitives';
import { ErrorBoundary } from '../../components/ui/ErrorBoundary';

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
}

interface ActivityItem {
  type: 'expense' | 'settlement';
  title: string;
  payerName?: string;
  payeeName?: string;
  amount: number;
  date: string;
  groupName: string;
  status?: string;
}

const statVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0 },
};

export const AdminDashboardPage: React.FC = () => {
  const { user, isSuperAdmin } = useAuth();
  const { role, setRole } = useAppState();
  const { showToast } = useToast();
  const navigate = useNavigate();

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
  });
  const [recentActivity, setRecentActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [users, allExpenses, allSettlements, groups, dashboard] = await Promise.all([
        apiClient.adminListUsers(),
        apiClient.adminListAllExpenses(),
        apiClient.adminListAllSettlements(),
        apiClient.listGroups(),
        apiClient.adminDashboard().catch(() => null),
      ]);
      const apiStats: any = (dashboard as any)?.stats || {};

      const expensesArray = Array.isArray(allExpenses) ? allExpenses : [];
      const settlementsArray = Array.isArray(allSettlements) ? allSettlements : [];
      const groupsArray = Array.isArray(groups) ? groups : [];
      const usersArray = Array.isArray(users) ? users : [];

      const totalAmount = expensesArray.reduce((sum: number, e: Expense) => sum + Number(e.amount ?? 0), 0);
      const settlementVolume = settlementsArray.reduce((sum: number, s: any) => sum + Number(s.amount ?? 0), 0);
      const normalizedSettlements = settlementsArray.map((s) => ({
        ...s,
        status: (s.status ?? 'pending').toLowerCase(),
      }));
      const pendingSettlements = normalizedSettlements.filter((s) => s.status !== 'completed').length;
      const completedSettlements = normalizedSettlements.filter((s) => s.status === 'completed').length;

      setStats({
        totalUsers: Number(apiStats.totalUsers ?? usersArray.length),
        activeUsers: Number(apiStats.activeUsers ?? usersArray.filter((u: any) => String(u.status || 'active') === 'active').length),
        totalGroups: Number(apiStats.totalGroups ?? groupsArray.length),
        activeGroups: Number(apiStats.activeGroups ?? groupsArray.length),
        totalExpenses: Number(apiStats.totalExpenses ?? expensesArray.length),
        totalAmount: Number(apiStats.totalAmount ?? totalAmount),
        totalOutstanding: Number(apiStats.totalOutstanding ?? 0),
        settlementVolume: Number(apiStats.settlementVolume ?? settlementVolume),
        pendingSettlements: Number(apiStats.pendingSettlements ?? pendingSettlements),
        completedSettlements: Number(apiStats.completedSettlements ?? completedSettlements),
        activeSubscriptions: Number(apiStats.activeSubscriptions ?? 0),
        pendingBillingCycles: Number(apiStats.pendingBillingCycles ?? 0),
      });

      const activity: ActivityItem[] = [
        ...expensesArray.slice(0, 5).map((e: Expense): ActivityItem => ({
          type: 'expense',
          title: e.title,
          payerName: (e as any).paidBy?.name,
          amount: e.amount,
          date: e.date,
          groupName: (e as any).group?.name || 'Unknown',
        })),
        ...settlementsArray.slice(0, 5).map((s: any): ActivityItem => ({
          type: 'settlement',
          title: s.expenseTitle || s.expense?.title || 'Settlement',
          payerName: s.fromMember?.name || s.fromMemberName,
          payeeName: s.toMember?.name || s.toMemberName,
          amount: Number(s.amount) || 0,
          date: s.createdAt,
          groupName: s.group?.name || 'Unknown',
          status: (s.status ?? 'pending').toLowerCase(),
        })),
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 10);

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

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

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
      <div className="space-y-gutter-xl">
        <PageHeading
          title="Admin Dashboard"
          subtitle={`Welcome, ${user?.name || 'Admin'}. Overview of all activity.`}
          actions={
            <>
              {isSuperAdmin && (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Wallet className="h-4 w-4" />}
                  onClick={handleViewAsMember}
                >
                  View as Member
                </Button>
              )}
            </>
          }
        />

        {/* Error banner for non-super-admin on admin routes */}
        {!isSuperAdmin && (
          <StateBanner
            variant="warning"
            title="Limited access"
            description="You are viewing the admin dashboard with limited permissions."
          />
        )}

        {/* Hero Stat: Expense Volume */}
        <Card>
          <CardContent className="p-gutter-lg">
            <div className="flex items-center justify-between gap-gutter-md">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-gutter-sm">
                  <p className="text-label-sm font-label text-on-surface-variant">Expense Volume</p>
                  <TrendingUp className="h-3.5 w-3.5 text-success shrink-0" aria-hidden="true" />
                </div>
                <AnimatedCounter
                  value={stats.totalAmount}
                  prefix="₹"
                  className="block text-4xl font-display text-on-surface money tabular-nums mt-1 leading-tight"
                />
              </div>
              <div className="w-10 h-10 rounded-xl bg-accent-tint flex items-center justify-center shrink-0">
                <TrendingUp className="h-5 w-5 text-on-accent-tint" aria-hidden="true" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Stats Grid - 6 cards in balanced layout */}
        <StaggerGroup className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {[
            {
              label: 'Total Users',
              value: stats.totalUsers,
              note: `${stats.activeUsers} active`,
              icon: <Users className="h-5 w-5" />,
              iconBg: 'bg-surface-container-high',
              iconColor: 'text-on-surface-variant',
              color: 'text-on-surface',
            },
            {
              label: 'Active Groups',
              value: stats.activeGroups,
              note: `${stats.totalGroups} total`,
              icon: <FolderOpen className="h-5 w-5" />,
              iconBg: 'bg-surface-container-high',
              iconColor: 'text-on-surface-variant',
              color: 'text-on-surface',
            },
            {
              label: 'Total Expenses',
              value: stats.totalExpenses,
              icon: <CreditCard className="h-5 w-5" />,
              iconBg: 'bg-surface-container-high',
              iconColor: 'text-on-surface-variant',
              color: 'text-on-surface',
            },
            {
              label: 'Outstanding Balances',
              value: formatCurrency(stats.totalOutstanding),
              note: 'Unsettled across all groups',
              icon: <AlertCircle className="h-5 w-5" />,
              iconBg: 'bg-warning-container/20',
              iconColor: 'text-warning',
              color: 'text-on-surface',
            },
            {
              label: 'Settlement Volume',
              value: formatCurrency(stats.settlementVolume),
              icon: <Wallet className="h-5 w-5" />,
              iconBg: 'bg-accent-tint',
              iconColor: 'text-on-accent-tint',
              color: 'text-on-surface',
            },
            {
              label: 'Pending Settlements',
              value: stats.pendingSettlements,
              icon: <AlertCircle className="h-5 w-5" />,
              iconBg: 'bg-warning-container/20',
              iconColor: 'text-warning',
              color: 'text-on-surface',
            },
            {
              label: 'Completed Settlements',
              value: stats.completedSettlements,
              icon: <CheckCircle className="h-5 w-5" />,
              iconBg: 'bg-success-container/20',
              iconColor: 'text-success',
              color: 'text-on-surface',
            },
            {
              label: 'Active Subscriptions',
              value: stats.activeSubscriptions,
              note: `${stats.pendingBillingCycles} pending cycles`,
              icon: <Wallet className="h-5 w-5" />,
              iconBg: 'bg-accent-tint',
              iconColor: 'text-on-accent-tint',
              color: 'text-on-surface',
            },
          ].map((stat, idx) => (
            <motion.div
              key={stat.label}
              initial="hidden"
              animate="visible"
              variants={statVariants}
              transition={{ delay: idx * 0.05 }}
              className="group"
            >
              <Card>
                <CardContent className="p-gutter-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-label-sm font-label text-on-surface-variant group-hover:text-on-surface transition-colors">
                        {stat.label}
                      </p>
                      <p className={`text-3xl font-display ${stat.color} money tabular-nums mt-1 leading-tight`}>
                        {stat.value}
                      </p>
                      {stat.note && (
                        <p className="text-body-xs text-on-surface-variant mt-1">{stat.note}</p>
                      )}
                    </div>
                    <div className={`w-10 h-10 rounded-xl ${stat.iconBg} ${stat.iconColor} flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform`}>
                      {stat.icon}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </StaggerGroup>

        {/* Two-column split: Recent Activity + Quick Actions */}
        <div className="grid grid-cols-1 gap-gutter-xl lg:grid-cols-2">
          {/* Recent Activity (full width on mobile, left on desktop) */}
          <div className="lg:col-span-1">
            <Card>
              <CardHeader>
                <span className="text-title-md font-title text-on-surface">Recent Activity</span>
              </CardHeader>
              <CardContent>
                {recentActivity.length > 0 ? (
                  <div className="space-y-0">
                    {recentActivity.map((item, idx) => {
                      const isSettlement = item.type === 'settlement';
                      const status = isSettlement ? item.status : undefined;
                      const displayTitle = isSettlement && item.payerName && item.payeeName
                        ? `${item.payerName} → ${item.payeeName}`
                        : item.title;
                      return (
                        <motion.div
                          key={`${item.type}-${item.date}-${item.title}-${idx}`}
                          initial="hidden"
                          animate="visible"
                          variants={statVariants}
                          transition={{ delay: 0.1 + idx * 0.03 }}
                          className="flex items-center justify-between p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors"
                        >
                          <div className="flex items-center gap-gutter-md min-w-0">
                            <div
                              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                                item.type === 'expense'
                                  ? 'bg-accent-tint text-on-accent-tint'
                                  : status === 'completed'
                                  ? 'bg-success-container/20 text-success'
                                  : 'bg-warning-container/20 text-warning'
                              }`}
                            >
                              {item.type === 'expense' ? (
                                <CreditCard className="h-5 w-5" />
                              ) : status === 'completed' ? (
                                <CheckCircle className="h-5 w-5" />
                              ) : (
                                <AlertCircle className="h-5 w-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-body-md font-medium text-on-surface truncate">{displayTitle}</p>
                              <p className="text-body-sm text-on-surface-variant truncate">
                                {item.groupName} • {formatRelativeDate(item.date)}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0 ml-gutter-md">
                            <p className={`text-body-md font-title money tabular-nums ${
                              item.type === 'expense' ? 'text-on-surface' : status === 'completed' ? 'text-success' : 'text-warning'
                            }`}>
                              {formatCurrency(item.amount)}
                            </p>
                            <span
                              className={`inline-flex items-center px-gutter-xs py-0.5 rounded-full text-label-sm font-label ${
                                item.type === 'expense'
                                  ? 'bg-accent-tint text-on-accent-tint'
                                  : status === 'completed'
                                  ? 'bg-success-container/20 text-success'
                                  : 'bg-warning-container/20 text-warning'
                              }`}
                            >
                              {item.type === 'expense' ? 'Expense' : status === 'completed' ? 'Completed' : 'Pending'}
                            </span>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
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

          {/* Quick Actions + System Status (full width on mobile, right on desktop) */}
          <div className="lg:col-span-1 space-y-gutter-lg">
            <Card>
              <CardHeader>
                <span className="text-title-md font-title text-on-surface">Quick Actions</span>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                  <motion.div key="action-users" variants={staggerItem}>
                    <a
                      href="/admin/users"
                      className="block p-gutter-lg rounded-xl border border-outline-variant hover:border-accent hover:bg-surface-container-lowest transition-colors text-center"
                    >
                      <Users className="h-8 w-8 mx-auto text-on-surface-variant mb-2" />
                      <p className="text-body-md font-medium text-on-surface">Manage Users</p>
                      <p className="text-body-sm text-on-surface-variant mt-1">View, suspend, activate</p>
                    </a>
                  </motion.div>
                  <motion.div key="action-groups" variants={staggerItem}>
                    <a
                      href="/admin/groups"
                      className="block p-gutter-lg rounded-xl border border-outline-variant hover:border-accent hover:bg-surface-container-lowest transition-colors text-center"
                    >
                      <FolderOpen className="h-8 w-8 mx-auto text-on-surface-variant mb-2" />
                      <p className="text-body-md font-medium text-on-surface">Manage Groups</p>
                      <p className="text-body-sm text-on-surface-variant mt-1">View all groups</p>
                    </a>
                  </motion.div>
                  <motion.div key="action-expenses" variants={staggerItem}>
                    <a
                      href="/admin/expenses"
                      className="block p-gutter-lg rounded-xl border border-outline-variant hover:border-accent hover:bg-surface-container-lowest transition-colors text-center"
                    >
                      <CreditCard className="h-8 w-8 mx-auto text-on-surface-variant mb-2" />
                      <p className="text-body-md font-medium text-on-surface">All Expenses</p>
                      <p className="text-body-sm text-on-surface-variant mt-1">Monitor all expenses</p>
                    </a>
                  </motion.div>
                </div>
              </CardContent>
            </Card>

            <Card variant="outlined">
              <CardHeader>
                <span className="text-title-md font-title text-on-surface">System Status</span>
              </CardHeader>
              <CardContent className="space-y-gutter-md">
                <div className="flex items-center justify-between p-gutter-md bg-surface-container-lowest rounded-lg">
                  <div>
                    <p className="text-label-sm font-label text-on-surface-variant">Platform</p>
                    <p className="text-body-sm font-medium text-on-surface">SubTrack v{APP_VERSION}</p>
                  </div>
                  <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-0.5 rounded-full bg-success-container text-on-success-container text-label-xs font-label">
                    <span className="w-1.5 h-1.5 rounded-full bg-success" />
                    Operational
                  </span>
                </div>
                <div className="flex items-center justify-between p-gutter-md bg-surface-container-lowest rounded-lg">
                  <div>
                    <p className="text-label-sm font-label text-on-surface-variant">Mode</p>
                    <p className="text-body-sm font-medium text-on-surface">{role.charAt(0).toUpperCase() + role.slice(1)}</p>
                  </div>
                  {isSuperAdmin && (
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<LogOut className="h-4 w-4" />}
                      onClick={handleViewAsMember}
                    >
                      View as Member
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Return to Admin banner (shown when viewing as member via switcher) */}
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
