import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { PageWrap, StaggerGroup, listItemVariants } from '../../components/ui/Motion';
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
import { X, Save, Calculator, AlertCircle, ScanLine, Plus, Copy, Trash2, ReceiptText } from 'lucide-react';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { CategoryIcon, detectMatchedIconLabel } from '../../components/ui/CategoryIcon';
import { useToast } from '../../context/ToastContext';
import type { ExpenseCategory, SplitMethod } from '../../types/domain';
import { previewItemSplit, type ItemChargeDraft, type ItemDraft } from '../../utils/itemSplit';
import { ReceiptScanDialog, type ReceiptScanApply } from './ReceiptScanDialog';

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
  { value: 'item', label: 'By Item' },
];

function newItemId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const EMPTY_ITEM_CHARGES: ItemChargeDraft = { tax: '', discount: '', tip: '', additionalCharge: '' };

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
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [payerMode, setPayerMode] = useState<'single' | 'multiple'>('single');
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [itemCharges, setItemCharges] = useState<ItemChargeDraft>(EMPTY_ITEM_CHARGES);
  const [scanOpen, setScanOpen] = useState(false);
  const [receiptMeta, setReceiptMeta] = useState<{ warnings: string[]; lowConfidence: boolean } | null>(null);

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

  const itemPreview = previewItemSplit(items, itemCharges);
  const isItemSplit = formData.splitMethod === 'item';
  const effectiveTotalPaise = isItemSplit ? itemPreview.totalPaise : totalPaise;
  const effectiveSharesPaise: Record<string, number> = isItemSplit ? itemPreview.shares : sharesPaise;
  const effectiveParticipants = isItemSplit ? itemPreview.participants : formData.participants;
  const totalSharesPaise = Object.values(effectiveSharesPaise).reduce((sum, value) => sum + value, 0);
  const sharesMatch = isItemSplit
    ? itemPreview.errors.length === 0 && itemPreview.sharesMatch
    : totalPaise > 0 && totalSharesPaise === totalPaise;

  const individualPayers = members
    .map((member) => ({ memberId: member.id, amountPaise: toPaise(payerAmounts[member.id] ?? '0') ?? -1 }))
    .filter((row) => row.amountPaise > 0);
  const payerTotalPaise = individualPayers.reduce((sum, row) => sum + row.amountPaise, 0);
  const payersValid = payerMode === 'single'
    ? Boolean(formData.paidBy)
    : individualPayers.length > 0 && payerTotalPaise === effectiveTotalPaise;

  const isValid = Boolean(
    formData.title.trim()
    && effectiveTotalPaise > 0
    && effectiveParticipants.length > 0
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

      const itemsPayload = isItemSplit
        ? itemPreview.items.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          unitPrice: (item.unitPricePaise / 100).toFixed(2),
          assignments: item.assignments.map((assignment) => ({ memberId: assignment.memberId })),
        }))
        : undefined;

      await apiClient.createExpense({
        groupId: groupId!,
        title: formData.title.trim(),
        amount: effectiveTotalPaise / 100,
        category: formData.category,
        date: new Date(formData.date).toISOString(),
        paidBy: payerMode === 'single' ? formData.paidBy : individualPayers[0]?.memberId,
        payers: payerMode === 'multiple'
          ? individualPayers.map((row) => ({
            memberId: row.memberId,
            amount: (row.amountPaise / 100).toFixed(2),
          }))
          : undefined,
        participants: effectiveParticipants,
        splitMethod: formData.splitMethod,
        customShares: exactShares,
        percentageShares,
        shareWeights,
        items: itemsPayload,
        taxAmount: isItemSplit && itemCharges.tax.trim() ? itemCharges.tax.trim() : undefined,
        discountAmount: isItemSplit && itemCharges.discount.trim() ? itemCharges.discount.trim() : undefined,
        tipAmount: isItemSplit && itemCharges.tip.trim() ? itemCharges.tip.trim() : undefined,
        additionalCharge: isItemSplit && itemCharges.additionalCharge.trim() ? itemCharges.additionalCharge.trim() : undefined,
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

  const addItem = () => {
    const defaultAssignees = formData.participants.length > 0
      ? formData.participants
      : formData.paidBy
        ? [formData.paidBy]
        : [];
    setItems((prev) => [
      ...prev,
      { id: newItemId(), name: '', quantity: '1', unitPrice: '', assignedMemberIds: defaultAssignees },
    ]);
  };

  const updateItem = (itemId: string, patch: Partial<ItemDraft>) => {
    setItems((prev) => prev.map((item) => (item.id === itemId ? { ...item, ...patch } : item)));
  };

  const removeItem = (itemId: string) => {
    setItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const duplicateItem = (itemId: string) => {
    setItems((prev) => {
      const source = prev.find((item) => item.id === itemId);
      if (!source) return prev;
      return [...prev, { ...source, id: newItemId(), name: `${source.name} copy` }];
    });
  };

  const toggleItemMember = (itemId: string, memberId: string) => {
    setItems((prev) => prev.map((item) => {
      if (item.id !== itemId) return item;
      const assigned = item.assignedMemberIds.includes(memberId);
      return {
        ...item,
        assignedMemberIds: assigned
          ? item.assignedMemberIds.filter((id) => id !== memberId)
          : [...item.assignedMemberIds, memberId],
      };
    }));
  };

  const handleApplyReceipt = (result: ReceiptScanApply) => {
    setReceiptMeta({ warnings: result.warnings, lowConfidence: result.lowConfidence });
    setFormData((prev) => {
      const nextDate = result.date || prev.date;
      return {
        ...prev,
        title: result.title || prev.title,
        amount: result.amount,
        date: nextDate,
        category: result.category,
        splitMethod: result.items.length > 0 ? 'item' : prev.splitMethod,
      };
    });
    if (result.items.length > 0) {
      const defaultAssignees = formData.participants.length > 0
        ? formData.participants
        : members.map((member) => member.id);
      setItems(result.items.map((item) => ({
        id: newItemId(),
        name: item.name,
        quantity: item.quantity || '1',
        unitPrice: item.unitPrice,
        assignedMemberIds: defaultAssignees,
      })));
      setItemCharges({ tax: result.tax, discount: '', tip: '', additionalCharge: '' });
    }
    showToast({
      variant: 'success',
      title: 'Receipt data added to the form',
      description: 'Review every field and item before you create the expense.',
    });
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
      <PageWrap className="max-w-4xl mx-auto space-y-gutter-lg" aria-busy="true">
        <div className="h-8 w-44 rounded-lg bg-surface-container-high shimmer" aria-hidden="true" />
        <LoadingSkeleton variant="overview" />
      </PageWrap>
    );
  }

  if (loadError) {
    return (
      <PageWrap className="max-w-3xl mx-auto">
        <EmptyState
          icon={<AlertCircle className="h-5 w-5 text-on-surface-variant" />}
          title="Unable to load members"
          description={loadError}
          action={
            <div className="flex flex-wrap items-center justify-center gap-gutter-sm">
              <Button onClick={loadMembers}>Try again</Button>
              <Button variant="tertiary" onClick={() => navigate(-1)}>Go Back</Button>
            </div>
          }
        />
      </PageWrap>
    );
  }

  if (members.length === 0) {
    return (
      <PageWrap className="max-w-3xl mx-auto">
        <EmptyState
          icon={<AlertCircle className="h-5 w-5 text-on-surface-variant" />}
          title="No members in this group"
          description="Add at least one member before you create an expense."
          action={<Button onClick={() => navigate(`/member/groups/${groupId}`)}>Back to group</Button>}
        />
      </PageWrap>
    );
  }

  return (
    <PageWrap className="max-w-3xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Add Expense"
        subtitle="Split costs with your group"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setScanOpen(true)} leftIcon={<ScanLine className="h-4 w-4" />}>
              Scan Receipt
            </Button>
            <Button variant="ghost" onClick={() => navigate(-1)} leftIcon={<X className="h-4 w-4" />}>
              Cancel
            </Button>
          </div>
        }
      />

      <PastelPanel tone="mint" className="relative overflow-hidden px-gutter-md sm:px-gutter-lg py-gutter-md">
        <PastelDecoration tone="mint" />
        <div className="relative flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-white/50 text-on-mint flex items-center justify-center shrink-0" aria-hidden="true">
            <ReceiptText className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-label-sm font-label text-on-mint/75">New expense</p>
            <p className="text-body-md font-title text-on-mint truncate">
              Add the details, then choose how to split it.
            </p>
          </div>
        </div>
      </PastelPanel>

      <ReceiptScanDialog open={scanOpen} onClose={() => setScanOpen(false)} onApply={handleApplyReceipt} />

      {receiptMeta && (formData.splitMethod === 'item' || formData.amount) && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: 'easeOut' }}
          className={`rounded-lg border p-3 flex items-start gap-2 ${receiptMeta.lowConfidence ? 'border-warning/50 bg-warning/5' : 'border-outline-variant bg-surface-container-lowest'}`}
        >
          <AlertCircle className={`h-4 w-4 shrink-0 mt-0.5 ${receiptMeta.lowConfidence ? 'text-warning' : 'text-on-surface-variant'}`} aria-hidden="true" />
          <div className="min-w-0 text-body-sm">
            <p className="font-medium text-on-surface">Receipt data applied — review before saving</p>
            <p className="text-on-surface-variant">
              {receiptMeta.lowConfidence
                ? 'OCR confidence was low. Check the amount, date and every item.'
                : 'Check the merchant, date, amount and items. OCR can make mistakes.'}
            </p>
            {receiptMeta.warnings.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-body-xs text-on-surface-variant">
                {receiptMeta.warnings.slice(0, 4).map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={() => setReceiptMeta(null)}
            aria-label="Dismiss receipt notes"
            className="ml-auto min-h-8 min-w-8 rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center justify-center shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </motion.div>
      )}

      <form onSubmit={handleSubmit} className="space-y-gutter-lg">
        {/* Basic Info */}
        <Card>
          <CardHeader>
            <span className="text-title-md font-title text-on-surface">Expense Details</span>
          </CardHeader>
          <CardContent className="space-y-gutter-md">
            <div className="space-y-2">
              <Input
                label="Title"
                placeholder="e.g. Zepto groceries, Flipkart order, or Dinner"
                value={formData.title}
                onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                required
              />
              {(() => {
                const detectedLabel = detectMatchedIconLabel(formData.title);
                if (!detectedLabel) return null;
                return (
                  <div className="inline-flex items-center gap-2 rounded-full border border-outline-variant/70 bg-surface-container-low px-2.5 py-1 text-label-sm font-label text-on-surface">
                    <CategoryIcon title={formData.title} className="h-5 w-5 shrink-0" />
                    <span>{detectedLabel} icon will be added</span>
                  </div>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <Input
                label="Amount (₹)"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={isItemSplit ? (effectiveTotalPaise / 100).toFixed(2) : formData.amount}
                onChange={(e) => setFormData((prev) => ({ ...prev, amount: e.target.value }))}
                readOnly={isItemSplit}
                required={!isItemSplit}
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
                      if (mode === 'multiple' && formData.paidBy && effectiveTotalPaise > 0 && Object.keys(payerAmounts).length === 0) {
                        setPayerAmounts({ [formData.paidBy]: (effectiveTotalPaise / 100).toFixed(2) });
                      }
                    }}
                    aria-pressed={payerMode === mode}
                    className={[
                      'min-h-11 sm:min-h-9 px-gutter-sm rounded-md text-label-sm font-label transition-colors',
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
                  Enter how much each member paid. The total must equal {formatCurrency(effectiveTotalPaise / 100)}.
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
                <p className={`text-body-sm ${payerTotalPaise === effectiveTotalPaise && payerTotalPaise > 0 ? 'text-success' : 'text-danger'}`}>
                  Payer total: {formatCurrency(payerTotalPaise / 100)} / {formatCurrency(effectiveTotalPaise / 100)}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Participants */}
        <Card>
          <CardHeader>
            <span className="text-title-md font-title text-on-surface">
              {isItemSplit ? 'Participants (from item assignments)' : 'Participants'}
            </span>
          </CardHeader>
          <CardContent>
            {isItemSplit ? (
              <div className="space-y-gutter-sm">
                <p className="text-body-sm text-on-surface-variant">
                  In item-level split, participants are the members assigned to at least one item. Edit the assignments in the Items section below.
                </p>
                {itemPreview.participants.length === 0 ? (
                  <p className="text-body-sm text-danger">No members are assigned yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-gutter-sm">
                    {itemPreview.participants.map((memberId) => {
                      const member = members.find((m) => m.id === memberId);
                      return (
                        <span key={memberId} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-accent bg-accent-tint text-on-accent-tint text-body-sm">
                          <Avatar name={member?.name || 'Unknown'} size="sm" />
                          {member?.name || 'Unknown'}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <>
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
              </>
            )}
          </CardContent>
        </Card>

        {isItemSplit && (
          <Card>
            <CardHeader>
              <div className="flex flex-col items-start gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="text-title-md font-title text-on-surface">Items &amp; Charges</span>
                  <p className="text-body-xs text-on-surface-variant mt-0.5">
                    Assign each item to one or more members. Item cost is split equally among its assigned members.
                  </p>
                </div>
                <Button type="button" variant="secondary" size="sm" onClick={addItem} leftIcon={<Plus className="h-4 w-4" />}>
                  Add item
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-gutter-md">
              {items.length === 0 ? (
                <div className="rounded-lg border border-dashed border-outline-variant bg-surface-container-lowest p-5 text-center">
                  <p className="text-body-sm text-on-surface">No items yet</p>
                  <p className="text-body-xs text-on-surface-variant mt-1">Add items from the bill, or scan a receipt.</p>
                  <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={addItem} leftIcon={<Plus className="h-4 w-4" />}>
                    Add first item
                  </Button>
                </div>
              ) : (
                <div className="space-y-gutter-sm">
                  {items.map((item, index) => {
                    const qty = Number(item.quantity);
                    const unitPaise = toPaise(item.unitPrice) ?? 0;
                    const lineTotalPaise = Number.isFinite(qty) && qty > 0 ? qty * unitPaise : 0;
                    return (
                      <div key={item.id} className="rounded-lg border border-outline-variant bg-surface-container-lowest p-3 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-label-md font-label text-on-surface-variant">Item {index + 1}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => duplicateItem(item.id)}
                              aria-label={`Duplicate item ${index + 1}`}
                              title="Duplicate item"
                              className="h-11 w-11 shrink-0 rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center justify-center"
                            >
                              <Copy className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              aria-label={`Remove item ${index + 1}`}
                              title="Remove item"
                              className="h-11 w-11 shrink-0 rounded-md text-on-surface-variant hover:text-danger hover:bg-surface-container flex items-center justify-center"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_90px_130px_110px] gap-2 items-end">
                          <Input
                            label="Item name"
                            placeholder="e.g. Pizza"
                            value={item.name}
                            onChange={(e) => updateItem(item.id, { name: e.target.value })}
                          />
                          <Input
                            label="Qty"
                            type="number"
                            min="1"
                            step="1"
                            value={item.quantity}
                            onChange={(e) => updateItem(item.id, { quantity: e.target.value })}
                          />
                          <Input
                            label="Unit price (₹)"
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={item.unitPrice}
                            onChange={(e) => updateItem(item.id, { unitPrice: e.target.value })}
                          />
                          <div className="pb-2 text-right sm:text-right">
                            <p className="text-body-xs text-on-surface-variant">Item total</p>
                            <p className="text-body-sm font-medium text-on-surface money tabular-nums">{formatCurrency(lineTotalPaise / 100)}</p>
                          </div>
                        </div>
                        <div>
                          <p className="text-body-xs text-on-surface-variant mb-1.5">Assign to members</p>
                          <div className="flex flex-wrap gap-2">
                            {members.map((member) => {
                              const assigned = item.assignedMemberIds.includes(member.id);
                              return (
                                <button
                                  key={member.id}
                                  type="button"
                                  onClick={() => toggleItemMember(item.id, member.id)}
                                  aria-pressed={assigned}
                                  className={[
                                    'inline-flex items-center gap-1.5 min-h-11 sm:min-h-9 px-2.5 rounded-lg border text-body-xs font-medium transition-colors',
                                    assigned
                                      ? 'border-accent bg-accent-tint text-on-accent-tint'
                                      : 'border-outline-variant text-on-surface-variant hover:bg-surface-container',
                                  ].join(' ')}
                                >
                                  <Avatar name={member.name} size="sm" />
                                  {member.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-lg bg-surface-container-lowest p-gutter-md space-y-gutter-sm">
                <p className="text-label-md font-label text-on-surface-variant">Taxes, discount, tip and extra charges</p>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
                  <Input
                    label="Tax (₹)"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={itemCharges.tax}
                    onChange={(e) => setItemCharges((prev) => ({ ...prev, tax: e.target.value }))}
                  />
                  <Input
                    label="Discount (₹)"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={itemCharges.discount}
                    onChange={(e) => setItemCharges((prev) => ({ ...prev, discount: e.target.value }))}
                  />
                  <Input
                    label="Tip (₹)"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={itemCharges.tip}
                    onChange={(e) => setItemCharges((prev) => ({ ...prev, tip: e.target.value }))}
                  />
                  <Input
                    label="Other charge (₹)"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={itemCharges.additionalCharge}
                    onChange={(e) => setItemCharges((prev) => ({ ...prev, additionalCharge: e.target.value }))}
                  />
                </div>
                <p className="text-body-xs text-on-surface-variant">
                  Charges and discount are shared in proportion to each member's item value. Rounding is done in paise so shares always add up to the exact total.
                </p>

                <div className="space-y-1 pt-2 border-t border-outline-variant text-body-sm">
                  <div className="flex justify-between text-on-surface-variant">
                    <span>Items subtotal</span>
                    <span className="tabular-nums">{formatCurrency(itemPreview.subtotalPaise / 100)}</span>
                  </div>
                  {itemPreview.taxPaise > 0 && (
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Tax</span>
                      <span className="tabular-nums">+ {formatCurrency(itemPreview.taxPaise / 100)}</span>
                    </div>
                  )}
                  {itemPreview.tipPaise > 0 && (
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Tip</span>
                      <span className="tabular-nums">+ {formatCurrency(itemPreview.tipPaise / 100)}</span>
                    </div>
                  )}
                  {itemPreview.additionalChargePaise > 0 && (
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Other charge</span>
                      <span className="tabular-nums">+ {formatCurrency(itemPreview.additionalChargePaise / 100)}</span>
                    </div>
                  )}
                  {itemPreview.discountPaise > 0 && (
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Discount</span>
                      <span className="tabular-nums">− {formatCurrency(itemPreview.discountPaise / 100)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1 border-t border-outline-variant font-medium text-on-surface">
                    <span>Final total</span>
                    <span className="tabular-nums">{formatCurrency(itemPreview.totalPaise / 100)}</span>
                  </div>
                </div>
                {itemPreview.errors.length > 0 && (
                  <ul className="space-y-1 text-body-sm text-danger list-disc pl-5">
                    {itemPreview.errors.map((error, index) => (
                      <li key={index}>{error}</li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Split Method */}
        <Card>
          <CardHeader>
            <div className="flex flex-col items-start gap-gutter-xs sm:flex-row sm:items-center sm:justify-between">
              <span className="text-title-md font-title text-on-surface">Split Method</span>
              <div className="flex items-center gap-gutter-sm">
                <Calculator className="h-4 w-4 text-on-surface-variant" />
                <span className="text-body-sm text-on-surface-variant">
                  Total: {formatCurrency(totalSharesPaise / 100)} / {formatCurrency(effectiveTotalPaise / 100)}
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-gutter-md">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-gutter-sm">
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
                {formData.splitMethod === 'item' && 'Member shares from item assignments and proportional charges:'}
              </p>
              <StaggerGroup respectReducedMotion className="space-y-gutter-xs">
                {effectiveParticipants.map((memberId) => {
                  const member = members.find((m) => m.id === memberId);
                  const sharePaise = effectiveSharesPaise[memberId] ?? 0;
                  const isSinglePayer = payerMode === 'single' && formData.paidBy === memberId;
                  const paidPaise = payerMode === 'multiple'
                    ? (toPaise(payerAmounts[memberId] ?? '0') ?? 0)
                    : isSinglePayer ? effectiveTotalPaise : 0;

                  return (
                    <motion.div
                      key={memberId}
                      variants={listItemVariants}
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
                    </motion.div>
                  );
                })}
              </StaggerGroup>
              <div className="flex items-center justify-between mt-gutter-sm pt-gutter-sm border-t border-outline-variant">
                <span className="text-label-md font-label text-on-surface">Total shares</span>
                <span className={`text-title-md font-title money tabular-nums ${sharesMatch ? 'text-on-surface' : 'text-danger'}`}>
                  {formatCurrency(totalSharesPaise / 100)}
                </span>
              </div>
            </div>

            {!sharesMatch && effectiveTotalPaise > 0 && effectiveParticipants.length > 0 && (
              <p className="text-body-sm text-danger flex items-center gap-gutter-sm">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {isItemSplit
                  ? 'Fix the item split errors above so member shares equal the final total.'
                  : formData.splitMethod === 'percentage' && Object.values(sharesPaise).length === 0
                    ? 'Percentages must add up to exactly 100%.'
                    : `Shares must add up to the expense amount (${formatCurrency(effectiveTotalPaise / 100)}).`}
              </p>
            )}
            {isItemSplit && itemPreview.participants.length > 0 && !itemPreview.sharesMatch && itemPreview.errors.length === 0 && itemPreview.totalPaise > 0 && (
              <p className="text-body-sm text-danger flex items-center gap-gutter-sm">
                <AlertCircle className="h-4 w-4 shrink-0" />
                Member shares do not match the final total yet.
              </p>
            )}
            {!payersValid && effectiveTotalPaise > 0 && (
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
    </PageWrap>
  );
};
