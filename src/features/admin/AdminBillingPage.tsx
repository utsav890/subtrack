import React, { useCallback, useEffect, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiBillingObligation,
  type ApiBillingSummary,
  type ApiSubscription,
  type BackendObligationStatus,
} from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { Modal } from '../../components/ui/Modal';
import { Textarea } from '../../components/ui/FormControls';
import { formatINR, formatShortDate } from '../../utils/format';
import { GenerateBillingCycleModal } from './modals/GenerateBillingCycleModal';

const statusFilters: Array<{ value: 'all' | BackendObligationStatus; label: string }> = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid' },
  { value: 'waived', label: 'Waived' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const AdminBillingPage: React.FC = () => {
  const { selectedGroup, groups } = useAuth();
  const { showToast } = useToast();

  const [obligations, setObligations] = useState<ApiBillingObligation[]>([]);
  const [summary, setSummary] = useState<ApiBillingSummary | null>(null);
  const [subscriptions, setSubscriptions] = useState<ApiSubscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | BackendObligationStatus>('all');
  const [subFilter, setSubFilter] = useState<string>('all');
  const [genOpen, setGenOpen] = useState(false);

  const [overrideTarget, setOverrideTarget] = useState<{
    obligation: ApiBillingObligation;
    action: 'waive' | 'cancel';
  } | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [submittingOverride, setSubmittingOverride] = useState(false);

  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const loadBilling = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setObligations([]);
      setSummary(null);
      setSubscriptions([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [obs, sum, subs] = await Promise.all([
        apiClient.listBillingObligations(selectedGroup.id, {
          status: statusFilter === 'all' ? undefined : statusFilter,
          subscription_id: subFilter === 'all' ? undefined : subFilter,
        }),
        apiClient.getBillingSummary(selectedGroup.id),
        apiClient.listSubscriptions(selectedGroup.id, false),
      ]);
      setObligations(obs);
      setSummary(sum);
      setSubscriptions(subs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load billing ledger.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, canManage, statusFilter, subFilter]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !overrideTarget) return;
    if (reason.trim().length < 3) {
      setReasonError('Please provide a brief reason (at least 3 characters).');
      return;
    }
    setReasonError(null);
    setSubmittingOverride(true);
    try {
      if (overrideTarget.action === 'waive') {
        await apiClient.waiveBillingObligation(
          selectedGroup.id,
          overrideTarget.obligation.id,
          reason.trim()
        );
      } else {
        await apiClient.cancelBillingObligation(
          selectedGroup.id,
          overrideTarget.obligation.id,
          reason.trim()
        );
      }
      showToast({
        variant: 'success',
        title:
          overrideTarget.action === 'waive' ? 'Obligation waived' : 'Obligation cancelled',
        description: `${overrideTarget.obligation.member_display_name}'s share updated.`,
      });
      setOverrideTarget(null);
      setReason('');
      await loadBilling();
    } catch (err) {
      setReasonError(err instanceof ApiError ? err.message : 'Unable to update obligation.');
    } finally {
      setSubmittingOverride(false);
    }
  };

  if (loading && obligations.length === 0 && !summary) {
    return (
      <div className="space-y-6">
        <PageHeading title="Billing" />
        <LoadingSkeleton variant="table" rows={6} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Billing"
        description={
          selectedGroup
            ? `Payment obligations for ${selectedGroup.name} (Asia/Kolkata business dates).`
            : 'Select a group to manage billing cycles.'
        }
        actions={
          canManage &&
          selectedGroup && (
            <Button
              leftIcon={<CalendarPlus className="h-4 w-4" />}
              onClick={() => setGenOpen(true)}
            >
              Generate billing cycle
            </Button>
          )
        }
      />

      {!canManage && selectedGroup && (
        <StateBanner
          variant="error"
          title="Administrator access required"
          description={`Your role (${selectedGroup.my_role}) cannot view group-wide billing obligations or generate cycles.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load billing ledger"
          description={error}
          actionLabel="Retry"
          onAction={loadBilling}
        />
      )}

      {canManage && summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-xl border border-[#E8EBE7] bg-white p-4">
            <p className="text-xs text-[#59615B]">Expected</p>
            <p className="text-xl font-semibold text-[#202522] mt-1 money font-display">
              {formatINR(Number(summary.expected))}
            </p>
          </div>
          <div className="rounded-xl border border-[#E8EBE7] bg-white p-4">
            <p className="text-xs text-[#59615B]">Collected</p>
            <p className="text-xl font-semibold text-[#26845B] mt-1 money font-display">
              {formatINR(Number(summary.collected))}
            </p>
            <p className="text-[11px] text-[#59615B] mt-0.5">No payments recorded yet</p>
          </div>
          <div className="rounded-xl border border-[#E8EBE7] bg-white p-4">
            <p className="text-xs text-[#59615B]">Pending</p>
            <p className="text-xl font-semibold text-[#202522] mt-1 money font-display">
              {formatINR(Number(summary.pending))}
            </p>
          </div>
          <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-lg">
            <p className="text-label-md font-label text-on-surface-variant">Overdue</p>
            <p
              className={`text-xl font-semibold mt-1 money font-display ${
                Number(summary.overdue) > 0 ? 'text-text-danger' : 'text-on-surface'
              }`}
            >
              {formatINR(Number(summary.overdue))}
            </p>
          </div>
        </div>
      )}

      {canManage && selectedGroup && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {statusFilters.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => setStatusFilter(f.value)}
                className={[
                  'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer',
                  statusFilter === f.value
                    ? 'bg-[#253D32] text-white border-[#253D32]'
                    : 'bg-white text-[#59615B] border-[#E8EBE7] hover:text-[#202522]',
                ].join(' ')}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by subscription"
            value={subFilter}
            onChange={(e) => setSubFilter(e.target.value)}
            className="h-8 rounded-lg border border-[#E8EBE7] bg-white px-2.5 text-xs text-[#202522] outline-none focus:border-[#253D32] cursor-pointer"
          >
            <option value="all">All subscriptions</option>
            {subscriptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {canManage &&
        (groups.length === 0 ? (
          <EmptyState
            title="No groups yet"
            description="Create a group to generate billing cycles."
          />
        ) : obligations.length === 0 ? (
          <EmptyState
            title="No billing obligations found"
            description="Generate a billing cycle from an active subscription or clear your filters."
            action={
              statusFilter !== 'all' || subFilter !== 'all' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setStatusFilter('all');
                    setSubFilter('all');
                  }}
                >
                  Reset filters
                </Button>
              ) : (
                <Button size="sm" onClick={() => setGenOpen(true)}>
                  Generate billing cycle
                </Button>
              )
            }
          />
        ) : (
          <ContentSection noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E8EBE7] bg-[#F6F7F5] text-xs font-medium text-[#59615B]">
                    <th className="py-2.5 px-4">Member</th>
                    <th className="py-2.5 px-4 hidden sm:table-cell">Period</th>
                    <th className="py-2.5 px-4 hidden md:table-cell">Due date</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EBE7] text-sm">
                  {obligations.map((ob) => (
                    <tr key={ob.id} className="hover:bg-[#F6F7F5]/60">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={ob.member_display_name || ob.member_email} size="sm" />
                          <div>
                            <p className="font-medium text-[#202522]">
                              {ob.member_display_name}
                            </p>
                            <p className="text-xs text-[#59615B]">
                              {ob.subscription_name_snapshot}
                              {ob.status_reason ? ` · ${ob.status_reason}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 hidden sm:table-cell text-xs text-[#59615B]">
                        {formatShortDate(ob.billing_period_start)} –{' '}
                        {formatShortDate(ob.billing_period_end)}
                      </td>
                      <td className="py-3 px-4 hidden md:table-cell text-xs text-[#59615B]">
                        {formatShortDate(ob.due_date)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={ob.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-[#202522] money">
                        {formatINR(Number(ob.amount))}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {(ob.status === 'pending' || ob.status === 'overdue') && (
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setReason('');
                                setReasonError(null);
                                setOverrideTarget({ obligation: ob, action: 'waive' });
                              }}
                            >
                              Waive
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setReason('');
                                setReasonError(null);
                                setOverrideTarget({ obligation: ob, action: 'cancel' });
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ContentSection>
        ))}

      {selectedGroup && canManage && (
        <GenerateBillingCycleModal
          open={genOpen}
          onClose={() => setGenOpen(false)}
          groupId={selectedGroup.id}
          subscriptions={subscriptions}
          onGenerated={loadBilling}
        />
      )}

      <Modal
        open={Boolean(overrideTarget)}
        onClose={() => setOverrideTarget(null)}
        title={
          overrideTarget?.action === 'waive'
            ? `Waive ${overrideTarget.obligation.member_display_name}'s share`
            : `Cancel ${overrideTarget?.obligation.member_display_name}'s share`
        }
        description="An administrative reason is required and will be recorded in the audit log."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setOverrideTarget(null)}
              disabled={submittingOverride}
            >
              Back
            </Button>
            <Button
              type="submit"
              form="override-reason-form"
              variant={overrideTarget?.action === 'cancel' ? 'destructive' : 'primary'}
              loading={submittingOverride}
            >
              {overrideTarget?.action === 'waive' ? 'Confirm waive' : 'Confirm cancel'}
            </Button>
          </>
        }
      >
        <form id="override-reason-form" onSubmit={handleOverrideSubmit} className="space-y-3">
          {reasonError && (
            <StateBanner variant="error" title="Invalid reason" description={reasonError} />
          )}
          <Textarea
            label="Reason"
            required
            rows={3}
            placeholder={
              overrideTarget?.action === 'waive'
                ? 'e.g. Covered group dinner instead'
                : 'e.g. Left shared plan before renewal'
            }
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
};
