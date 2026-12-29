import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Input, Select, Textarea } from '../../components/ui/FormControls';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency } from '../../utils/format';
import { EXPENSE_CATEGORIES } from '../../data/mockData';
import {
  distributePaise,
  percentageToBasisPoints,
  toPaise,
  weightToUnits,
} from '../../utils/money';
import { X, Save, Calculator, AlertCircle } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import type { ExpenseCategory, SplitMethod } from '../../types/domain';

interface GroupMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  upiHandle?: string;
}

interface FormData {
  title: string;
  amount: string;
  category: ExpenseCategory;
  date: string;
  paidBy: string;
  participants: string[];
  splitMethod: SplitMethod;
  customShares: Record<string, string>;
  percentageShares: Record<string, string>;
  shareWeights: Record<string, string>;
  description: string;
}

const SPLIT_METHODS: Array<{ value: SplitMethod; label: string }> = [
  { value: 'equal', label: 'Equal' },
  { value: 'percentage', label: 'Percentage' },
  { value: 'exact', label: 'Exact' },
  { value: 'shares', label: 'Shares' },
];

function equalPercentages(memberIds: string[]): Record<string, string> {
  if (memberIds.length === 0) return {};
  const basisPoints = distributePaise(10000, Array(memberIds.length).fill(1));
  return Object.fromEntries(memberIds.map((id, index) => [id, (basisPoints[index] / 100).toFixed(2)]));
}

