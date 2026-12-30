import React, { useEffect, useId, useMemo, useState } from 'react';
import { ArrowRight, Smartphone } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { Input, Select } from './FormControls';
import { formatCurrency, formatShortDate } from '../../utils/format';
import type { NettedBreakdownItem, PaymentMethod, Settlement } from '../../types/domain';

export interface NettedSettlementConfirmPayload {
  amount: number;
  method: PaymentMethod;
  reference?: string;
  notes?: string;
  idempotencyKey: string;
}

interface NettedSettlementConfirmDialogProps {
  open: boolean;
  settlement: Settlement | null;
  currentMemberId?: string | null;
  onClose: () => void;
  onConfirm: (payload: NettedSettlementConfirmPayload) => Promise<void>;
}

const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank transfer' },
];

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function payableRemainingFor(settlement: Settlement): number {
  if (settlement.payableRemainingAmount !== undefined) {
    return Math.max(0, Number(settlement.payableRemainingAmount));
  }
  const reserved = (settlement.awaitingPayments ?? [])
    .filter((payment) => payment.status === 'awaiting_confirmation')
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  return Math.max(0, Number(settlement.amount) - reserved);
}

function getPaymentLink(handle: string, amount: number, receiverName: string, note: string): string {
  const params = new URLSearchParams({
    pa: handle,
    pn: receiverName,
    am: amount.toFixed(2),
    cu: 'INR',
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}

function statusLabel(item: NettedBreakdownItem): string {
  const key = String(item.paymentStatus || '').toUpperCase();
  if (key === 'PAID') return 'Settled';
  if (key === 'AWAITING_CONFIRMATION') return 'Awaiting confirmation';
  if (key === 'PARTIAL') return 'Partially paid';
  if (key === 'UNPAID') return 'Unpaid';
  if ((item.pendingAmount ?? 0) > 0) return 'Awaiting confirmation';
  if ((item.confirmedAmount ?? 0) > 0) return 'Partially paid';
  return 'Unpaid';
}

export const NettedSettlementConfirmDialog: React.FC<NettedSettlementConfirmDialogProps> = ({
  open,
  settlement,
  currentMemberId,
  onClose,
  onConfirm,
}) => {
  const formId = useId();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const payable = settlement ? payableRemainingFor(settlement) : 0;
  const hasUpi = Boolean(settlement?.toMember?.upiHandle);

  useEffect(() => {
    if (!open || !settlement) return;
    setAmount(payable > 0 ? String(payable) : '');
    setMethod(settlement.toMember?.upiHandle ? 'upi' : 'cash');
    setReference('');
    setNotes('');
    setIdempotencyKey(createIdempotencyKey());
    setError(null);
    setSubmitting(false);
    // Reset only when the dialog opens for a different consolidated settlement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, settlement?.id]);

  const breakdown = settlement?.breakdown ?? [];
  const obligationCount = breakdown.length;
  const isDebtor = !currentMemberId || settlement?.fromMemberId === currentMemberId;
  const methodOptions = useMemo(
    () =>
      paymentMethods
        .filter((option) => option.value !== 'upi' || hasUpi)
        .map((option) => ({ value: option.value, label: option.label })),
    [hasUpi],
  );

  if (!settlement) return null;

  const submit = async () => {
    if (submitting) return;
    setError(null);

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (numericAmount > payable) {
      setError(`Enter an amount within the remaining balance of ${formatCurrency(payable)}.`);
      return;
    }
    if (method === 'upi' && !hasUpi) {
      setError('Recipient has no UPI ID. Choose cash or bank transfer.');
      return;
    }
    if (!isDebtor) {
      setError('Only the debtor can report this payment.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm({
        amount: Math.round(numericAmount * 100) / 100,
        method,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to report payment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Confirm settlement"
      description={
        obligationCount > 0
          ? `${obligationCount} ${obligationCount === 1 ? 'obligation' : 'obligations'} grouped into one payment`
          : 'Review the payment before you report it.'
      }
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void submit()}
            loading={submitting}
            disabled={payable <= 0 || !isDebtor}
          >
            I’ve paid — report payment
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="space-y-gutter-md"
      >
        {/* Members and total */}
        <div className="rounded-lg border border-outline-variant bg-surface-container-low p-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <div className="min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">Debtor</p>
                <p className="truncate text-body-md font-medium text-on-surface">
                  {settlement.fromMemberName || settlement.fromMember?.name || 'Member'}
                </p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">Creditor</p>
                <p className="truncate text-body-md font-medium text-on-surface">
                  {settlement.toMemberName || settlement.toMember?.name || 'Member'}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-label-sm font-label text-on-surface-variant">Total amount</p>
              <p className="text-title-lg font-title text-on-surface money tabular-nums">
                {formatCurrency(Number(settlement.amount))}
              </p>
            </div>
          </div>
          {settlement.groupName || settlement.group?.name ? (
            <p className="mt-2 text-body-xs text-on-surface-variant">
              Group: {settlement.groupName || settlement.group?.name}
            </p>
          ) : null}
        </div>

        {payable <= 0 && (
          <div className="rounded-lg border border-warning/40 bg-warning-container/20 p-gutter-sm text-body-sm text-on-warning-container">
            A payment for this consolidated balance is already awaiting confirmation.
          </div>
        )}

        {/* Obligations included */}
        <div>
          <p className="text-label-lg font-label text-on-surface">Obligations included</p>
          {obligationCount > 0 ? (
            <div className="mt-2 space-y-2">
              {breakdown.map((item) => (
                <div
                  key={item.settlementId}
                  className="rounded-lg border border-outline-variant bg-surface-container-lowest p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-body-sm font-medium text-on-surface">{item.expenseTitle}</p>
                      <p className="text-body-xs text-on-surface-variant">
                        {formatShortDate(item.date)} · {item.fromMemberName} → {item.toMemberName}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-body-sm font-medium tabular-nums ${
                        item.direction === 'OFFSET' ? 'text-success' : 'text-on-surface'
                      }`}
                    >
                      {item.direction === 'OFFSET' ? '-' : '+'}
                      {formatCurrency(item.remainingAmount)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-body-xs text-on-surface-variant">
                    <span>
                      Original amount{' '}
                      <strong className="font-medium text-on-surface tabular-nums">
                        {formatCurrency(item.expenseAmount ?? item.originalAmount)}
                      </strong>
                    </span>
                    <span>
                      Outstanding share{' '}
                      <strong className="font-medium text-on-surface tabular-nums">
                        {formatCurrency(item.remainingAmount)}
                      </strong>
                    </span>
                    <span>{statusLabel(item)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-body-sm text-on-surface-variant">
              This settlement covers {formatCurrency(Number(settlement.amount))} between these two members.
            </p>
          )}
        </div>

        {/* Payment details */}
        <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
          <Select
            label="Payment method"
            options={methodOptions}
            value={method}
            onChange={(event) => setMethod(event.target.value as PaymentMethod)}
            disabled={submitting}
          />
          <Input
            label="Amount"
            type="number"
            min="0.01"
            max={payable}
            step="0.01"
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            disabled={submitting || payable <= 0}
            hint={`Remaining: ${formatCurrency(payable)}`}
          />
          <Input
            label={method === 'bank_transfer' ? 'Bank reference / UTR (optional)' : 'Reference (optional)'}
            maxLength={200}
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            disabled={submitting}
          />
          <Input
            label="Payment note (optional)"
            maxLength={300}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            disabled={submitting}
          />
        </div>

        {method === 'upi' && settlement.toMember?.upiHandle && (
          <div className="rounded-lg bg-surface-container-low p-gutter-sm text-body-sm">
            <p className="text-on-surface">
              Pay {settlement.toMemberName || settlement.toMember?.name || 'the recipient'} using UPI ID{' '}
              <strong>{settlement.toMember.upiHandle}</strong>.
            </p>
            <a
              href={getPaymentLink(
                settlement.toMember.upiHandle,
                Math.min(Number(amount) || payable, payable),
                settlement.toMemberName || settlement.toMember?.name || '',
                obligationCount > 0 ? `Settlement across ${obligationCount} obligations` : 'Group settlement',
              )}
              className="mt-2 inline-flex min-h-11 items-center gap-gutter-sm rounded-lg bg-accent px-gutter-md text-sm font-medium text-on-accent"
            >
              <Smartphone className="h-4 w-4" aria-hidden="true" />
              Open UPI app
            </a>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-danger/40 bg-danger-container/20 p-gutter-sm text-body-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <p className="text-body-xs text-on-surface-variant">
          Reporting does not complete the settlement. {settlement.toMemberName || 'The creditor'} must confirm
          receipt before group balances and pending settlements clear.
        </p>
      </form>
    </Modal>
  );
};
