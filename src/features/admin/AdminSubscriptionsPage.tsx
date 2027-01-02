import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { PageWrap, StaggerGroup, listItemVariants } from '../../components/ui/Motion';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { Input, Select } from '../../components/ui/FormControls';
import { formatCurrency, formatRelativeDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import {
  Wallet,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
  CheckCircle,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';

interface Subscription {
  id: string;
  groupId: string;
  group: { id: string; name: string };
  name: string;
  amount: number;
  amountPaise?: number;
  currency: string;
  billingCycle: string;
  nextRenewalDate: string;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  ownerMember?: { id: string; name: string } | null;
  members?: Array<{ id: string; sharePaise: number; member: { id: string; name: string } }>;
  billingCycles?: Array<{
    id: string;
    dueDate: string;
    amountPaise: number;
    status: string;
    expense?: { id: string; title: string; reversedAt?: string | null } | null;
  }>;
}

export const AdminSubscriptionsPage: React.FC = () => {
  const { showToast } = useToast();

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [renewing, setRenewing] = useState<string | null>(null);
  const [newSubName, setNewSubName] = useState('');
  const [newSubAmount, setNewSubAmount] = useState('');
  const [newSubGroupId, setNewSubGroupId] = useState('');
  const [newSubNextRenewal, setNewSubNextRenewal] = useState('');
  const [newSubCycle, setNewSubCycle] = useState('monthly');

  const [groups, setGroups] = useState<Array<{ id: string; name: string }>>([]);

  const loadData = useCallback(async (retries = 3) => {
    try {
      setLoading(true);
      const [subResp, groupResp] = await Promise.all([
        apiClient.adminListSubscriptions(),
        apiClient.listGroups(),
      ]);
      setSubscriptions(subResp.subscriptions || []);
      setGroups(groupResp);
      setLoadError(null);
    } catch (err) {
      if (retries > 0) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return loadData(retries - 1);
      }
      setLoadError(err instanceof Error ? err.message : 'Failed to load subscriptions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeCount = subscriptions.filter((s) => s.isActive).length;
  const expiredCount = subscriptions.filter((s) => !s.isActive).length;

  const handleCreateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubName.trim() || !newSubAmount || !newSubGroupId || !newSubNextRenewal) {
      showToast({ variant: 'error', title: 'Please fill in all required fields' });
      return;
    }
    setCreating(true);
    try {
      await apiClient.adminCreateSubscription({
        groupId: newSubGroupId,
        name: newSubName.trim(),
        amount: parseFloat(newSubAmount),
        currency: 'INR',
        billingCycle: newSubCycle,
        nextRenewalDate: newSubNextRenewal,
      });
      setShowCreateDialog(false);
      setNewSubName('');
      setNewSubAmount('');
      setNewSubGroupId('');
      setNewSubNextRenewal('');
      setNewSubCycle('monthly');
      await loadData();
      showToast({ variant: 'success', title: 'Subscription created' });
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to create subscription' });
    } finally {
      setCreating(false);
    }
  };

  const handleRenewSubscription = async (id: string) => {
    setRenewing(id);
    try {
      const result = await apiClient.adminRenewSubscription(id);
      showToast({ variant: 'success', title: result.message || 'Subscription renewed' });
      await loadData();
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to renew subscription' });
    } finally {
      setRenewing(null);
    }
  };

  const handleDeleteSubscription = async (id: string) => {
    const confirmed = confirm('Cancel this subscription? Billing history will stay saved.');
    if (!confirmed) return;
    setRenewing(id);
    try {
      const result = await apiClient.adminDeleteSubscription(id);
      showToast({ variant: 'success', title: result.message || 'Subscription cancelled' });
      await loadData();
    } catch (err) {
      showToast({ variant: 'error', title: err instanceof Error ? err.message : 'Failed to cancel subscription' });
    } finally {
      setRenewing(null);
    }
  };

  const handleToggleSubscription = async (id: string) => {
    const sub = subscriptions.find((s) => s.id === id);
    if (!sub) return;
    setRenewing(id);
    try {
      await apiClient.adminUpdateSubscription(id, { isActive: !sub.isActive });
      await loadData();
      showToast({
        variant: 'success',
        title: !sub.isActive ? 'Subscription activated' : 'Subscription deactivated',
      });
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to update subscription' });
    } finally {
      setRenewing(null);
    }
  };

  const refreshData = async () => {
    try {
      await loadData();
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to refresh.');
    }
  };

  if (loading) {
    return (
      <PageWrap className="max-w-6xl mx-auto space-y-gutter-lg" aria-busy="true">
        <div className="h-8 w-64 rounded-lg bg-surface-container-high shimmer" aria-hidden="true" />
        <LoadingSkeleton variant="overview" />
      </PageWrap>
    );
  }

  return (
    <PageWrap className="max-w-6xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Subscription Management"
        subtitle="Manage recurring group subscriptions"
        actions={
          <Button
            variant="primary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setShowCreateDialog(true)}
            disabled={groups.length === 0}
          >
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
          onAction={refreshData}
        />
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-gutter-md">
        <PastelPanel tone="mint" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg text-center">
          <PastelDecoration tone="mint" />
          <p className="relative text-label-sm font-label text-on-mint/85">Total Subscriptions</p>
          <p className="relative text-2xl font-display text-on-mint money tabular-nums mt-1">
            {subscriptions.length}
          </p>
        </PastelPanel>
        <PastelPanel tone="sky" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg text-center">
          <PastelDecoration tone="sky" />
          <p className="relative text-label-sm font-label text-on-sky/85">Active</p>
          <p className="relative text-2xl font-display text-on-sky money tabular-nums mt-1">
            {activeCount}
          </p>
        </PastelPanel>
        <PastelPanel tone="peach" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg text-center">
          <PastelDecoration tone="peach" />
          <p className="relative text-label-sm font-label text-on-peach/85">Inactive</p>
          <p className="relative text-2xl font-display text-on-peach money tabular-nums mt-1">
            {expiredCount}
          </p>
        </PastelPanel>
        <PastelPanel tone="lavender" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg text-center">
          <PastelDecoration tone="lavender" />
          <p className="relative text-label-sm font-label text-on-lavender/85">Monthly Volume</p>
          <p className="relative text-2xl font-display text-on-lavender money tabular-nums mt-1">
            {formatCurrency(
              subscriptions
                .filter((s) => s.isActive)
                .reduce((sum, s) => sum + Number(s.amount), 0)
            )}
          </p>
        </PastelPanel>
      </div>

      {/* Subscriptions List */}
      <Card>
        <CardHeader>
          <span className="text-title-md font-title text-on-surface">All Subscriptions</span>
        </CardHeader>
        <CardContent>
          {subscriptions.length === 0 ? (
            !loadError && (
              <EmptyState
                icon={<Wallet className="h-5 w-5 text-on-surface-variant" />}
                title="No subscriptions yet"
                description={groups.length === 0
                  ? 'No groups are available yet. Create a group before adding a subscription.'
                  : 'Create your first recurring subscription to auto-split costs among group members.'}
                action={groups.length > 0 ? (
                  <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setShowCreateDialog(true)}>
                    Create Subscription
                  </Button>
                ) : undefined}
              />
            )
          ) : (
            <StaggerGroup respectReducedMotion className="space-y-0">
              {subscriptions.map((sub) => {
                const isOverdue = new Date(sub.nextRenewalDate) < new Date();
                return (
                  <motion.div
                    key={sub.id}
                    variants={listItemVariants}
                    className="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors"
                  >
                    <div className="flex items-center gap-gutter-md min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-lavender text-on-lavender flex items-center justify-center shrink-0">
                        <Wallet className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-body-md font-medium text-on-surface truncate">{sub.name}</p>
                        <p className="text-body-sm text-on-surface-variant truncate">
                          {sub.group.name} • {formatCurrency(Number(sub.amount))} {sub.currency}
                        </p>
                        <p className="text-body-xs text-on-surface-variant">
                          Next renewal: {formatRelativeDate(sub.nextRenewalDate)}
                          {isOverdue && ' (overdue)'}
                          {sub.ownerMember?.name ? ` • Paid by ${sub.ownerMember.name}` : ''}
                          {sub.members?.length ? ` • ${sub.members.length} participants` : ''}
                        </p>
                        {sub.billingCycles && sub.billingCycles.length > 0 && (
                          <p className="text-body-xs text-on-surface-variant mt-0.5">
                            {sub.billingCycles.length} billing cycle{sub.billingCycles.length === 1 ? '' : 's'} • latest: {sub.billingCycles[0].status.toLowerCase()}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-gutter-md sm:shrink-0">
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <span
                          className={`inline-flex items-center px-gutter-sm py-1 rounded-full text-label-sm font-label whitespace-nowrap ${
                            sub.isActive
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-surface-container-high text-on-surface-variant'
                          }`}
                        >
                          {sub.isActive ? 'Active' : 'Inactive'}
                        </span>
                        <span
                          className={`inline-flex items-center px-gutter-sm py-1 rounded-full text-label-sm font-label whitespace-nowrap ${
                            isOverdue
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-surface-container-high text-on-surface-variant'
                          }`}
                        >
                          {sub.billingCycle.charAt(0).toUpperCase() + sub.billingCycle.slice(1)}
                        </span>
                      </div>
                      <div className="flex items-center gap-gutter-xs">
                        <Button
                          variant="ghost"
                          size="icon"
                          leftIcon={<RefreshCw className="h-4 w-4" />}
                          onClick={() => handleRenewSubscription(sub.id)}
                          disabled={renewing === sub.id || !sub.isActive}
                          aria-label="Renew subscription"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          leftIcon={
                            sub.isActive ? (
                              <XCircle className="h-4 w-4 text-warning" />
                            ) : (
                              <CheckCircle className="h-4 w-4 text-success" />
                            )
                          }
                          onClick={() => handleToggleSubscription(sub.id)}
                          disabled={renewing === sub.id}
                          aria-label={sub.isActive ? 'Deactivate' : 'Activate'}
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          leftIcon={<Trash2 className="h-4 w-4 text-danger" />}
                          onClick={() => handleDeleteSubscription(sub.id)}
                          disabled={renewing === sub.id || !sub.isActive}
                          aria-label="Cancel subscription"
                          title="Cancel subscription"
                        />
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </StaggerGroup>
          )}
        </CardContent>
      </Card>

      {/* Create Subscription Modal */}
      <Modal
        open={showCreateDialog}
        onClose={() => setShowCreateDialog(false)}
        title="Create Subscription"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateDialog(false)} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" form="create-subscription-form" loading={creating} className="w-full sm:w-auto">
              Create Subscription
            </Button>
          </>
        }
      >
        <form id="create-subscription-form" onSubmit={handleCreateSubscription} className="space-y-gutter-md">
          <Input
            label="Subscription Name"
            placeholder="e.g. YouTube Premium Family"
            value={newSubName}
            onChange={(e) => setNewSubName(e.target.value)}
            required
            autoFocus
          />
          <Input
            label="Amount (₹)"
            type="number"
            step="0.01"
            min="0.01"
            value={newSubAmount}
            onChange={(e) => setNewSubAmount(e.target.value)}
            required
          />
          <Select
            label="Group"
            options={groups.map((g) => ({ value: g.id, label: g.name }))}
            value={newSubGroupId}
            onChange={(e) => setNewSubGroupId(e.target.value)}
            required
          />
          <Select
            label="Billing Cycle"
            options={[
              { value: 'monthly', label: 'Monthly' },
              { value: 'quarterly', label: 'Quarterly' },
              { value: 'yearly', label: 'Yearly' },
            ]}
            value={newSubCycle}
            onChange={(e) => setNewSubCycle(e.target.value as 'monthly' | 'quarterly' | 'yearly')}
          />
          <Input
            label="Next Renewal Date"
            type="date"
            value={newSubNextRenewal}
            onChange={(e) => setNewSubNextRenewal(e.target.value)}
            required
          />
        </form>
      </Modal>
    </PageWrap>
  );
};
