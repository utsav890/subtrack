import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { memberListItemVariants, StaggerGroup } from '../../components/ui/Motion';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/FormControls';
import { Modal } from '../../components/ui/Modal';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatCurrency, formatShortDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import { Plus, RefreshCw, XCircle, Wallet, CalendarClock, Users } from 'lucide-react';
import { IllustrationBadge, PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { FinIllustration } from '../../components/illustrations/FinIllustrations';

interface Subscription {
  id: string;
  groupId: string;
  group?: { id: string; name: string };
  name: string;
  amount: number;
  amountPaise?: number;
  currency: string;
  billingCycle: string;
  nextRenewalDate: string;
  isActive: boolean;
  ownerMemberId?: string | null;
  ownerMember?: { id: string; name: string } | null;
  members?: Array<{ id?: string; memberId?: string; member?: { id: string; name: string } }>;
  billingCycles?: Array<{ id: string; dueDate: string; status: string; amountPaise: number }>;
}

interface GroupOption {
  id: string;
  name: string;
}

interface MemberOption {
  id: string;
  name: string;
  email: string;
  role?: string;
  userId?: string;
}

function nextMonthDate(): string {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
  return next.toISOString().slice(0, 10);
}

export const SubscriptionsPage: React.FC = () => {
  const { showToast } = useToast();
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [form, setForm] = useState({
    groupId: '',
    name: '',
    amount: '',
    billingCycle: 'monthly',
    nextRenewalDate: nextMonthDate(),
    ownerMemberId: '',
    participantIds: [] as string[],
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [subscriptionResult, groupResult] = await Promise.all([
        apiClient.listSubscriptions(),
        apiClient.listGroups(),
      ]);
      setSubscriptions((subscriptionResult as any).subscriptions || []);
      setGroups(groupResult || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load subscriptions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadMembers = useCallback(async (groupId: string) => {
    if (!groupId) {
      setMembers([]);
      return;
    }
    setLoadingMembers(true);
    try {
      const list = await apiClient.listGroupMembers(groupId);
      setMembers(list || []);
      const admin = list.find((member: any) => member.role === 'ADMIN') || list[0];
      setForm((prev) => ({
        ...prev,
        groupId,
        ownerMemberId: prev.ownerMemberId && list.some((member: any) => member.id === prev.ownerMemberId)
          ? prev.ownerMemberId
          : admin?.id || '',
        participantIds: prev.participantIds.length > 0
          ? prev.participantIds.filter((id) => list.some((member: any) => member.id === id))
          : list.map((member: any) => member.id),
      }));
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not load group members',
      });
    } finally {
      setLoadingMembers(false);
    }
  }, [showToast]);

  const openCreate = () => {
    const firstGroup = groups[0]?.id || '';
    setForm({
      groupId: firstGroup,
      name: '',
      amount: '',
      billingCycle: 'monthly',
      nextRenewalDate: nextMonthDate(),
      ownerMemberId: '',
      participantIds: [],
    });
    setMembers([]);
    setModalOpen(true);
    if (firstGroup) loadMembers(firstGroup);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating || !form.groupId || !form.name.trim() || !form.amount || form.participantIds.length === 0) return;
    setCreating(true);
    try {
      await apiClient.createSubscription({
        groupId: form.groupId,
        name: form.name.trim(),
        amount: form.amount,
        billingCycle: form.billingCycle,
        nextRenewalDate: new Date(form.nextRenewalDate).toISOString(),
        ownerMemberId: form.ownerMemberId || undefined,
        participantIds: form.participantIds.length > 0 ? form.participantIds : undefined,
      });
      showToast({ variant: 'success', title: 'Subscription created' });
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not create subscription',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleRenew = async (subscription: Subscription) => {
    setActionId(subscription.id);
    try {
      const result = await apiClient.renewSubscription(subscription.id);
      showToast({
        variant: 'success',
        title: result.alreadyProcessed ? 'Renewal already processed' : 'Subscription renewed',
        description: result.message,
      });
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not renew subscription',
      });
    } finally {
      setActionId(null);
    }
  };

  const handleCancel = async (subscription: Subscription) => {
    if (!confirm(`Cancel "${subscription.name}"? Billing history will be kept.`)) return;
    setActionId(subscription.id);
    try {
      const result = await apiClient.cancelSubscription(subscription.id);
      showToast({ variant: 'success', title: result.message || 'Subscription cancelled' });
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not cancel subscription',
      });
    } finally {
      setActionId(null);
    }
  };

  const activeSubscriptions = useMemo(
    () => subscriptions.filter((subscription) => subscription.isActive),
    [subscriptions],
  );

  const toggleParticipant = (memberId: string) => {
    setForm((prev) => ({
      ...prev,
      participantIds: prev.participantIds.includes(memberId)
        ? prev.participantIds.filter((id) => id !== memberId)
        : [...prev.participantIds, memberId],
    }));
  };

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Subscriptions"
        subtitle="Recurring bills split with your groups."
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate} disabled={groups.length === 0}>
            Create Subscription
          </Button>
        }
      />

      {loadError && (
        <StateBanner
          variant="error"
          title="Could not load subscriptions"
          description={loadError}
          actionLabel="Retry"
          onAction={loadData}
        />
      )}

      {loading ? (
        <LoadingSkeleton variant="overview" />
      ) : (
        <>
          <PastelPanel tone="lavender" className="p-gutter-lg shadow-card">
            <PastelDecoration tone="lavender" />
            <div className="relative flex items-center justify-between gap-gutter-md">
              <div className="min-w-0 flex-1 grid grid-cols-2 gap-gutter-md">
                <div className="min-w-0">
                  <p className="text-label-sm font-label text-on-lavender/90">Active subscriptions</p>
                  <p className="text-headline-lg font-display text-on-lavender money tabular-nums mt-1">
                    {activeSubscriptions.length}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="flex items-center gap-1 text-label-sm font-label text-on-lavender/90">
                    <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                    Next renewal
                  </p>
                  <p className="text-headline-lg font-display text-on-lavender money tabular-nums mt-1">
                    {activeSubscriptions.length > 0
                      ? formatShortDate(
                        [...activeSubscriptions].sort(
                          (a, b) => new Date(a.nextRenewalDate).getTime() - new Date(b.nextRenewalDate).getTime(),
                        )[0].nextRenewalDate,
                      )
                      : '—'}
                  </p>
                </div>
              </div>
              <FinIllustration kind="calendar" animated className="w-16 h-16 sm:w-20 sm:h-20 shrink-0" />
            </div>
          </PastelPanel>

          <Card>
            <CardContent className="p-0">
              {subscriptions.length === 0 ? (
                <div className="py-gutter-xl">
                  <EmptyState
                    icon={<Wallet className="h-5 w-5 text-on-surface-variant" />}
                    title="No subscriptions yet"
                    description={groups.length === 0
                      ? 'Join a group first to create a shared subscription.'
                      : 'Add a recurring bill like Netflix or Spotify and split it with your group.'}
                    action={groups.length > 0 ? (
                      <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
                        Create Subscription
                      </Button>
                    ) : undefined}
                  />
                </div>
              ) : (
                <StaggerGroup respectReducedMotion>
                  {subscriptions.map((subscription) => {
                    const amount = Number(subscription.amountPaise ?? subscription.amount ?? 0) / (subscription.amountPaise ? 100 : 1);
                    const isOverdue = subscription.isActive && new Date(subscription.nextRenewalDate) < new Date();
                    const participants = subscription.members || [];
                    return (
                      <motion.div
                        key={subscription.id}
                        variants={memberListItemVariants}
                        className="flex flex-col gap-gutter-md p-gutter-md border-b border-outline-variant/50 last:border-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-start gap-gutter-md">
                          <IllustrationBadge kind="calendar" tone="lavender" size="md" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-gutter-sm">
                              <p className="text-body-md font-medium text-on-surface break-words">{subscription.name}</p>
                              <span className={`inline-flex items-center px-gutter-sm py-0.5 rounded-full text-label-xs font-label ${
                                subscription.isActive
                                  ? 'bg-success-container/20 text-success'
                                  : 'bg-surface-container-high text-on-surface-variant'
                              }`}>
                                {subscription.isActive ? 'Active' : 'Cancelled'}
                              </span>
                            </div>
                            <p className="text-body-sm text-on-surface-variant">
                              {subscription.group?.name || 'Group'} • {formatCurrency(amount)} • {subscription.billingCycle}
                            </p>
                            <p className={`text-body-xs ${isOverdue ? 'text-warning' : 'text-on-surface-variant'}`}>
                              Next renewal: {formatShortDate(subscription.nextRenewalDate)}{isOverdue ? ' • overdue' : ''}
                              {subscription.ownerMember?.name ? ` • Paid by ${subscription.ownerMember.name}` : ''}
                            </p>
                            <p className="mt-1 flex items-center gap-gutter-xs text-body-xs text-on-surface-variant">
                              <Users className="h-3.5 w-3.5" />
                              {participants.length} participant{participants.length === 1 ? '' : 's'}
                              {subscription.billingCycles && subscription.billingCycles.length > 0
                                ? ` • ${subscription.billingCycles.length} billing cycle${subscription.billingCycles.length === 1 ? '' : 's'}`
                                : ''}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-gutter-sm">
                          <Button
                            variant="tertiary"
                            size="sm"
                            leftIcon={<RefreshCw className="h-4 w-4" />}
                            onClick={() => handleRenew(subscription)}
                            loading={actionId === subscription.id}
                            disabled={!subscription.isActive || actionId === subscription.id}
                          >
                            Renew
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            leftIcon={<XCircle className="h-4 w-4 text-danger" />}
                            onClick={() => handleCancel(subscription)}
                            disabled={!subscription.isActive || actionId === subscription.id}
                            aria-label={`Cancel ${subscription.name}`}
                          />
                        </div>
                      </motion.div>
                    );
                  })}
                </StaggerGroup>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!creating) setModalOpen(false);
        }}
        title="Create Subscription"
        size="sm"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setModalOpen(false)} disabled={creating} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-subscription-form"
              loading={creating}
              disabled={!form.groupId || !form.name.trim() || !form.amount || form.participantIds.length === 0}
              className="w-full sm:w-auto"
            >
              Create Subscription
            </Button>
          </>
        }
      >
        <form id="create-subscription-form" onSubmit={handleCreate} className="space-y-gutter-md">
          <Select
            label="Group"
            value={form.groupId}
            onChange={(e) => loadMembers(e.target.value)}
            options={groups.map((group) => ({ value: group.id, label: group.name }))}
          />
          <Input
            label="Name"
            placeholder="e.g. Netflix"
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            required
            autoFocus
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <Input
              label="Amount (₹)"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={form.amount}
              onChange={(e) => setForm((prev) => ({ ...prev, amount: e.target.value }))}
              required
            />
            <Select
              label="Billing cycle"
              value={form.billingCycle}
              onChange={(e) => setForm((prev) => ({ ...prev, billingCycle: e.target.value }))}
              options={[
                { value: 'monthly', label: 'Monthly' },
                { value: 'quarterly', label: 'Quarterly' },
                { value: 'yearly', label: 'Yearly' },
              ]}
            />
          </div>
          <Input
            label="Next renewal date"
            type="date"
            value={form.nextRenewalDate}
            onChange={(e) => setForm((prev) => ({ ...prev, nextRenewalDate: e.target.value }))}
            required
          />

          {loadingMembers ? (
            <p className="text-body-sm text-on-surface-variant">Loading group members...</p>
          ) : (
            <>
              <Select
                label="Subscription owner (pays the bill)"
                value={form.ownerMemberId}
                onChange={(e) => setForm((prev) => ({ ...prev, ownerMemberId: e.target.value }))}
                options={members.map((member) => ({ value: member.id, label: member.name }))}
              />
              <div>
                <p className="text-label-md font-label text-on-surface mb-gutter-xs">Participating members</p>
                <p className="text-body-xs text-on-surface-variant mb-gutter-sm">
                  Shares are split equally in paise. Owner pays the full amount and others owe their shares.
                </p>
                <div className="flex flex-wrap gap-gutter-xs">
                  {members.map((member) => {
                    const selected = form.participantIds.includes(member.id);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => toggleParticipant(member.id)}
                        aria-pressed={selected}
                        className={[
                          'min-h-11 sm:min-h-9 px-gutter-sm rounded-lg border text-body-sm transition-colors',
                          selected
                            ? 'border-accent bg-accent-tint text-on-accent-tint'
                            : 'border-outline-variant text-on-surface hover:bg-surface-container-lowest',
                        ].join(' ')}
                      >
                        {member.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </form>
      </Modal>
    </div>
  );
};
