import React, { useMemo, useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/FormControls';
import { useAppState } from '../../../context/AppStateContext';
import { useToast } from '../../../context/ToastContext';
import { formatINR } from '../../../utils/format';

interface CreateSubscriptionModalProps {
  open: boolean;
  onClose: () => void;
}

export const CreateSubscriptionModal: React.FC<CreateSubscriptionModalProps> = ({
  open,
  onClose,
}) => {
  const { db, selectedGroupId, createSubscription } = useAppState();
  const { showToast } = useToast();

  const groupMembers = useMemo(
    () => db.members.filter((m) => m.groupId === selectedGroupId && m.status === 'active'),
    [db.members, selectedGroupId]
  );

  const [name, setName] = useState('');
  const [provider, setProvider] = useState('');
  const [planName, setPlanName] = useState('');
  const [monthlyCost, setMonthlyCost] = useState('649');
  const [billingDay, setBillingDay] = useState('15');
  const [splitEvenly, setSplitEvenly] = useState(true);
  const [customShares, setCustomShares] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const costNum = Math.max(0, Number(monthlyCost) || 0);
  const equalShare = groupMembers.length > 0 ? Math.floor(costNum / groupMembers.length) : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Subscription name is required.');
      return;
    }
    if (costNum <= 0) {
      setError('Monthly cost must be greater than ₹0.');
      return;
    }
    if (groupMembers.length === 0) {
      setError('Add at least one active member before creating a subscription.');
      return;
    }

    const allocations = groupMembers.map((m, idx) => {
      if (splitEvenly) {
        const remainder = idx === 0 ? costNum - equalShare * groupMembers.length : 0;
        return { memberId: m.id, amount: equalShare + remainder };
      }
      return { memberId: m.id, amount: Math.max(0, Number(customShares[m.id] || 0)) };
    });

    const totalAllocated = allocations.reduce((s, a) => s + a.amount, 0);
    if (!splitEvenly && totalAllocated !== costNum) {
      setError(
        `Custom shares total ${formatINR(totalAllocated)}, which must equal ${formatINR(costNum)}.`
      );
      return;
    }

    setSubmitting(true);
    setTimeout(() => {
      createSubscription({
        name,
        provider: provider || name,
        planName: planName || 'Family Plan',
        monthlyCost: costNum,
        billingDay: Number(billingDay) || 15,
        splitMode: splitEvenly ? 'equal' : 'custom',
        allocations,
      });
      setSubmitting(false);
      showToast({
        variant: 'success',
        title: `${name.trim()} created`,
        description: `Monthly cost ${formatINR(costNum)} split across ${groupMembers.length} members.`,
      });
      setName('');
      setProvider('');
      setPlanName('');
      setError('');
      onClose();
    }, 250);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create subscription"
      description="Set up a shared plan and define how much each member contributes."
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="create-sub-form" loading={submitting}>
            Create subscription
          </Button>
        </>
      }
    >
      <form id="create-sub-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Subscription name"
            placeholder="e.g. Spotify Family"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
          />
          <Input
            label="Plan tier"
            placeholder="e.g. Family (6 accounts)"
            value={planName}
            onChange={(e) => setPlanName(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Monthly cost"
            type="number"
            min={1}
            prefixText="₹"
            required
            value={monthlyCost}
            onChange={(e) => {
              setMonthlyCost(e.target.value);
              setError('');
            }}
          />
          <Select
            label="Billing day of month"
            value={billingDay}
            onChange={(e) => setBillingDay(e.target.value)}
            options={[1, 5, 10, 15, 20, 25].map((d) => ({
              value: String(d),
              label: `${d}th of every month`,
            }))}
          />
        </div>

        <div className="pt-1">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#202522]">Member split</span>
            <div className="flex items-center gap-1 rounded-lg bg-[#F6F7F5] p-0.5 border border-[#E8EBE7]">
              <button
                type="button"
                onClick={() => setSplitEvenly(true)}
                className={`px-2 py-0.5 text-xs rounded-md cursor-pointer ${
                  splitEvenly ? 'bg-white text-[#202522] font-medium shadow-2xs' : 'text-[#59615B]'
                }`}
              >
                Equal
              </button>
              <button
                type="button"
                onClick={() => setSplitEvenly(false)}
                className={`px-2 py-0.5 text-xs rounded-md cursor-pointer ${
                  !splitEvenly ? 'bg-white text-[#202522] font-medium shadow-2xs' : 'text-[#59615B]'
                }`}
              >
                Custom
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[#E8EBE7] divide-y divide-[#E8EBE7]">
            {groupMembers.map((m, idx) => {
              const remainder = idx === 0 ? costNum - equalShare * groupMembers.length : 0;
              const autoAmt = equalShare + remainder;
              return (
                <div key={m.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span className="text-[#202522]">{m.name}</span>
                  {splitEvenly ? (
                    <span className="font-medium text-[#202522] money">{formatINR(autoAmt)}</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      placeholder={String(autoAmt)}
                      value={customShares[m.id] ?? ''}
                      onChange={(e) =>
                        setCustomShares((prev) => ({ ...prev, [m.id]: e.target.value }))
                      }
                      className="w-24 h-7 rounded border border-[#E8EBE7] px-2 text-right text-sm money outline-none focus:border-[#253D32]"
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {error && (
          <p className="text-xs text-[#D75C54]" role="alert">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
};
