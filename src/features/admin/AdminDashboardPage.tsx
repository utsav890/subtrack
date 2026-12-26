import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency, formatRelativeDate } from '../../utils/format';
import type { Expense, Settlement } from '../../types/domain';
import { Users, FolderOpen, CreditCard, TrendingUp, AlertCircle, CheckCircle } from 'lucide-react';
import { motion } from 'framer-motion';
import { listItemVariants, StaggerGroup } from '../../components/ui/Motion';

interface AdminStats {
  totalUsers: number;
  totalGroups: number;
  totalExpenses: number;
  totalAmount: number;
  pendingSettlements: number;
  completedSettlements: number;
}

interface ExpenseWithGroup {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  category: string;
  date: string;
  paidBy: string;
  participants: string[];
  splitMethod: string;
  shares: Array<{ memberId: string; amount: number; paid: boolean; paidAt?: string }>;
  description?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  paidByName?: string;
  groupName?: string;
}

interface SettlementWithGroup {
  id: string;
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amount: number;
  expenseId?: string;
  status: 'pending' | 'partial' | 'completed';
  notes?: string;
  createdAt: string;
  completedAt?: string;
  fromMemberName?: string;
  toMemberName?: string;
  expenseTitle?: string;
  groupName?: string;
}

export const AdminDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<AdminStats>({
    totalUsers: 0,
    totalGroups: 0,
    totalExpenses: 0,
    totalAmount: 0,
    pendingSettlements: 0,
    completedSettlements: 0,
  });
  const [recentActivity, setRecentActivity] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [users, allExpenses, allSettlements, groups] = await Promise.all([
          apiClient.adminListUsers(),
          apiClient.adminListAllExpenses(),
          apiClient.adminListAllSettlements(),
          apiClient.listGroups(),
        ]);

        const totalAmount = allExpenses.reduce((sum: number, e: Expense) => sum + e.amount, 0);
        const pendingSettlements = allSettlements.filter((s: Settlement) => s.status !== 'completed').length;
        const completedSettlements = allSettlements.filter((s: Settlement) => s.status === 'completed').length;

        setStats({
          totalUsers: users.length,
          totalGroups: groups.length,
          totalExpenses: allExpenses.length,
          totalAmount,
          pendingSettlements,
          completedSettlements,
        });

        // Combine recent activity
        const activity = [
          ...allExpenses.slice(0, 5).map((e: ExpenseWithGroup) => ({
            type: 'expense',
            title: e.title,
            amount: e.amount,
            date: e.date,
            groupName: e.groupName || 'Unknown',
          })),
          ...allSettlements.slice(0, 5).map((s: SettlementWithGroup) => ({
            type: 'settlement',
            title: s.expenseTitle || 'Settlement',
            amount: s.amount,
            date: s.createdAt,
            status: s.status,
            groupName: s.groupName || 'Unknown',
          })),
        ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, 10);

        setRecentActivity(activity);
      } catch (err) {
        setError('Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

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
        <EmptyState
          icon={<AlertCircle className="h-5 w-5 text-on-surface-variant" />}
          title="Unable to load dashboard"
          description={error}
        />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-xl">
      <PageHeading
        title="Admin Dashboard"
        subtitle={`Welcome, ${user?.name || 'Admin'}. Overview of all activity.`}
        actions={
          <div className="flex items-center gap-gutter-sm">
            <span className="text-body-sm text-on-surface-variant">
              {stats.totalUsers} users • {stats.totalGroups} groups • {stats.totalExpenses} expenses
            </span>
          </div>
        }
      />

      {/* Stats Grid */}
      <StaggerGroup className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
        <motion.div variants={listItemVariants}>
          <Card>
            <CardContent className="p-gutter-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-label-md font-label text-on-surface-variant">Total Users</p>
                  <p className="text-3xl font-display text-on-surface money tabular-nums mt-1">
                    {stats.totalUsers}
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-surface-container-high flex items-center justify-center">
                  <Users className="h-6 w-6 text-on-surface-variant" />
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div variants={listItemVariants}>
          <Card>
            <CardContent className="p-gutter-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-label-md font-label text-on-surface-variant">Total Groups</p>
                  <p className="text-3xl font-display text-on-surface money tabular-nums mt-1">
                    {stats.totalGroups}
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-surface-container-high flex items-center justify-center">
                  <FolderOpen className="h-6 w-6 text-on-surface-variant" />
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div variants={listItemVariants}>
          <Card>
            <CardContent className="p-gutter-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-label-md font-label text-on-surface-variant">Total Expenses</p>
                  <p className="text-3xl font-display text-on-surface money tabular-nums mt-1">
                    {stats.totalExpenses}
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-surface-container-high flex items-center justify-center">
                  <CreditCard className="h-6 w-6 text-on-surface-variant" />
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div variants={listItemVariants}>
          <Card>
            <CardContent className="p-gutter-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-label-md font-label text-on-surface-variant">Total Volume</p>
                  <p className="text-3xl font-display text-on-surface money tabular-nums mt-1">
                    {formatCurrency(stats.totalAmount)}
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-accent-tint flex items-center justify-center">
                  <TrendingUp className="h-6 w-6 text-on-accent-tint" />
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div variants={listItemVariants}>
          <Card>
            <CardContent className="p-gutter-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-label-md font-label text-on-surface-variant">Pending Settlements</p>
                  <p className="text-3xl font-display text-warning money tabular-nums mt-1">
                    {stats.pendingSettlements}
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-warning-container/20 flex items-center justify-center">
                  <AlertCircle className="h-6 w-6 text-warning" />
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        <motion.div variants={listItemVariants}>
          <Card>
            <CardContent className="p-gutter-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-label-md font-label text-on-surface-variant">Completed Settlements</p>
                  <p className="text-3xl font-display text-success money tabular-nums mt-1">
                    {stats.completedSettlements}
                  </p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-success-container/20 flex items-center justify-center">
                  <CheckCircle className="h-6 w-6 text-success" />
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </StaggerGroup>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <span className="text-title-md font-title text-on-surface">Recent Activity</span>
        </CardHeader>
        <CardContent>
          {recentActivity.length > 0 ? (
            <div className="space-y-0">
              {recentActivity.map((item) => (
                <div
                  key={`${item.type}-${item.date}-${item.title}`}
                  className="flex items-center justify-between p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors"
                >
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                        item.type === 'expense'
                          ? 'bg-accent-tint text-on-accent-tint'
                          : item.status === 'completed'
                          ? 'bg-success-container/20 text-success'
                          : 'bg-warning-container/20 text-warning'
                      }`}
                    >
                      {item.type === 'expense' ? (
                        <CreditCard className="h-5 w-5" />
                      ) : item.status === 'completed' ? (
                        <CheckCircle className="h-5 w-5" />
                      ) : (
                        <AlertCircle className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-body-md font-medium text-on-surface truncate">{item.title}</p>
                      <p className="text-body-sm text-on-surface-variant truncate">
                        {item.groupName} • {formatRelativeDate(item.date)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 ml-gutter-md">
                    <p className={`text-body-md font-title money tabular-nums ${
                      item.type === 'expense' ? 'text-on-surface' : item.status === 'completed' ? 'text-success' : 'text-warning'
                    }`}>
                      {formatCurrency(item.amount)}
                    </p>
                    <span
                      className={`inline-flex items-center px-gutter-xs py-0.5 rounded-full text-label-sm font-label ${
                        item.type === 'expense'
                          ? 'bg-accent-tint text-on-accent-tint'
                          : item.status === 'completed'
                          ? 'bg-success-container/20 text-success'
                          : 'bg-warning-container/20 text-warning'
                      }`}
                    >
                      {item.type === 'expense' ? 'Expense' : item.status === 'completed' ? 'Completed' : 'Pending'}
                    </span>
                  </div>
                </div>
              ))}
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

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <span className="text-title-md font-title text-on-surface">Quick Actions</span>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            <a href="/admin/users" className="block p-gutter-lg rounded-lg border border-outline-variant hover:border-accent hover:bg-surface-container-lowest transition-colors text-center">
              <Users className="h-8 w-8 mx-auto text-on-surface-variant mb-2" />
              <p className="text-body-md font-medium text-on-surface">Manage Users</p>
              <p className="text-body-sm text-on-surface-variant mt-1">View, suspend, or activate users</p>
            </a>
            <a href="/admin/groups" className="block p-gutter-lg rounded-lg border border-outline-variant hover:border-accent hover:bg-surface-container-lowest transition-colors text-center">
              <FolderOpen className="h-8 w-8 mx-auto text-on-surface-variant mb-2" />
              <p className="text-body-md font-medium text-on-surface">Manage Groups</p>
              <p className="text-body-sm text-on-surface-variant mt-1">View all groups and their details</p>
            </a>
            <a href="/admin/expenses" className="block p-gutter-lg rounded-lg border border-outline-variant hover:border-accent hover:bg-surface-container-lowest transition-colors text-center">
              <CreditCard className="h-8 w-8 mx-auto text-on-surface-variant mb-2" />
              <p className="text-body-md font-medium text-on-surface">View All Expenses</p>
              <p className="text-body-sm text-on-surface-variant mt-1">Monitor all expenses across groups</p>
            </a>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};