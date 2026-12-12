import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UserPlus,
  PlusCircle,
  CalendarPlus,
  BellRing,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  CalendarClock,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiAdminOverview,
  type ApiSubscription,
} from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatINR, formatMonthDay, formatRelativeTime, formatShortDate } from '../../utils/format';
import {
  formatActionLabel,
  formatActorLabel,
  formatTargetLabel,
} from '../../utils/activityLabels';
import { GenerateBillingCycleModal } from './modals/GenerateBillingCycleModal';

export const AdminOverviewPage: React.FC = () => {
  const navigate = useNavigate();
  const { selectedGroup } = useAuth();

  const [overview, setOverview] = useState<ApiAdminOverview | null>(null);
  const [subscriptions, setSubscriptions] = useState<ApiSubscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [genCycleOpen, setGenCycleOpen] = useState(false);

  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const loadOverview = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setOverview(null);
      setSubscriptions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ov, subs] = await Promise.all([
        apiClient.getAdminOverview(selectedGroup.id),
        apiClient.listSubscriptions(selectedGroup.id),
      ]);
      setOverview(ov);
      setSubscriptions(subs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load group overview.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, canManage]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const summary = overview?.summary;
  const expected = Number(summary?.expected ?? 0);
  const collected = Number(summary?.collected ?? 0);
  const pending = Number(summary?.pending ?? 0);
  const overdue = Number(summary?.overdue ?? 0);
  const completionPct = summary?.completion_rate ?? 0;

  const chartData = (overview?.monthly_breakdown ?? []).map((pt) => ({
    month: pt.month_label,
    Collected: Number(pt.collected),
    Pending: Number(pt.pending),
  }));

  return (
    <div className="space-y-6">
      <PageHeading
        title="Overview"
        description="Real-time group billing, verified manual-UPI collections, and recent activity."
        actions={
          canManage ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/admin/reports')}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Reports & CSV
            </Button>
          ) : undefined
        }
      />

      {!selectedGroup && (
        <EmptyState
          title="No group selected"
          description="Create or join a group in Members to view billing overview and collection metrics."
        />
      )}

      {selectedGroup && !canManage && (
        <StateBanner
          variant="warning"
          title="Administrator access required"
          description={`Your role in ${selectedGroup.name} is "${selectedGroup.my_role}". Only group admins and super admins can view financial overview analytics.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load overview"
          description={error}
          actionLabel="Retry"
          onAction={() => void loadOverview()}
        />
      )}

      {selectedGroup && canManage && (
        <>
          {/* Quick Actions */}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => navigate('/admin/members')}>
              <UserPlus className="h-3.5 w-3.5" />
              Manage members
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/admin/subscriptions')}>
              <PlusCircle className="h-3.5 w-3.5" />
              Manage subscriptions
            </Button>
            <Button variant="primary" size="sm" onClick={() => setGenCycleOpen(true)}>
              <CalendarPlus className="h-3.5 w-3.5" />
              Generate billing cycle
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/admin/reminders')}>
              <BellRing className="h-3.5 w-3.5" />
              Send reminder
            </Button>
          </div>

          {loading ? (
            <LoadingSkeleton variant="cards" rows={4} />
          ) : overview ? (
            <>
              {/* Financial Summary */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-lg border border-[#E8EBE7] bg-white p-4">
                  <p className="text-xs font-medium text-[#59615B]">Expected</p>
                  <p className="mt-1 font-manrope text-xl font-semibold tabular-nums text-[#202522]">
                    {formatINR(expected)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#59615B]">Active billing obligations</p>
                </div>
                <div className="rounded-lg border border-[#E8EBE7] bg-white p-4">
                  <p className="text-xs font-medium text-[#59615B]">Collected</p>
                  <p className="mt-1 font-manrope text-xl font-semibold tabular-nums text-[#26845B]">
                    {formatINR(collected)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#59615B]">Admin-confirmed UPI</p>
                </div>
                <div className="rounded-lg border border-[#E8EBE7] bg-white p-4">
                  <p className="text-xs font-medium text-[#59615B]">Pending</p>
                  <p className="mt-1 font-manrope text-xl font-semibold tabular-nums text-[#9A6700]">
                    {formatINR(pending)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#59615B]">
                    {overview.pending_obligations.length} open{' '}
                    {overview.pending_obligations.length === 1 ? 'obligation' : 'obligations'}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E8EBE7] bg-white p-4">
                  <p className="text-xs font-medium text-[#59615B]">Overdue</p>
                  <p
                    className={`mt-1 font-manrope text-xl font-semibold tabular-nums ${
                      overdue > 0 ? 'text-[#D75C54]' : 'text-[#202522]'
                    }`}
                  >
                    {formatINR(overdue)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#59615B]">Past due date</p>
                </div>
              </div>

              {/* Collection Progress */}
              <ContentSection
                title="Collection progress"
                description={`${completionPct}% of expected billing collected across ${selectedGroup.name}.`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-[#59615B]">
                    <span className="tabular-nums">
                      {formatINR(collected)} of {formatINR(expected)} collected
                    </span>
                    <span className="font-medium tabular-nums text-[#202522]">
                      {completionPct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#F6F7F5]">
                    <div
                      className="h-full rounded-full bg-[#26845B] transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, completionPct))}%` }}
                    />
                  </div>
                </div>
              </ContentSection>

              {/* Monthly Collection Chart (only when data exists) */}
              {chartData.length > 0 && (
                <ContentSection
                  title="Monthly collection breakdown"
                  description="Collected vs. pending obligations by billing month."
                >
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <XAxis
                          dataKey="month"
                          tick={{ fontSize: 12, fill: '#59615B' }}
                          axisLine={{ stroke: '#E8EBE7' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 12, fill: '#59615B' }}
                          axisLine={false}
                          tickLine={false}
                          width={52}
                        />
                        <RechartsTooltip
                          formatter={(value) => formatINR(Number(value ?? 0))}
                          contentStyle={{
                            borderRadius: '8px',
                            border: '1px solid #E8EBE7',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="Collected" fill="#26845B" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Pending" fill="#D69B35" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ContentSection>
              )}

              <div className="grid gap-6 lg:grid-cols-2">
                {/* Pending Members */}
                <ContentSection
                  title="Pending & overdue members"
                  description="Individual obligations awaiting payment or admin verification."
                  actions={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/admin/billing')}
                    >
                      View ledger
                    </Button>
                  }
                >
                  {overview.pending_obligations.length === 0 ? (
                    <EmptyState
                      icon={<CheckCircle2 className="h-5 w-5" />}
                      title="All caught up"
                      description="No pending or overdue obligations in this group."
                    />
                  ) : (
                    <div className="divide-y divide-[#E8EBE7]">
                      {overview.pending_obligations.map((ob) => (
                        <div
                          key={ob.id}
                          className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar name={ob.member_display_name} size="sm" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#202522]">
                                {ob.member_display_name}
                              </p>
                              <p className="truncate text-xs text-[#59615B]">
                                {ob.subscription_name_snapshot} · Due {formatMonthDay(ob.due_date)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <StatusBadge status={ob.status} />
                            <span className="text-sm font-semibold tabular-nums text-[#202522]">
                              {formatINR(Number(ob.amount))}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </ContentSection>

                {/* Upcoming Due Dates */}
                <ContentSection
                  title="Upcoming due dates"
                  description="Scheduled collection deadlines for open obligations."
                >
                  {overview.upcoming_due_dates.length === 0 ? (
                    <EmptyState
                      icon={<CalendarClock className="h-5 w-5" />}
                      title="No upcoming deadlines"
                      description="Generate a billing cycle to create upcoming due dates."
                    />
                  ) : (
                    <div className="divide-y divide-[#E8EBE7]">
                      {overview.upcoming_due_dates.map((item) => (
                        <div
                          key={item.due_date}
                          className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <div>
                            <p className="text-sm font-medium text-[#202522]">
                              {formatShortDate(item.due_date)}
                            </p>
                            <p className="text-xs text-[#59615B]">
                              {item.obligation_count}{' '}
                              {item.obligation_count === 1 ? 'obligation' : 'obligations'} due
                            </p>
                          </div>
                          <span className="text-sm font-semibold tabular-nums text-[#202522]">
                            {formatINR(Number(item.total_amount))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </ContentSection>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                {/* Recent Approved Payments */}
                <ContentSection
                  title="Recent approved payments"
                  description="Latest manual-UPI payments confirmed by an admin."
                  actions={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/admin/payments')}
                    >
                      Review queue
                    </Button>
                  }
                >
                  {overview.recent_approved_payments.length === 0 ? (
                    <EmptyState
                      title="No confirmed payments yet"
                      description="Approved manual-UPI submissions will appear here."
                    />
                  ) : (
                    <div className="divide-y divide-[#E8EBE7]">
                      {overview.recent_approved_payments.map((pay) => (
                        <div
                          key={pay.id}
                          className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[#202522]">
                              {pay.member_display_name}
                            </p>
                            <p className="truncate text-xs text-[#59615B]">
                              {pay.subscription_name_snapshot} ·{' '}
                              {pay.reviewed_at ? formatRelativeTime(pay.reviewed_at) : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <StatusBadge status="paid" />
                            <span className="text-sm font-semibold tabular-nums text-[#26845B]">
                              {formatINR(Number(pay.amount))}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </ContentSection>

                {/* Recent Group Activity */}
                <ContentSection
                  title="Recent group activity"
                  description="Audited events across subscriptions, billing, payments, and exports."
                  actions={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/admin/activity')}
                    >
                      Full audit log
                    </Button>
                  }
                >
                  {overview.recent_activity.length === 0 ? (
                    <EmptyState
                      icon={<Lock className="h-5 w-5" />}
                      title="No activity recorded yet"
                      description="Actions taken in this group will appear in the audit log."
                    />
                  ) : (
                    <div className="divide-y divide-[#E8EBE7]">
                      {overview.recent_activity.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#202522]">
                              {formatActionLabel(ev.action)}
                            </p>
                            <p className="text-xs text-[#59615B]">
                              {formatActorLabel(ev.action, ev.actor_name)} ·{' '}
                              {formatTargetLabel(ev.target_type)}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs text-[#59615B]">
                            {formatRelativeTime(ev.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </ContentSection>
              </div>
            </>
          ) : null}
        </>
      )}

      <GenerateBillingCycleModal
        open={genCycleOpen}
        onClose={() => setGenCycleOpen(false)}
        groupId={selectedGroup?.id}
        subscriptions={subscriptions}
        onGenerated={() => void loadOverview()}
      />
    </div>
  );
};
