import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
    <div className="space-y-section">
      <PageHeading
        title="Overview"
        description="Real-time group billing, verified manual-UPI collections, and recent activity."
        actions={
          canManage ? (
            <Button
              variant="tertiary"
              size="sm"
              onClick={() => navigate('/admin/reports')}
              leftIcon={<span className="material-symbols-outlined text-[18px]" aria-hidden="true">table_chart</span>}
            >
              <span className="text-label-lg font-label">Reports & CSV</span>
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
          <div className="flex flex-wrap gap-gutter-sm">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/admin/members')}
              leftIcon={<span className="material-symbols-outlined text-[18px]" aria-hidden="true">group_add</span>}
            >
              <span className="text-label-lg font-label">Manage members</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/admin/subscriptions')}
              leftIcon={<span className="material-symbols-outlined text-[18px]" aria-hidden="true">autorenew</span>}
            >
              <span className="text-label-lg font-label">Manage subscriptions</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setGenCycleOpen(true)}
              leftIcon={<span className="material-symbols-outlined text-[18px]" aria-hidden="true">calendar_month</span>}
            >
              <span className="text-label-lg font-label">Generate billing cycle</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/admin/reminders')}
              leftIcon={<span className="material-symbols-outlined text-[18px]" aria-hidden="true">notifications</span>}
            >
              <span className="text-label-lg font-label">Send reminder</span>
            </Button>
          </div>

          {loading ? (
            <LoadingSkeleton variant="cards" rows={4} />
          ) : overview ? (
            <>
              {/* Financial Summary Grid */}
              <section aria-label="Financial summary" className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md">
                <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg">
                  <p className="text-label-md font-label text-on-surface-variant">Expected</p>
                  <p className="text-display-lg font-display text-on-surface tabular-nums money mt-gutter-xs">
                    {formatINR(expected)}
                  </p>
                  <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs">Active billing obligations</p>
                </article>
                <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg">
                  <p className="text-label-md font-label text-on-surface-variant">Collected</p>
                  <p className="text-display-lg font-display text-on-success-container tabular-nums money mt-gutter-xs">
                    {formatINR(collected)}
                  </p>
                  <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs">Admin-confirmed UPI</p>
                </article>
                <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg">
                  <p className="text-label-md font-label text-on-surface-variant">Pending</p>
                  <p className="text-display-lg font-display text-on-warning-container tabular-nums money mt-gutter-xs">
                    {formatINR(pending)}
                  </p>
                  <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs">
                    {overview.pending_obligations.length} open{' '}
                    {overview.pending_obligations.length === 1 ? 'obligation' : 'obligations'}
                  </p>
                </article>
                <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg">
                  <p className="text-label-md font-label text-on-surface-variant">Overdue</p>
                  <p
                    className={`text-display-lg font-display tabular-nums money mt-gutter-xs ${
                      overdue > 0 ? 'text-on-danger-container' : 'text-on-surface'
                    }`}
                  >
                    {formatINR(overdue)}
                  </p>
                  <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs">Past due date</p>
                </article>
              </section>

              {/* Collection Progress */}
              <ContentSection
                title="Collection progress"
                description={`${completionPct}% of expected billing collected across ${selectedGroup.name}.`}
              >
                <div className="space-y-gutter-sm">
                  <div className="flex items-center justify-between text-body-sm font-body text-on-surface-variant">
                    <span className="tabular-nums money">
                      {formatINR(collected)} of {formatINR(expected)} collected
                    </span>
                    <span className="text-label-lg font-label text-on-surface tabular-nums money">
                      {completionPct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-surface-container-high">
                    <div
                      className="h-full rounded-full bg-success transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, completionPct))}%` }}
                    />
                  </div>
                </div>
              </ContentSection>

              {/* Monthly Collection Chart */}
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
                          tick={{ fontSize: 12, fill: 'var(--color-on-surface-variant)' }}
                          axisLine={{ stroke: 'var(--color-outline-variant)' }}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 12, fill: 'var(--color-on-surface-variant)' }}
                          axisLine={false}
                          tickLine={false}
                          width={52}
                        />
                        <RechartsTooltip
                          formatter={(value) => formatINR(Number(value ?? 0))}
                          contentStyle={{
                            borderRadius: 'var(--radius-md)',
                            border: '1px solid var(--color-outline-variant)',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="Collected" fill="var(--color-success)" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Pending" fill="var(--color-warning)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ContentSection>
              )}

              <div className="grid gap-gutter-lg lg:grid-cols-2">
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
                      <span className="text-label-lg font-label">View ledger</span>
                    </Button>
                  }
                >
                  {overview.pending_obligations.length === 0 ? (
                    <EmptyState
                      icon={<span className="material-symbols-outlined text-[24px] text-on-success-container" aria-hidden="true">check_circle</span>}
                      title="All caught up"
                      description="No pending or overdue obligations in this group."
                    />
                  ) : (
                    <div className="divide-y divide-outline-variant">
                      {overview.pending_obligations.map((ob) => (
                        <div
                          key={ob.id}
                          className="flex items-center justify-between gap-gutter-md py-gutter-md first:pt-0 last:pb-0"
                        >
                          <div className="flex items-center gap-gutter-md min-w-0">
                            <Avatar name={ob.member_display_name} size="sm" />
                            <div className="min-w-0">
                              <p className="text-body-md font-body text-on-surface truncate">
                                {ob.member_display_name}
                              </p>
                              <p className="text-body-sm font-body text-on-surface-variant truncate">
                                {ob.subscription_name_snapshot} · Due {formatMonthDay(ob.due_date)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-gutter-sm shrink-0">
                            <StatusBadge status={ob.status} />
                            <span className="text-body-md font-body text-on-surface tabular-nums money">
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
                      icon={<span className="material-symbols-outlined text-[24px] text-on-surface-variant" aria-hidden="true">event</span>}
                      title="No upcoming deadlines"
                      description="Generate a billing cycle to create upcoming due dates."
                    />
                  ) : (
                    <div className="divide-y divide-outline-variant">
                      {overview.upcoming_due_dates.map((item) => (
                        <div
                          key={item.due_date}
                          className="flex items-center justify-between gap-gutter-md py-gutter-md first:pt-0 last:pb-0"
                        >
                          <div>
                            <p className="text-body-md font-body text-on-surface">
                              {formatShortDate(item.due_date)}
                            </p>
                            <p className="text-body-sm font-body text-on-surface-variant">
                              {item.obligation_count}{' '}
                              {item.obligation_count === 1 ? 'obligation' : 'obligations'} due
                            </p>
                          </div>
                          <span className="text-body-md font-body text-on-surface tabular-nums money">
                            {formatINR(Number(item.total_amount))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </ContentSection>
              </div>

              <div className="grid gap-gutter-lg lg:grid-cols-2">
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
                      <span className="text-label-lg font-label">Review queue</span>
                    </Button>
                  }
                >
                  {overview.recent_approved_payments.length === 0 ? (
                    <EmptyState
                      title="No confirmed payments yet"
                      description="Approved manual-UPI submissions will appear here."
                    />
                  ) : (
                    <div className="divide-y divide-outline-variant">
                      {overview.recent_approved_payments.map((pay) => (
                        <div
                          key={pay.id}
                          className="flex items-center justify-between gap-gutter-md py-gutter-md first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="text-body-md font-body text-on-surface truncate">
                              {pay.member_display_name}
                            </p>
                            <p className="text-body-sm font-body text-on-surface-variant truncate">
                              {pay.subscription_name_snapshot} ·{' '}
                              {pay.reviewed_at ? formatRelativeTime(pay.reviewed_at) : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-gutter-sm shrink-0">
                            <StatusBadge status="paid" />
                            <span className="text-body-md font-body text-on-success-container tabular-nums money">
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
                      <span className="text-label-lg font-label">Full audit log</span>
                    </Button>
                  }
                >
                  {overview.recent_activity.length === 0 ? (
                    <EmptyState
                      icon={<span className="material-symbols-outlined text-[24px] text-on-surface-variant" aria-hidden="true">history</span>}
                      title="No activity recorded yet"
                      description="Actions taken in this group will appear in the audit log."
                    />
                  ) : (
                    <div className="divide-y divide-outline-variant">
                      {overview.recent_activity.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-start justify-between gap-gutter-md py-gutter-md first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="text-body-md font-body text-on-surface">
                              {formatActionLabel(ev.action)}
                            </p>
                            <p className="text-body-sm font-body text-on-surface-variant">
                              {formatActorLabel(ev.action, ev.actor_name)} ·{' '}
                              {formatTargetLabel(ev.target_type)}
                            </p>
                          </div>
                          <span className="shrink-0 text-body-sm font-body text-on-surface-variant">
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