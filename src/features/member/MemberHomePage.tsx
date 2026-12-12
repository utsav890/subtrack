import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ArrowRight, Bell, Clock, PlusCircle } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  apiClient,
  ApiError,
  type ApiBillingObligation,
  type ApiGroupMember,
  type ApiNetBalanceTransfer,
  type ApiNotification,
  type ApiPaymentSubmission,
  type ApiSubscription,
} from '../../services/apiClient';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { SubscriptionIdentity } from '../../components/ui/SubscriptionIdentity';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/FormControls';
import { formatINR, formatMonthDay, formatRelativeTime, formatShortDate } from '../../utils/format';
import { ManualUpiPaymentModal } from './modals/ManualUpiPaymentModal';
import { SubscriptionFormModal } from '../admin/modals/SubscriptionFormModal';

export const MemberHomePage: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { user, selectedGroup, refreshGroups, setSelectedGroupId } = useAuth();

  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupCurrency, setNewGroupCurrency] = useState('INR');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [createGroupError, setCreateGroupError] = useState<string | null>(null);

  const [obligations, setObligations] = useState<ApiBillingObligation[]>([]);
  const [subscriptions, setSubscriptions] = useState<ApiSubscription[]>([]);
  const [submissions, setSubmissions] = useState<ApiPaymentSubmission[]>([]);
  const [notifications, setNotifications] = useState<ApiNotification[]>([]);
  const [netTransfers, setNetTransfers] = useState<ApiNetBalanceTransfer[]>([]);
  const [groupMembers, setGroupMembers] = useState<ApiGroupMember[]>([]);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payingObligation, setPayingObligation] = useState<ApiBillingObligation | null>(null);

  const isViewer = selectedGroup?.my_role === 'viewer';

  const loadMemberData = useCallback(async () => {
    if (!selectedGroup || isViewer) {
      setObligations([]);
      setSubscriptions([]);
      setSubmissions([]);
      setNotifications([]);
      setNetTransfers([]);
      setGroupMembers([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [obs, subs, subsPay, notifs, netBal, members] = await Promise.all([
        apiClient.listMyBillingObligations(selectedGroup.id),
        apiClient.listMySubscriptions(selectedGroup.id),
        apiClient.listMyPaymentSubmissions(selectedGroup.id),
        apiClient.listMyNotifications(selectedGroup.id),
        apiClient.getNetBalances(selectedGroup.id),
        apiClient.listGroupMembers(selectedGroup.id),
      ]);
      setObligations(obs);
      setSubscriptions(subs);
      setSubmissions(subsPay);
      setNotifications(notifs.notifications.slice(0, 3));
      setNetTransfers(netBal.transfers);
      setGroupMembers(members);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load your billing details.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, isViewer]);

  useEffect(() => {
    loadMemberData();
  }, [loadMemberData]);

  const openObligations = useMemo(
    () => obligations.filter((o) => o.status === 'pending' || o.status === 'overdue'),
    [obligations]
  );

  const outstandingBalance = useMemo(
    () => openObligations.reduce((sum, o) => sum + Number(o.amount), 0),
    [openObligations]
  );

  const latestSubmissionByObligation = useMemo(() => {
    const map = new Map<string, ApiPaymentSubmission>();
    for (const s of submissions) {
      if (!map.has(s.obligation_id)) {
        map.set(s.obligation_id, s);
      }
    }
    return map;
  }, [submissions]);

  const nextDue = openObligations[0] || null;
  const nextDueSubmission = nextDue ? latestSubmissionByObligation.get(nextDue.id) : undefined;
  const nextDuePendingVerification = nextDueSubmission?.status === 'pending_verification';

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-[#202522] font-display">
            Hi, {user?.display_name || 'there'}
          </h1>
          <p className="text-sm text-[#59615B] mt-0.5">
            Here is your shared subscription and expense summary for {selectedGroup?.name || 'your group'}.
          </p>
        </div>
        {selectedGroup && !isViewer && selectedGroup.allow_member_expenses && (
          <Button
            size="sm"
            leftIcon={<PlusCircle className="h-4 w-4" />}
            onClick={() => setAddExpenseOpen(true)}
          >
            + Add Expense
          </Button>
        )}
      </div>

      {!selectedGroup && (
        <StateBanner
          variant="info"
          title="Create your first group"
          description="Create a group to become its Admin, invite friends, track shared subscriptions, and split expenses."
          actionLabel="+ Create group"
          onAction={() => {
            setCreateGroupError(null);
            setCreateGroupOpen(true);
          }}
        />
      )}

      {isViewer && (
        <StateBanner
          variant="info"
          title="Viewer access"
          description="Viewers do not have individual billing obligations or balances."
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load obligations"
          description={error}
          actionLabel="Retry"
          onAction={loadMemberData}
        />
      )}

      {/* Who owes whom Net Balances + Add Expense */}
      {!isViewer && selectedGroup && (
        <ContentSection
          title="Who owes whom"
          description="Simplified net balances across recurring plans and one-time expenses."
          actions={
            selectedGroup.allow_member_expenses && (
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<PlusCircle className="h-4 w-4" />}
                onClick={() => setAddExpenseOpen(true)}
              >
                + Add Expense
              </Button>
            )
          }
        >
          {netTransfers.length === 0 ? (
            <p className="text-xs text-[#59615B]">
              All balances are settled across {selectedGroup.name}.
            </p>
          ) : (
            <div className="divide-y divide-[#E8EBE7]">
              {netTransfers.map((t, idx) => (
                <div
                  key={`${t.from_user_id}-${t.to_user_id}-${idx}`}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-sm"
                >
                  <span className="text-[#202522]">
                    <span className="font-medium">{t.from_name}</span> owes{' '}
                    <span className="font-medium">{t.to_name}</span>
                  </span>
                  <span className="font-semibold tabular-nums text-[#202522]">
                    {formatINR(Number(t.amount))}
                  </span>
                </div>
              ))}
            </div>
          )}
        </ContentSection>
      )}

      {/* Real Outstanding Balance & Manual UPI Action */}
      {!isViewer && (
        <section className="rounded-xl border border-[#E8EBE7] bg-[#F6F7F5] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#59615B] uppercase tracking-wider">
                Outstanding balance
              </p>
              <div className="flex items-baseline gap-3 mt-1.5 flex-wrap">
                <span className="text-3xl sm:text-4xl font-semibold text-[#202522] money font-display">
                  {formatINR(outstandingBalance)}
                </span>
                {nextDue && (
                  <span
                    className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${
                      nextDue.status === 'overdue'
                        ? 'text-[#D75C54] bg-[#FBECEB] border-[#F2C7C4]'
                        : 'text-[#A87518] bg-[#FDF6E7] border-[#F3DFB4]'
                    }`}
                  >
                    {nextDue.status === 'overdue' ? 'Overdue · ' : 'Due '}
                    {formatMonthDay(nextDue.due_date)}
                  </span>
                )}
              </div>
              <p className="text-sm text-[#59615B] mt-2">
                {outstandingBalance > 0
                  ? nextDuePendingVerification
                    ? 'Payment pending verification by your group organizer.'
                    : `${openObligations.length} open ${
                        openObligations.length === 1 ? 'obligation' : 'obligations'
                      } ready to pay via UPI.`
                  : 'You’re all caught up. Nothing to pay right now.'}
              </p>
              {nextDueSubmission?.status === 'rejected' && nextDueSubmission.rejection_reason && (
                <p className="text-xs text-[#D75C54] mt-1.5">
                  Previous submission rejected: {nextDueSubmission.rejection_reason}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              {nextDue ? (
                nextDuePendingVerification ? (
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-[#A87518] bg-[#FDF6E7] border border-[#F3DFB4] px-3.5 py-2 rounded-lg">
                    <Clock className="h-4 w-4" />
                    <span>Payment pending verification</span>
                  </div>
                ) : (
                  <Button
                    size="lg"
                    onClick={() => setPayingObligation(nextDue)}
                    className="w-full sm:w-auto"
                  >
                    Pay via UPI
                  </Button>
                )
              ) : (
                <div className="inline-flex items-center gap-2 text-sm font-medium text-[#1C6444] bg-[#E6F1E9] border border-[#C8E2D0] px-4 py-2 rounded-lg">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>All caught up</span>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Real Subscriptions & Real Billing Obligations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ContentSection
          title="My subscriptions"
          actions={
            <Link
              to="/member/subscriptions"
              className="text-xs font-medium text-[#253D32] hover:underline inline-flex items-center gap-1"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          }
          noPadding
        >
          {subscriptions.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="No assigned subscriptions"
                description="Plans assigned to you in this group will appear here."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E8EBE7]">
              {subscriptions.map((sub) => {
                const share = Number(sub.assignments[0]?.contribution_amount ?? 0);
                return (
                  <div
                    key={sub.id}
                    className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <SubscriptionIdentity
                      name={sub.name}
                      provider={sub.provider}
                      subtitle={`Next renewal ${formatMonthDay(sub.next_renewal_date)}`}
                    />
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold text-[#202522] money">
                        {formatINR(share)}
                      </p>
                      <StatusBadge status={sub.status} showIcon={false} className="mt-1" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ContentSection>

        <ContentSection
          title="Billing obligations"
          description="Your generated shares"
          noPadding
        >
          {obligations.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<CheckCircle2 className="h-5 w-5 text-[#26845B]" />}
                title="You’re all caught up"
                description="Nothing to pay right now."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E8EBE7]">
              {obligations.map((ob) => {
                const sub = latestSubmissionByObligation.get(ob.id);
                const isOpen = ob.status === 'pending' || ob.status === 'overdue';
                const isPendingReview = isOpen && sub?.status === 'pending_verification';

                return (
                  <div
                    key={ob.id}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#202522]">
                        {ob.subscription_name_snapshot}
                      </p>
                      <p className="text-xs text-[#59615B]">
                        Due {formatMonthDay(ob.due_date)}
                        {ob.status_reason ? ` · ${ob.status_reason}` : ''}
                        {sub?.receipt_number ? ` · Receipt ${sub.receipt_number}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2.5">
                      <StatusBadge
                        status={isPendingReview ? 'pending_verification' : ob.status}
                      />
                      <span className="text-sm font-semibold text-[#202522] money">
                        {formatINR(Number(ob.amount))}
                      </span>
                      {isOpen && !isPendingReview && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setPayingObligation(ob)}
                        >
                          Pay via UPI
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ContentSection>
      </div>

      {/* Real Payment Submissions & Demo Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ContentSection
          title="Recent payment submissions"
          actions={
            <Link
              to="/member/payments"
              className="text-xs font-medium text-[#253D32] hover:underline inline-flex items-center gap-1"
            >
              All payments <ArrowRight className="h-3 w-3" />
            </Link>
          }
          noPadding
        >
          {submissions.length === 0 ? (
            <div className="p-5">
              <EmptyState
                title="No payment submissions yet"
                description="Your manual UPI submissions and receipts will appear here."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E8EBE7]">
              {submissions.slice(0, 3).map((s) => (
                <div
                  key={s.id}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#202522] truncate">
                      {s.subscription_name_snapshot}
                    </p>
                    <p className="text-xs text-[#59615B] truncate">
                      {s.receipt_number
                        ? `Receipt ${s.receipt_number}`
                        : s.rejection_reason
                        ? `Rejected: ${s.rejection_reason}`
                        : s.upi_reference
                        ? `UTR ${s.upi_reference}`
                        : formatShortDate(s.submitted_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <StatusBadge status={s.status} />
                    <span className="text-sm font-semibold text-[#202522] money">
                      {formatINR(Number(s.amount))}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ContentSection>

        <ContentSection
          title="Notifications"
          description="In-app reminders"
          actions={
            <Link
              to="/member/notifications"
              className="text-xs font-medium text-[#253D32] hover:underline inline-flex items-center gap-1"
            >
              All alerts <ArrowRight className="h-3 w-3" />
            </Link>
          }
          noPadding
        >
          {notifications.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Bell className="h-5 w-5" />}
                title="No notifications"
                description="In-app reminders will appear here."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#E8EBE7]">
              {notifications.map((n) => (
                <div key={n.id} className="px-4 sm:px-5 py-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#202522] flex items-center gap-2">
                      {n.read_at === null && (
                        <span className="h-2 w-2 rounded-full bg-[#253D32] shrink-0" />
                      )}
                      <span className="truncate">{n.title}</span>
                    </p>
                    <p className="text-xs text-[#59615B] mt-0.5">{n.body}</p>
                  </div>
                  <span className="text-xs text-[#59615B] whitespace-nowrap shrink-0">
                    {formatRelativeTime(n.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </ContentSection>
      </div>

      {selectedGroup && (
        <>
          <ManualUpiPaymentModal
            open={Boolean(payingObligation)}
            onClose={() => setPayingObligation(null)}
            groupId={selectedGroup.id}
            obligation={payingObligation}
            onSubmitted={loadMemberData}
          />
          <SubscriptionFormModal
            open={addExpenseOpen}
            onClose={() => setAddExpenseOpen(false)}
            groupId={selectedGroup.id}
            members={groupMembers}
            defaultExpenseType="one_time"
            allowRecurring={false}
            onSaved={loadMemberData}
          />
        </>
      )}

      <Modal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        title="Create your first group"
        description="You will automatically become the Admin of this group."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateGroupOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="member-create-group-form" loading={creatingGroup}>
              Create group
            </Button>
          </>
        }
      >
        <form
          id="member-create-group-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newGroupName.trim()) {
              setCreateGroupError('Group name is required.');
              return;
            }
            setCreateGroupError(null);
            setCreatingGroup(true);
            try {
              const created = await apiClient.createGroup({
                name: newGroupName.trim(),
                currency: newGroupCurrency.trim().toUpperCase() || 'INR',
              });
              await refreshGroups();
              setSelectedGroupId(created.id);
              setCreateGroupOpen(false);
              setNewGroupName('');
              showToast({ variant: 'success', title: `Group "${created.name}" created` });
              navigate('/admin/overview');
            } catch (err) {
              setCreateGroupError(err instanceof ApiError ? err.message : 'Unable to create group.');
            } finally {
              setCreatingGroup(false);
            }
          }}
          className="space-y-4"
        >
          {createGroupError && (
            <StateBanner variant="error" title="Could not create group" description={createGroupError} />
          )}
          <Input
            label="Group name"
            required
            placeholder="e.g. Weekend Crew"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
          />
          <Input
            label="Currency"
            maxLength={3}
            value={newGroupCurrency}
            onChange={(e) => setNewGroupCurrency(e.target.value.toUpperCase())}
          />
        </form>
      </Modal>
    </div>
  );
};
