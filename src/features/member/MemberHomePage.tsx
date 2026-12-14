import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  apiClient,
  ApiError,
  type ApiBillingObligation,
  type ApiGroupMember,
  type ApiNetBalanceTransfer,
  type ApiPaymentSubmission,
  type ApiSubscription,
} from '../../services/apiClient';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/FormControls';
import { ContentSection } from '../../components/layout/ContentSection';
import { formatINR, formatMonthDay, formatRelativeTime } from '../../utils/format';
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
      setNetTransfers([]);
      setGroupMembers([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [obs, subs, subsPay, netBal, members] = await Promise.all([
        apiClient.listMyBillingObligations(selectedGroup.id),
        apiClient.listMySubscriptions(selectedGroup.id),
        apiClient.listMyPaymentSubmissions(selectedGroup.id),
        apiClient.getNetBalances(selectedGroup.id),
        apiClient.listGroupMembers(selectedGroup.id),
      ]);
      setObligations(obs);
      setSubscriptions(subs);
      setSubmissions(subsPay);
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

  const totalYouOwe = useMemo(
    () => netTransfers
      .filter((t) => t.from_user_id === user?.id)
      .reduce((sum, t) => sum + Number(t.amount), 0),
    [netTransfers, user?.id]
  );

  const totalOwedToYou = useMemo(
    () => netTransfers
      .filter((t) => t.to_user_id === user?.id)
      .reduce((sum, t) => sum + Number(t.amount), 0),
    [netTransfers, user?.id]
  );

  if (loading) {
    return (
      <div className="space-y-6">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="space-y-section">
      {/* Page Header */}
      <header className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <p className="text-label-md font-label text-on-surface-variant mb-gutter-xs">
            December 2026 overview
          </p>
          <h1 className="text-headline-lg font-headline text-on-surface">
            Good morning, {user?.display_name || 'there'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          {selectedGroup && !isViewer && selectedGroup.allow_member_expenses && (
            <Button
              variant="tertiary"
              size="md"
              leftIcon={<span className="material-symbols-outlined text-[18px]" aria-hidden="true">autorenew</span>}
              onClick={() => setAddExpenseOpen(true)}
            >
              <span className="text-label-lg font-label">Add subscription</span>
            </Button>
          )}
          <Button
            variant="primary"
            size="md"
            leftIcon={<span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>}
            onClick={() => setAddExpenseOpen(true)}
          >
            <span className="text-label-lg font-label">Create expense</span>
          </Button>
        </div>
      </header>

      {/* Empty state - no group selected */}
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

      {/* Financial Summary Grid */}
      <section aria-label="Financial summary" className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
        <article className="h-full bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="text-label-md font-label text-on-surface-variant">Your monthly commitments</h2>
            <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">calendar_month</span>
          </header>
          <div>
            <p className="text-display-lg font-display text-on-surface tabular-nums money">
              {formatINR(outstandingBalance || 0)}
            </p>
            <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs">
              Your share across {subscriptions.length} active plans
            </p>
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="text-label-md font-label text-on-surface-variant">Pending payments you owe</h2>
            <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-warning-container text-on-warning-container">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">schedule</span>
              <span className="text-label-md font-label">{openObligations.length} due</span>
            </span>
          </header>
          <div className="flex items-end justify-between gap-gutter-sm">
            <div>
              <p className="text-display-lg font-display text-on-surface tabular-nums money">
                {formatINR(totalYouOwe)}
              </p>
              <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs">
                To {netTransfers.filter(t => t.from_user_id === user?.id).map(t => t.to_name).join(' & ') || '—'}
              </p>
            </div>
            {outstandingBalance > 0 && !nextDuePendingVerification && (
              <Button variant="secondary" size="md" className="shrink-0">
                <span className="text-label-lg font-label">Settle now</span>
              </Button>
            )}
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="text-label-md font-label text-on-surface-variant">Owed to you</h2>
            <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm bg-success-container text-on-success-container">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">arrow_downward</span>
              <span className="text-label-md font-label">{netTransfers.filter(t => t.to_user_id === user?.id).length} friends</span>
            </span>
          </header>
          <div className="flex items-end justify-between gap-gutter-sm">
            <div>
              <p className="text-display-lg font-display text-on-surface tabular-nums money">
                {formatINR(totalOwedToYou)}
              </p>
              <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs">
                {netTransfers.filter(t => t.to_user_id === user?.id).length > 0
                  ? `₹${netTransfers.filter(t => t.to_user_id === user?.id).reduce((sum, t) => sum + Number(t.amount), 0)} overdue from {netTransfers.filter(t => t.to_user_id === user?.id).map(t => t.from_name).join(', ')}`
                  : 'No overdue amounts'}
              </p>
            </div>
            <Button variant="tertiary" size="md" className="shrink-0">
              <span className="text-label-lg font-label">Remind</span>
            </Button>
          </div>
        </article>
      </section>

      {/* Next Due Obligation with Rejection Reason */}
      {!isViewer && (
        <section className="rounded-xl border border-outline-variant bg-surface-container-low p-gutter-lg">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
            <div>
              <p className="text-label-md font-label text-on-surface-variant uppercase tracking-wider">
                Next payment due
              </p>
              <div className="flex items-baseline gap-gutter-md mt-gutter-sm flex-wrap">
                {nextDue ? (
                  <div>
                    <span className="text-3xl sm:text-4xl font-semibold text-on-surface money font-display">
                      {formatINR(Number(nextDue.amount))}
                    </span>
                    <span
                      className={`text-label-lg font-label px-gutter-md py-gutter-xs rounded-full border ${
                        nextDue.status === 'overdue'
                          ? 'text-text-danger bg-danger-container border-danger'
                          : 'text-text-warning bg-warning-container border-warning'
                      }`}
                    >
                      {nextDue.status === 'overdue' ? 'Overdue · ' : 'Due '}
                      {formatMonthDay(nextDue.due_date)}
                    </span>
                  </div>
                ) : null}
                {!nextDue && (
                  <span className="text-3xl sm:text-4xl font-semibold text-on-success-container money font-display">
                    {formatINR(0)}
                  </span>
                )}
              </div>
              {nextDue ? (
                <p className="text-body-sm font-body text-on-surface-variant mt-gutter-sm">
                  {nextDue.subscription_name_snapshot} · {nextDue.status_reason || 'Pending payment'}
                </p>
              ) : (
                <p className="text-body-sm font-body text-on-success-container mt-gutter-sm">
                  You're all caught up. Nothing to pay right now.
                </p>
              )}
              {nextDue && nextDueSubmission?.status === 'rejected' && nextDueSubmission.rejection_reason && (
                <p className="text-body-sm font-body text-text-danger mt-gutter-sm">
                  Previous submission rejected: {nextDueSubmission.rejection_reason}
                </p>
              )}
            </div>

            <div className="flex items-center gap-gutter-sm shrink-0">
              {nextDue ? (
                nextDuePendingVerification ? (
                  <div className="inline-flex items-center gap-gutter-sm text-label-lg font-label text-text-warning bg-warning-container border border-warning px-gutter-lg py-gutter-md rounded-xl">
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">schedule</span>
                    <span>Payment pending verification</span>
                  </div>
                ) : (
                  <Button
                    size="lg"
                    onClick={() => setPayingObligation(nextDue)}
                    className="w-full sm:w-auto"
                  >
                    <span className="text-label-lg font-label">Pay via UPI</span>
                  </Button>
                )
              ) : (
                <div className="inline-flex items-center gap-gutter-sm text-label-lg font-label text-on-success-container bg-success-container border border-success px-gutter-lg py-gutter-md rounded-xl">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">check_circle</span>
                  <span>You're all caught up. Nothing to pay right now.</span>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Two-Column Workspace: Upcoming Renewals & Outstanding Splits */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Upcoming Renewals (7 cols) */}
        <section className="lg:col-span-7 flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="text-title-lg font-title text-on-surface">Upcoming renewals</h2>
            <Link to="/member/subscriptions" className="text-label-lg font-label text-on-surface-variant hover:text-on-surface">
              View all {subscriptions.length}
            </Link>
          </div>

          {subscriptions.length === 0 ? (
            <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md">
              <EmptyState
                title="No subscriptions yet"
                description="Plans assigned to you will appear here."
              />
            </div>
          ) : (
            <div className="bg-surface-container-lowest border border-outline-variant rounded-md divide-y divide-outline-variant">
              {subscriptions.map((sub) => {
                const share = Number(sub.assignments[0]?.contribution_amount ?? 0);
                const mySubmission = latestSubmissionByObligation.get(
                  obligations.find(o => o.subscription_name_snapshot === sub.name && o.subscription_id === sub.id)?.id || ''
                );
                const isPaid = mySubmission?.status === 'approved';

                return (
                  <Link
                    key={sub.id}
                    to="/member/subscriptions"
                    className="flex items-center justify-between gap-gutter-md p-gutter-md hover:bg-surface-container-low transition-colors duration-state-change"
                  >
                    <div className="flex items-center gap-gutter-md min-w-0">
                      <div className="w-10 h-10 rounded bg-surface-container flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[20px] text-on-surface" aria-hidden="true">
                          {sub.category === 'streaming' ? 'play_circle' :
                           sub.category === 'utilities' ? 'bolt' :
                           sub.category === 'rent' ? 'home' :
                           sub.category === 'food_groceries' ? 'restaurant' :
                           sub.category === 'travel' ? 'flight' : 'subscriptions'}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-title-md font-title text-on-surface">{sub.name}</p>
                        <p className="text-body-sm font-body text-on-surface-variant tabular-nums">
                          Renews {formatMonthDay(sub.next_renewal_date)} · {sub.assignments.length} of {sub.assignments.length} paid
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-gutter-md shrink-0">
                      <StatusBadge
                        status={isPaid ? 'paid' : sub.status === 'active' ? 'pending' : 'pending'}
                      />
                      <div className="text-right w-20">
                        <p className="text-title-md font-title text-on-surface tabular-nums money">
                          {formatINR(share)}
                        </p>
                        <p className="text-label-md font-label text-on-surface-variant tabular-nums">
                          of {formatINR(Number(sub.price_amount))}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Outstanding Expense Splits (5 cols) */}
        <section className="lg:col-span-5 flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="text-title-lg font-title text-on-surface">Outstanding splits</h2>
            <Link to="/member/splits" className="text-label-lg font-label text-on-surface-variant hover:text-on-surface">
              All splits
            </Link>
          </div>

          {netTransfers.length === 0 ? (
            <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md">
              <EmptyState
                title="No outstanding splits"
                description="All balances are settled."
              />
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {netTransfers.map((t, idx) => (
                <article
                  key={`${t.from_user_id}-${t.to_user_id}-${idx}`}
                  className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-md"
                >
                  <header className="flex items-start justify-between gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm min-w-0">
                      <img
                        src={`https://ui-avatars.com/api/?name=${encodeURIComponent(t.to_name)}&background=253D32&color=fff&size=36`}
                        alt={t.to_name}
                        className="w-9 h-9 rounded-full object-cover border border-outline-variant shrink-0"
                      />
                      <div className="min-w-0">
                        <h3 className="text-title-md font-title text-on-surface">
                          {t.from_user_id === user?.id ? 'You paid' : `${t.from_name} paid`}
                        </h3>
                        <p className="text-body-sm font-body text-on-surface-variant">
                          {formatINR(Number(t.amount))} · Split
                        </p>
                      </div>
                    </div>
                    <span className="text-title-md font-title text-on-surface tabular-nums shrink-0">
                      {formatINR(Number(t.amount))}
                    </span>
                  </header>
                  <footer className="flex items-center justify-between pt-gutter-sm border-t border-outline-variant">
                    <span className="text-label-md font-label text-on-warning-container bg-warning-container px-gutter-sm py-gutter-xs rounded-sm">
                      {t.from_user_id === user?.id ? 'You owe' : 'Owes you'}
                    </span>
                    <Button variant="secondary" size="md">
                      <span className="text-label-lg font-label">
                        {t.from_user_id === user?.id ? `Pay ${formatINR(Number(t.amount))}` : `Remind ${t.from_name}`}
                      </span>
                    </Button>
                  </footer>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Billing Obligations */}
      {!isViewer && openObligations.length > 0 && (
        <ContentSection
          title="Billing obligations"
          description="Your generated shares"
          noPadding
        >
          <div className="divide-y divide-outline-variant">
            {openObligations.map((ob) => {
              const sub = latestSubmissionByObligation.get(ob.id);
              const isPendingReview = sub?.status === 'pending_verification';

              return (
                <div
                  key={ob.id}
                  className="px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
                >
                  <div>
                    <p className="text-body-md font-body text-on-surface">
                      {ob.subscription_name_snapshot}
                    </p>
                    <p className="text-body-sm font-body text-on-surface-variant">
                      Due {formatMonthDay(ob.due_date)}
                      {ob.status_reason ? ` · ${ob.status_reason}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-gutter-sm">
                    <StatusBadge
                      status={isPendingReview ? 'pending_verification' : ob.status}
                    />
                    <span className="text-body-md font-body text-on-surface tabular-nums money">
                      {formatINR(Number(ob.amount))}
                    </span>
                    {!isPendingReview && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setPayingObligation(ob)}
                      >
                        <span className="text-label-lg font-label">Pay via UPI</span>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </ContentSection>
      )}

      {/* Recent Activity */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="text-title-lg font-title text-on-surface">Recent activity</h2>
          <Link to="/member/payments" className="text-label-lg font-label text-on-surface-variant hover:text-on-surface">
            All transactions
          </Link>
        </div>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md divide-y divide-outline-variant">
          {submissions.slice(0, 5).map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <div className="flex items-center gap-gutter-md min-w-0">
                <img
                  src={`https://ui-avatars.com/api/?name=${encodeURIComponent(s.member_display_name)}&background=253D32&color=fff&size=36`}
                  alt={s.member_display_name}
                  className="w-9 h-9 rounded-full object-cover border border-outline-variant shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-body-md font-body text-on-surface">
                    {s.member_display_name} paid for <span className="font-medium">{s.subscription_name_snapshot}</span>
                  </p>
                  <p className="text-body-sm font-body text-on-surface-variant tabular-nums">
                    {formatRelativeTime(s.submitted_at)} · UPI Ref {s.upi_reference || '—'}
                  </p>
                </div>
              </div>
              <span className="text-title-md font-title text-on-success-container tabular-nums shrink-0">
                +{formatINR(Number(s.amount))}
              </span>
            </div>
          ))}
          {submissions.length === 0 && (
            <div className="px-gutter-lg py-gutter-md text-center text-on-surface-variant">
              No recent activity yet.
            </div>
          )}
        </div>
      </section>

      {/* Modals */}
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