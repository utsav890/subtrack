import React, { useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Select } from '../../../components/ui/FormControls';
import { StateBanner } from '../../../components/ui/StateBanner';
import { apiClient, ApiError, type ApiSubscription } from '../../../services/apiClient';
import { useToast } from '../../../context/ToastContext';
import { formatINR, formatShortDate } from '../../../utils/format';

interface GenerateBillingCycleModalProps {
  open: boolean;
  onClose: () => void;
  groupId?: string;
  subscriptions?: ApiSubscription[];
  onGenerated?: () => void;
}

export const GenerateBillingCycleModal: React.FC<GenerateBillingCycleModalProps> = ({
  open,
  onClose,
  groupId,
  subscriptions = [],
  onGenerated,
}) => {
  const { showToast } = useToast();
  const activeSubs = subscriptions.filter((s) => s.status === 'active');

  const [subscriptionId, setSubscriptionId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSub =
    activeSubs.find((s) => s.id === (subscriptionId || activeSubs[0]?.id)) || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId || !selectedSub) return;

    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.generateBillingCycle(groupId, selectedSub.id);
      showToast({
        variant: res.idempotent_replay ? 'info' : 'success',
        title: res.idempotent_replay
          ? `Cycle already exists (${formatShortDate(res.period_start)} – ${formatShortDate(
              res.period_end
            )})`
          : `Generated ${res.obligations_count} obligations`,
        description: res.idempotent_replay
          ? 'Returned the existing billing cycle without creating duplicate records.'
          : `${selectedSub.name} obligations created for ${formatShortDate(
              res.period_start
            )} – ${formatShortDate(res.period_end)}.`,
      });
      onGenerated?.();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate billing cycle.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Generate billing cycle"
      description="Create payment obligations from an active subscription and its member assignments."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="gen-cycle-form"
            loading={submitting}
            disabled={!groupId || !selectedSub}
          >
            Generate cycle
          </Button>
        </>
      }
    >
      <form id="gen-cycle-form" onSubmit={handleSubmit} className="space-y-4">
        {error && <StateBanner variant="error" title="Generation failed" description={error} />}

        <Select
          label="Active subscription"
          value={selectedSub?.id || ''}
          onChange={(e) => setSubscriptionId(e.target.value)}
          disabled={activeSubs.length === 0}
          options={
            activeSubs.length > 0
              ? activeSubs.map((s) => ({
                  value: s.id,
                  label: `${s.name} (${formatINR(Number(s.price_amount))})`,
                }))
              : [{ value: '', label: 'No active subscriptions in this group' }]
          }
        />

        {selectedSub && (
          <div className="rounded-lg bg-[#F6F7F5] border border-[#E8EBE7] px-3.5 py-3 text-xs text-[#59615B] space-y-1">
            <p>
              Renewal anchor:{' '}
              <span className="font-medium text-[#202522]">
                {formatShortDate(selectedSub.next_renewal_date)}
              </span>{' '}
              ({selectedSub.billing_frequency})
            </p>
            <p>
              Active assignments:{' '}
              <span className="font-medium text-[#202522]">
                {selectedSub.assignments.length} members
              </span>
            </p>
            <p>Generates charges for this billing cycle without creating duplicates.</p>
          </div>
        )}
      </form>
    </Modal>
  );
};
