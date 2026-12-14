import React, { useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input, Select, Textarea } from '../../../components/ui/FormControls';
import { StateBanner } from '../../../components/ui/StateBanner';
import { SplitCalculator } from '../../../components/ui/SplitCalculator';
import {
  apiClient,
  ApiError,
  type ApiGroupMember,
  type ApiSubscription,
  type BackendBillingFrequency,
  type BackendExpenseCategory,
  type BackendExpenseType,
} from '../../../services/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';

interface SubscriptionFormModalProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  members: ApiGroupMember[];
  editing?: ApiSubscription | null;
  defaultExpenseType?: BackendExpenseType;
  allowRecurring?: boolean;
  onSaved: () => void;
}

const CATEGORY_OPTIONS: Array<{ value: BackendExpenseCategory; label: string }> = [
  { value: 'streaming', label: 'Streaming' },
  { value: 'utilities', label: 'Utilities' },
  { value: 'rent', label: 'Rent' },
  { value: 'food_groceries', label: 'Food & Groceries' },
  { value: 'travel', label: 'Travel' },
  { value: 'other', label: 'Other' },
];

const SubscriptionFormBody: React.FC<{
  groupId: string;
  members: ApiGroupMember[];
  editing?: ApiSubscription | null;
  defaultExpenseType?: BackendExpenseType;
  allowRecurring?: boolean;
  onClose: () => void;
  onSaved: () => void;
}> = ({
  groupId,
  members,
  editing,
  defaultExpenseType = 'recurring',
  allowRecurring = true,
  onClose,
  onSaved,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const activeMembers = members.filter((m) => m.status === 'active');

  const [expenseType, setExpenseType] = useState<BackendExpenseType>(
    editing?.expense_type || defaultExpenseType
  );
  const [category, setCategory] = useState<BackendExpenseCategory>(
    editing?.category || (defaultExpenseType === 'recurring' ? 'streaming' : 'other')
  );
  const [paidByUserId, setPaidByUserId] = useState<string>(
    editing?.paid_by_user_id || user?.id || activeMembers[0]?.user_id || ''
  );
  const [name, setName] = useState(editing?.name || '');
  const [provider, setProvider] = useState(editing?.provider || '');
  const [description, setDescription] = useState(editing?.description || '');
  const [priceAmount, setPriceAmount] = useState(
    editing ? String(Number(editing.price_amount)) : ''
  );
  const [frequency, setFrequency] = useState<BackendBillingFrequency>(
    editing?.billing_frequency ||
      (defaultExpenseType === 'one_time' ? 'one_time' : 'monthly')
  );
  const [customDays, setCustomDays] = useState(
    editing?.custom_interval_days ? String(editing.custom_interval_days) : '30'
  );
  const defaultNextRenewal = React.useMemo(() => {
    const now = new Date();
    return defaultExpenseType === 'one_time'
      ? now.toISOString().slice(0, 10)
      : new Date(now.getTime() + 14 * 86400000).toISOString().slice(0, 10);
  }, [defaultExpenseType]);
  const [nextRenewalDate, setNextRenewalDate] = useState(
    editing?.next_renewal_date || defaultNextRenewal
  );
  const [status, setStatus] = useState<'active' | 'paused'>(
    editing?.status === 'paused' ? 'paused' : 'active'
  );

  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    activeMembers.forEach((m) => {
      map[m.user_id] = true;
    });
    return map;
  });
  const [shares, setShares] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [, setSubmitting] = useState(false);

  const handleExpenseTypeChange = (nextType: BackendExpenseType) => {
    setExpenseType(nextType);
    if (nextType === 'one_time') {
      setFrequency('one_time');
      if (!provider.trim()) setProvider('Shared Expense');
    } else if (frequency === 'one_time') {
      setFrequency('monthly');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numPrice = Number(priceAmount);
    const effectiveProvider = provider.trim() || (expenseType === 'one_time' ? 'Shared Expense' : '');
    if (!name.trim() || !effectiveProvider) {
      setError('Title and provider are required.');
      return;
    }
    if (Number.isNaN(numPrice) || numPrice <= 0) {
      setError('Price must be greater than ₹0.');
      return;
    }
    if (
      expenseType === 'recurring' &&
      frequency === 'custom' &&
      (!Number(customDays) || Number(customDays) < 1)
    ) {
      setError('Custom interval days must be at least 1.');
      return;
    }

    setSubmitting(true);
    try {
      if (editing) {
        await apiClient.updateSubscription(groupId, editing.id, {
          name: name.trim(),
          provider: effectiveProvider,
          description: description.trim() || null,
          price_amount: numPrice.toFixed(2),
          expense_type: expenseType,
          category,
          paid_by_user_id: paidByUserId || null,
          billing_frequency: expenseType === 'one_time' ? 'one_time' : frequency,
          custom_interval_days:
            expenseType === 'recurring' && frequency === 'custom' ? Number(customDays) : null,
          next_renewal_date: nextRenewalDate,
          status,
        });
        showToast({ variant: 'success', title: `${name.trim()} updated` });
      } else {
        const assignments = activeMembers
          .filter((m) => selectedIds[m.user_id])
          .map((m) => ({
            member_user_id: m.user_id,
            contribution_amount: Number(shares[m.user_id] || 0).toFixed(2),
          }));

        await apiClient.createSubscription(groupId, {
          name: name.trim(),
          provider: effectiveProvider,
          description: description.trim() || null,
          price_amount: numPrice.toFixed(2),
          currency: 'INR',
          expense_type: expenseType,
          category,
          paid_by_user_id: paidByUserId || null,
          billing_frequency: expenseType === 'one_time' ? 'one_time' : frequency,
          custom_interval_days:
            expenseType === 'recurring' && frequency === 'custom' ? Number(customDays) : null,
          next_renewal_date: nextRenewalDate,
          assignments,
        });
        showToast({
          variant: 'success',
          title:
            expenseType === 'one_time'
              ? `${name.trim()} logged & split`
              : `${name.trim()} created`,
          description:
            expenseType === 'one_time'
              ? `Generated shares for ${assignments.length} members.`
              : `Saved to group with ${assignments.length} member assignments.`,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save.');
    } finally {
      setSubmitting(false);
    }
  };

  const isOneTime = expenseType === 'one_time';

  return (
    <form id="sub-form" onSubmit={handleSubmit} className="space-y-4">
      {error && <StateBanner variant="error" title="Could not save" description={error} />}

      {!editing && allowRecurring && (
        <div className="flex items-center gap-1 rounded-lg bg-[#F6F7F5] p-1 border border-[#E8EBE7]">
          {(
            [
              { id: 'recurring', label: 'Recurring plan' },
              { id: 'one_time', label: 'One-time expense' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleExpenseTypeChange(t.id)}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                expenseType === t.id
                  ? 'bg-[#253D32] text-white'
                  : 'text-[#59615B] hover:text-[#202522]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          label={isOneTime ? 'Expense title' : 'Subscription name'}
          placeholder={isOneTime ? 'e.g. Goa Dinner or Wi-Fi Bill' : 'e.g. Spotify Family'}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          label={isOneTime ? 'Merchant / Place' : 'Provider'}
          placeholder={isOneTime ? 'e.g. Swiggy or Airtel' : 'e.g. Spotify'}
          required={!isOneTime}
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          label="Price amount"
          prefixText="₹"
          type="number"
          min={1}
          step="0.01"
          required
          placeholder="1290"
          value={priceAmount}
          onChange={(e) => setPriceAmount(e.target.value)}
        />
        <Select
          label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value as BackendExpenseCategory)}
          options={CATEGORY_OPTIONS}
        />
        {!isOneTime ? (
          <Select
            label="Billing frequency"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as BackendBillingFrequency)}
            options={[
              { value: 'monthly', label: 'Monthly' },
              { value: 'annual', label: 'Annual' },
              { value: 'custom', label: 'Custom interval' },
            ]}
          />
        ) : (
          <Input
            label="Expense date"
            type="date"
            required
            value={nextRenewalDate}
            onChange={(e) => setNextRenewalDate(e.target.value)}
          />
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {activeMembers.length > 0 && (
          <Select
            label="Paid by"
            value={paidByUserId}
            onChange={(e) => setPaidByUserId(e.target.value)}
            options={activeMembers.map((m) => ({
              value: m.user_id,
              label: m.display_name,
            }))}
          />
        )}
        {!isOneTime && (
          <Input
            label="Next renewal date"
            type="date"
            required
            value={nextRenewalDate}
            onChange={(e) => setNextRenewalDate(e.target.value)}
          />
        )}
        {!isOneTime && frequency === 'custom' && (
          <Input
            label="Custom interval (days)"
            type="number"
            min={1}
            max={3650}
            required
            value={customDays}
            onChange={(e) => setCustomDays(e.target.value)}
          />
        )}
        {editing && (
          <Select
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value as 'active' | 'paused')}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'paused', label: 'Paused' },
            ]}
          />
        )}
      </div>

      <Textarea
        label="Description (optional)"
        rows={2}
        placeholder="Notes or details for the group"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />

      {!editing && activeMembers.length > 0 && (
        <SplitCalculator
          totalAmount={Number(priceAmount) || 0}
          members={activeMembers}
          selectedIds={selectedIds}
          onSelectedIdsChange={setSelectedIds}
          shares={shares}
          onSharesChange={setShares}
        />
      )}
    </form>
  );
};

export const SubscriptionFormModal: React.FC<SubscriptionFormModalProps> = ({
  open,
  onClose,
  groupId,
  members,
  editing,
  defaultExpenseType = 'recurring',
  allowRecurring = true,
  onSaved,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editing
          ? `Edit ${editing.name}`
          : defaultExpenseType === 'one_time'
          ? 'Add shared expense'
          : 'Create subscription or expense'
      }
      description={
        editing
          ? 'Changes apply to future billing cycles.'
          : 'Set the amount, payer, and split between active group members.'
      }
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="sub-form">
            {editing
              ? 'Save changes'
              : defaultExpenseType === 'one_time'
              ? 'Add expense'
              : 'Create subscription'}
          </Button>
        </>
      }
    >
      <SubscriptionFormBody
        key={editing ? editing.id : `new-${defaultExpenseType}-${open ? 'open' : 'closed'}`}
        groupId={groupId}
        members={members}
        editing={editing}
        defaultExpenseType={defaultExpenseType}
        allowRecurring={allowRecurring}
        onClose={onClose}
        onSaved={onSaved}
      />
    </Modal>
  );
};