export const AddExpensePage: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [payerMode, setPayerMode] = useState<'single' | 'multiple'>('single');
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});

  const [formData, setFormData] = useState<FormData>({
    title: '',
    amount: '',
    category: 'food',
    date: new Date().toISOString().split('T')[0],
    paidBy: '',
    participants: [],
    splitMethod: 'equal',
    customShares: {},
    percentageShares: {},
    shareWeights: {},
    description: '',
  });

  const loadMembers = React.useCallback(async () => {
    if (!groupId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const memberList = await apiClient.listGroupMembers(groupId);
      setMembers(memberList);
      const currentMember = memberList.find((m: { userId: string }) => m.userId === user?.id) || memberList[0];
      const allIds = memberList.map((member) => member.id);
      setFormData((prev) => ({
        ...prev,
        paidBy: currentMember?.id || '',
        participants: allIds,
        percentageShares: equalPercentages(allIds),
        shareWeights: Object.fromEntries(allIds.map((id) => [id, '1'])),
        customShares: Object.fromEntries(allIds.map((id) => [id, ''])),
      }));
      setPayerAmounts({});
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load group members');
    } finally {
      setLoading(false);
    }
  }, [groupId, user]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const totalPaise = toPaise(formData.amount) ?? 0;

  const sharesPaise = (() => {
    const count = formData.participants.length;
    if (count === 0 || totalPaise <= 0) return {} as Record<string, number>;

    if (formData.splitMethod === 'equal') {
      const amounts = distributePaise(totalPaise, Array(count).fill(1));
      return Object.fromEntries(formData.participants.map((id, index) => [id, amounts[index]]));
    }

    if (formData.splitMethod === 'percentage') {
      const basisPoints = formData.participants.map((id) => percentageToBasisPoints(formData.percentageShares[id] ?? '0'));
      if (basisPoints.some((value) => value === null)) return {} as Record<string, number>;
      const numeric = basisPoints as number[];
      if (numeric.reduce((sum, value) => sum + value, 0) !== 10000) return {} as Record<string, number>;
      const amounts = distributePaise(totalPaise, numeric);
      return Object.fromEntries(formData.participants.map((id, index) => [id, amounts[index]]));
    }

    if (formData.splitMethod === 'shares') {
      const units = formData.participants.map((id) => weightToUnits(formData.shareWeights[id] ?? '0'));
      if (units.some((value) => value === null)) return {} as Record<string, number>;
      const numeric = units as number[];
      const amounts = distributePaise(totalPaise, numeric);
      return Object.fromEntries(formData.participants.map((id, index) => [id, amounts[index]]));
    }

    // exact and legacy custom
    const amounts: Record<string, number> = {};
    for (const id of formData.participants) {
      const paise = toPaise(formData.customShares[id] ?? '0');
      if (paise === null) return {} as Record<string, number>;
      amounts[id] = paise;
    }
    return amounts;
  })();

  const totalSharesPaise = Object.values(sharesPaise).reduce((sum, value) => sum + value, 0);
  const sharesMatch = totalPaise > 0 && totalSharesPaise === totalPaise;

  const individualPayers = members
    .map((member) => ({ memberId: member.id, amountPaise: toPaise(payerAmounts[member.id] ?? '0') ?? -1 }))
    .filter((row) => row.amountPaise > 0);
  const payerTotalPaise = individualPayers.reduce((sum, row) => sum + row.amountPaise, 0);
  const payersValid = payerMode === 'single'
    ? Boolean(formData.paidBy)
    : individualPayers.length > 0 && payerTotalPaise === totalPaise;

  const isValid = Boolean(
    formData.title.trim()
    && totalPaise > 0
    && formData.participants.length > 0
    && sharesMatch
    && payersValid,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || submitting) return;
    setSubmitting(true);
    try {
      const exactShares = formData.splitMethod === 'exact'
        ? Object.fromEntries(formData.participants.map((id) => [id, (sharesPaise[id] / 100).toFixed(2)]))
        : undefined;
      const percentageShares = formData.splitMethod === 'percentage'
        ? Object.fromEntries(formData.participants.map((id) => [id, formData.percentageShares[id] || '0']))
        : undefined;
      const shareWeights = formData.splitMethod === 'shares'
        ? Object.fromEntries(formData.participants.map((id) => [id, formData.shareWeights[id] || '0']))
        : undefined;

      await apiClient.createExpense({
        groupId: groupId!,
        title: formData.title.trim(),
        amount: totalPaise / 100,
        category: formData.category,
        date: new Date(formData.date).toISOString(),
        paidBy: payerMode === 'single' ? formData.paidBy : individualPayers[0]?.memberId,
        payers: payerMode === 'multiple'
          ? individualPayers.map((row) => ({
            memberId: row.memberId,
            amount: (row.amountPaise / 100).toFixed(2),
          }))
          : undefined,
        participants: formData.participants,
        splitMethod: formData.splitMethod,
        customShares: exactShares,
        percentageShares,
        shareWeights,
        description: formData.description.trim() || undefined,
      });
      navigate(`/member/groups/${groupId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create expense';
      showToast({
        variant: 'error',
        title: 'Failed to create expense',
        description: message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleParticipant = (memberId: string) => {
    setFormData((prev) => {
      const isSelected = prev.participants.includes(memberId);
      const participants = isSelected
        ? prev.participants.filter((id) => id !== memberId)
        : [...prev.participants, memberId];
      return {
        ...prev,
        participants,
        percentageShares: prev.splitMethod === 'percentage'
          ? equalPercentages(participants)
          : prev.percentageShares,
        shareWeights: prev.splitMethod === 'shares'
          ? Object.fromEntries(participants.map((id) => [id, prev.shareWeights[id] || '1']))
          : prev.shareWeights,
      };
    });
  };

  const handleSplitMethodChange = (method: SplitMethod) => {
    setFormData((prev) => {
      if (method === 'percentage') {
        return { ...prev, splitMethod: method, percentageShares: equalPercentages(prev.participants) };
      }
      if (method === 'shares') {
        return {
          ...prev,
          splitMethod: method,
          shareWeights: Object.fromEntries(prev.participants.map((id) => [id, prev.shareWeights[id] || '1'])),
        };
      }
      if (method === 'exact' || method === 'custom') {
        const amountPaise = toPaise(prev.amount) ?? 0;
        const currentShares = prev.splitMethod === 'equal' && amountPaise > 0
          ? distributePaise(amountPaise, Array(prev.participants.length).fill(1))
          : null;
        return {
          ...prev,
          splitMethod: method,
          customShares: Object.fromEntries(prev.participants.map((id, index) => [
            id,
            currentShares ? (currentShares[index] / 100).toFixed(2) : (toPaise(prev.customShares[id] ?? '0') === null ? '' : (toPaise(prev.customShares[id] ?? '0')! / 100).toFixed(2)),
          ])),
        };
      }
      return { ...prev, splitMethod: method };
    });
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-3xl mx-auto">
        <EmptyState
          icon={<AlertCircle className="h-5 w-5 text-on-surface-variant" />}
          title="Unable to load members"
          description={loadError}
          action={<Button onClick={loadMembers}>Retry</Button>}
        />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Add Expense"
        subtitle="Split costs with your group"
        actions={
          <Button variant="ghost" onClick={() => navigate(-1)} leftIcon={<X className="h-4 w-4" />}>
            Cancel
          </Button>
        }
      />

      <form onSubmit={handleSubmit} className="space-y-gutter-lg">
        {/* Basic Info */}
        <Card>
          <CardHeader>
            <span className="text-title-md font-title text-on-surface">Expense Details</span>
          </CardHeader>
          <CardContent className="space-y-gutter-md">
            <Input
              label="Title"
              placeholder="e.g. Dinner at The Black Pearl"
              value={formData.title}
              onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
              required
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Input
                label="Amount (₹)"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={formData.amount}
                onChange={(e) => setFormData((prev) => ({ ...prev, amount: e.target.value }))}
                required
              />
              <Select
                label="Category"
                options={EXPENSE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
                value={formData.category}
                onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value as ExpenseCategory }))}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Input
                label="Date"
                type="date"
                value={formData.date}
                onChange={(e) => setFormData((prev) => ({ ...prev, date: e.target.value }))}
              />
            </div>

            <Textarea
              label="Description (optional)"
              placeholder="Add a note about this expense..."
              value={formData.description}
              onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
              rows={2}
            />
          </CardContent>
        </Card>

        {/* Paid By */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="text-title-md font-title text-on-surface">Paid By</span>
              <div className="flex gap-gutter-xs bg-surface-container-lowest rounded-lg p-1">
                {(['single', 'multiple'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setPayerMode(mode);
                      if (mode === 'multiple' && formData.paidBy && totalPaise > 0 && Object.keys(payerAmounts).length === 0) {
                        setPayerAmounts({ [formData.paidBy]: (totalPaise / 100).toFixed(2) });
                      }
                    }}
                    aria-pressed={payerMode === mode}
                    className={[
                      'min-h-9 px-gutter-sm rounded-md text-label-sm font-label transition-colors',
                      payerMode === mode
                        ? 'bg-accent text-on-accent'
                        : 'text-on-surface-variant hover:text-on-surface',
                    ].join(' ')}
                  >
                    {mode === 'single' ? 'One payer' : 'Multiple payers'}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {payerMode === 'single' ? (
              <div className="flex flex-wrap gap-gutter-sm">
                {members.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, paidBy: member.id }))}
                    aria-pressed={formData.paidBy === member.id}
                    className={[
                      'flex min-h-11 max-w-full items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-lg border transition-colors duration-state-change',
                      formData.paidBy === member.id
                        ? 'border-accent bg-accent-tint text-on-accent-tint'
                        : 'border-outline-variant text-on-surface hover:bg-surface-container-lowest',
                    ].join(' ')}
                  >
                    <Avatar name={member.name} size="sm" />
                    <span className="truncate font-medium">{member.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-gutter-sm">
                <p className="text-body-sm text-on-surface-variant">
                  Enter how much each member paid. The total must equal {formatCurrency(totalPaise / 100)}.
                </p>
                {members.map((member) => (
                  <div key={member.id} className="flex items-center justify-between gap-gutter-md p-gutter-sm rounded-lg bg-surface-container-lowest">
                    <div className="flex min-w-0 items-center gap-gutter-sm">
                      <Avatar name={member.name} size="sm" />
                      <span className="truncate text-body-sm font-medium text-on-surface">{member.name}</span>
                    </div>
                    <Input
                      aria-label={`Amount paid by ${member.name}`}
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={payerAmounts[member.id] ?? ''}
                      onChange={(e) => setPayerAmounts((prev) => ({ ...prev, [member.id]: e.target.value }))}
                      className="w-28 text-right"
                    />
                  </div>
                ))}
                <p className={`text-body-sm ${payerTotalPaise === totalPaise && payerTotalPaise > 0 ? 'text-success' : 'text-danger'}`}>
                  Payer total: {formatCurrency(payerTotalPaise / 100)} / {formatCurrency(totalPaise / 100)}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Participants */}
        <Card>
          <CardHeader>
            <span className="text-title-md font-title text-on-surface">Participants</span>
          </CardHeader>
          <CardContent>
            <p className="text-body-sm text-on-surface-variant mb-gutter-md">
              Select who participated. Excluded members are not charged.
            </p>
            <div className="flex flex-wrap gap-gutter-sm">
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => toggleParticipant(member.id)}
                  aria-pressed={formData.participants.includes(member.id)}
                  className={[
                    'flex min-h-11 max-w-full items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-lg border transition-colors duration-state-change',
                    formData.participants.includes(member.id)
                      ? 'border-accent bg-accent-tint text-on-accent-tint'
                      : 'border-outline-variant text-on-surface hover:bg-surface-container-lowest',
                  ].join(' ')}
                >
                  <Avatar name={member.name} size="sm" />
                  <span className="truncate font-medium">{member.name}</span>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Split Method */}
        <Card>
          <CardHeader>
            <div className="flex flex-col items-start gap-gutter-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="text-title-md font-title text-on-surface">Split Method</span>
              <div className="flex items-center gap-gutter-sm">
                <Calculator className="h-4 w-4 text-on-surface-variant" />
                <span className="text-body-sm text-on-surface-variant">
                  Total: {formatCurrency(totalSharesPaise / 100)} / {formatCurrency(totalPaise / 100)}
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-gutter-md">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
              {SPLIT_METHODS.map((method) => (
                <button
                  key={method.value}
                  type="button"
                  onClick={() => handleSplitMethodChange(method.value)}
                  aria-pressed={formData.splitMethod === method.value}
                  className={[
                    'min-h-11 flex items-center justify-center px-gutter-sm rounded-lg border transition-colors duration-state-change font-label text-body-sm',
                    formData.splitMethod === method.value
                      ? 'border-accent bg-accent-tint text-on-accent-tint'
                      : 'border-outline-variant text-on-surface hover:bg-surface-container-lowest',
                  ].join(' ')}
                >
                  {method.label}
                </button>
              ))}
            </div>

            {/* Live Calculation */}
            <div className="bg-surface-container-lowest rounded-lg p-gutter-md">
              <p className="text-label-md font-label text-on-surface-variant mb-gutter-sm">
                {formData.splitMethod === 'equal' && 'Equal split calculation:'}
                {formData.splitMethod === 'percentage' && 'Enter a percentage for each participant (total 100%):'}
                {formData.splitMethod === 'exact' && 'Enter the exact amount for each participant:'}
                {formData.splitMethod === 'shares' && 'Enter share weights, for example 2 : 1 : 1:'}
                {formData.splitMethod === 'custom' && 'Enter custom amounts:'}
              </p>
              <div className="space-y-gutter-xs">
                {formData.participants.map((memberId) => {
                  const member = members.find((m) => m.id === memberId);
                  const sharePaise = sharesPaise[memberId] ?? 0;
                  const isSinglePayer = payerMode === 'single' && formData.paidBy === memberId;
                  const paidPaise = payerMode === 'multiple'
                    ? (toPaise(payerAmounts[memberId] ?? '0') ?? 0)
                    : isSinglePayer ? totalPaise : 0;

                  return (
                    <div
                      key={memberId}
                      className="flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-sm rounded-md bg-surface-container-low"
                    >
                      <div className="flex min-w-0 items-center gap-gutter-sm">
                        <Avatar name={member?.name || 'Unknown'} size="sm" />
                        <div className="min-w-0">
                          <p className="text-body-sm font-medium text-on-surface truncate">{member?.name}</p>
                          <p className="text-body-xs text-on-surface-variant">
                            {isSinglePayer || paidPaise > 0
                              ? `Paid ${formatCurrency(paidPaise / 100)}`
                              : `Share ${formatCurrency(sharePaise / 100)}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-gutter-sm">
                        {formData.splitMethod === 'percentage' && member && (
                          <div className="flex items-center gap-1">
                            <Input
                              aria-label={`Percentage for ${member.name}`}
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              value={formData.percentageShares[memberId] ?? ''}
                              onChange={(e) => setFormData((prev) => ({
                                ...prev,
                                percentageShares: { ...prev.percentageShares, [memberId]: e.target.value },
                              }))}
                              className="w-20 text-right"
                            />
                            <span className="text-body-sm text-on-surface-variant">%</span>
                          </div>
                        )}
                        {formData.splitMethod === 'shares' && member && (
                          <div className="flex items-center gap-1">
                            <Input
                              aria-label={`Weight for ${member.name}`}
                              type="number"
                              step="0.01"
                              min="0"
                              value={formData.shareWeights[memberId] ?? ''}
                              onChange={(e) => setFormData((prev) => ({
                                ...prev,
                                shareWeights: { ...prev.shareWeights, [memberId]: e.target.value },
                              }))}
                              className="w-20 text-right"
                            />
                            <span className="text-body-xs text-on-surface-variant">shares</span>
                          </div>
                        )}
                        {(formData.splitMethod === 'exact' || formData.splitMethod === 'custom') && member && (
                          <div className="flex items-center gap-1">
                            <span className="text-body-sm text-on-surface-variant">₹</span>
                            <Input
                              aria-label={`Amount for ${member.name}`}
                              type="number"
                              step="0.01"
                              min="0"
                              value={formData.customShares[memberId] ?? ''}
                              onChange={(e) => setFormData((prev) => ({
                                ...prev,
                                customShares: { ...prev.customShares, [memberId]: e.target.value },
                              }))}
                              className="w-24 text-right"
                            />
                          </div>
                        )}
                        <span className="min-w-[72px] text-right text-body-sm font-medium text-on-surface money tabular-nums">
                          {formatCurrency(sharePaise / 100)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between mt-gutter-sm pt-gutter-sm border-t border-outline-variant">
                <span className="text-label-md font-label text-on-surface">Total shares</span>
                <span className={`text-title-md font-title money tabular-nums ${sharesMatch ? 'text-on-surface' : 'text-danger'}`}>
                  {formatCurrency(totalSharesPaise / 100)}
                </span>
              </div>
            </div>

            {!sharesMatch && totalPaise > 0 && formData.participants.length > 0 && (
              <p className="text-body-sm text-danger flex items-center gap-gutter-sm">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {formData.splitMethod === 'percentage' && Object.values(sharesPaise).length === 0
                  ? 'Percentages must add up to exactly 100%.'
                  : `Shares must add up to the expense amount (${formatCurrency(totalPaise / 100)}).`}
              </p>
            )}
            {!payersValid && totalPaise > 0 && (
              <p className="text-body-sm text-danger flex items-center gap-gutter-sm">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Payer amounts must add up to the expense amount.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Submit */}
        <div className="flex gap-gutter-md pt-gutter-md">
          <Button variant="tertiary" onClick={() => navigate(-1)} className="flex-1">
            Cancel
          </Button>
          <Button type="submit" loading={submitting} className="flex-1" disabled={submitting || !isValid}>
            <Save className="h-4 w-4" />
            Create Expense
          </Button>
        </div>
      </form>
    </div>
  );
};
