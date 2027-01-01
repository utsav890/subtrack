import React, { useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Info, Smartphone } from 'lucide-react';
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

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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

function statusPillClass(item: NettedBreakdownItem): string {
  const label = statusLabel(item);
  if (label === 'Awaiting confirmation') return 'bg-warning-container text-on-warning-container';
  if (label === 'Unpaid') return 'bg-surface-container-high text-on-surface-variant';
  if (label === 'Partially paid') return 'bg-surface-container-high text-on-surface-variant';
  return 'bg-success-container text-on-success-container';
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

  const debtorName = settlement.fromMemberName || settlement.fromMember?.name || 'Member';
  const creditorName = settlement.toMemberName || settlement.toMember?.name || 'Member';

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
        <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end">
          <Button
            variant="tertiary"
            onClick={onClose}
            disabled={submitting}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void submit()}
            loading={submitting}
            disabled={payable <= 0 || !isDebtor}
            className="w-full sm:w-auto"
          >
            I’ve paid — report payment
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="space-y-5"
      >
        {/* Members and total */}
        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-low">
          <div className="flex items-center gap-3 p-4">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-container-high text-label-md font-label text-on-surface"
              >
                {initialsOf(debtorName)}
              </span>
              <div className="min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">Debtor</p>
                <p className="truncate text-body-md font-medium text-on-surface">{debtorName}</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-on-surface-variant" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-label-md font-label text-on-surface"
              >
                {initialsOf(creditorName)}
              </span>
              <div className="min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">Creditor</p>
                <p className="truncate text-body-md font-medium text-on-surface">{creditorName}</p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/70 bg-surface-container-lowest px-4 py-3">
            <div className="min-w-0">
              <p className="text-label-sm font-label text-on-surface-variant">Total amount</p>
              {settlement.groupName || settlement.group?.name ? (
                <p className="mt-0.5 truncate text-body-xs text-on-surface-variant">
                  Group: {settlement.groupName || settlement.group?.name}
                </p>
              ) : null}
            </div>
            <p className="text-title-lg font-title text-on-surface money tabular-nums">
              {formatCurrency(Number(settlement.amount))}
            </p>
          </div>
        </div>

        {payable <= 0 && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-container/40 p-3 text-body-sm text-on-warning-container"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>A payment for this consolidated balance is already awaiting confirmation.</span>
          </div>
        )}

        {/* Obligations included */}
        <section aria-label="Obligations included">
          <div className="flex items-center justify-between gap-2">
            <p className="text-label-lg font-label text-on-surface">Obligations included</p>
            {obligationCount > 0 && (
              <span className="inline-flex items-center rounded-full bg-surface-container-high px-2.5 py-0.5 text-label-sm font-label text-on-surface-variant">
                {obligationCount}
              </span>
            )}
          </div>
          {obligationCount > 0 ? (
            <div className="mt-2 space-y-2">
              {breakdown.map((item) => (
                <div
                  key={item.settlementId}
                  className="rounded-lg border border-outline-variant/70 bg-surface-container-lowest p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-body-sm font-medium text-on-surface">{item.expenseTitle}</p>
                      <p className="mt-0.5 text-body-xs text-on-surface-variant">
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
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body-xs text-on-surface-variant">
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
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-label-sm font-label ${statusPillClass(item)}`}
                    >
                      {statusLabel(item)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-1.5 text-body-sm text-on-surface-variant">
              This settlement covers {formatCurrency(Number(settlement.amount))} between these two members.
            </p>
          )}
        </section>

        {/* Payment details */}
        <section aria-label="Payment details" className="space-y-3">
          <p className="text-label-lg font-label text-on-surface">Payment details</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
        </section>

        {method === 'upi' && settlement.toMember?.upiHandle && (
          <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low p-3">
            <div className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent"
              >
                <Smartphone className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-body-sm text-on-surface">
                  Pay {creditorName} using UPI ID <strong className="break-all">{settlement.toMember.upiHandle}</strong>.
                </p>
                <a
                  href={getPaymentLink(
                    settlement.toMember.upiHandle,
                    Math.min(Number(amount) || payable, payable),
                    creditorName,
                    obligationCount > 0 ? `Settlement across ${obligationCount} obligations` : 'Group settlement',
                  )}
                  className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-label-lg font-label text-on-accent transition-colors hover:brightness-95"
                >
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                  Open UPI app
                </a>
              </div>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger/40 bg-danger-container/20 p-3 text-body-sm text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-lg bg-surface-container-low p-3 text-body-xs text-on-surface-variant">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p>
            Reporting does not complete the settlement. {creditorName} must confirm receipt before group
            balances and pending settlements clear.
          </p>
        </div>

      </form>
    </Modal>
  );
};
