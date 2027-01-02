import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { PageWrap, StaggerGroup, listItemVariants } from '../../components/ui/Motion';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/FormControls';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { NettedBreakdown } from '../../components/ui/NettedBreakdown';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { FinIllustration } from '../../components/illustrations/FinIllustrations';
import { NettedSettlementConfirmDialog, type NettedSettlementConfirmPayload } from '../../components/ui/NettedSettlementConfirmDialog';
import { formatCurrency, formatRelativeDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import {
  Smartphone,
  Copy,
  CheckCircle,
  AlertCircle,
  ArrowRight,
  Banknote,
  QrCode,
  ExternalLink,
  XCircle,
} from 'lucide-react';
import type { Settlement } from '../../types/domain';

type PaymentMethod = 'upi' | 'cash' | 'bank_transfer';

const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank transfer' },
];

function sumPayments(
  payments: Settlement['payments'] | undefined,
  status: string,
): number {
  return (payments || [])
    .filter((payment) => payment.status === status)
    .reduce((total, payment) => total + Number(payment.amount), 0);
}

function getPaymentLink(
  handle: string,
  amount: number,
  receiverName: string,
  note: string,
): string {
  const params = new URLSearchParams({
    pa: handle,
    pn: receiverName,
    am: amount.toFixed(2),
    cu: 'INR',
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}

export const SettlementPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const groupParam = searchParams.get('group');
  const settleParam = searchParams.get('settle');

  const [groups, setGroups] = useState<Array<{ id: string; name: string }>>(
    [],
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(() => groupParam);
  const [currentMemberId, setCurrentMemberId] = useState<string | null>(null);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [nettedSettlements, setNettedSettlements] = useState<Settlement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [youOwe, setYouOwe] = useState(0);
  const [youAreOwed, setYouAreOwed] = useState(0);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [confirmingSettlement, setConfirmingSettlement] = useState<Settlement | null>(null);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    const memberGroups = await apiClient.listGroups();
    setGroups(
      memberGroups.map(({ id, name }) => ({ id, name })),
    );

    const validSelectedGroupId =
      selectedGroupId && memberGroups.some((group) => group.id === selectedGroupId)
        ? selectedGroupId
        : null;

    if (!validSelectedGroupId) {
      if (memberGroups.length > 0) {
        setSelectedGroupId(memberGroups[0].id);
      }
      setSettlements([]);
      setNettedSettlements([]);
      setCurrentMemberId(null);
      return;
    }
    if (selectedGroupId !== validSelectedGroupId) {
      setSelectedGroupId(validSelectedGroupId);
      return;
    }

    const [memberRows, settlementData, plan] = await Promise.all([
      apiClient.listGroupMembers(selectedGroupId),
      apiClient.listGroupSettlementsWithNetted(selectedGroupId),
      apiClient.getGroupSettlementPlan(selectedGroupId).catch(() => null),
    ]);

    let myMemberId: string | null = null;
    (memberRows || []).forEach((m) => {
      if (m.userId === user.id) myMemberId = m.id;
    });
    setCurrentMemberId(myMemberId);
    setSettlements(settlementData.settlements);
    setNettedSettlements(settlementData.nettedSettlements);

    const myPlanBalance = plan?.memberBalances?.find((row) => row.memberId === myMemberId);
    const netBalance = Number(myPlanBalance?.netBalance ?? 0);
    if (myPlanBalance) {
      setYouAreOwed(Math.max(0, netBalance));
      setYouOwe(Math.max(0, -netBalance));
    } else {
      setYouAreOwed(0);
      setYouOwe(0);
    }
  }, [user, selectedGroupId]);

  useEffect(() => {
    let active = true;
    loadData()
      .catch((err) => {
        if (active)
          setLoadError(
            err instanceof Error ? err.message : 'Failed to load settlements.',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadData]);

  // Deep link from the dashboard: open the matching settlement confirmation once.
  const autoOpenedSettleRef = useRef<string | null>(null);
  useEffect(() => {
    if (!settleParam || loading || !currentMemberId) return;
    if (autoOpenedSettleRef.current === settleParam) return;
    const match = nettedSettlements.find(
      (settlement) =>
        settlement.fromMemberId === currentMemberId &&
        (settlement.id === settleParam || (settlement.settlementIds || []).includes(settleParam)),
    );
    if (match) {
      autoOpenedSettleRef.current = settleParam;
      setConfirmingSettlement(match);
    }
  }, [settleParam, loading, currentMemberId, nettedSettlements]);

  const filteredSettlements = useMemo(
    () =>
      selectedGroupId
        ? settlements.filter((s) => s.groupId === selectedGroupId)
        : settlements,
    [selectedGroupId, settlements],
  );
  const pendingSettlements = useMemo(
    () =>
      selectedGroupId
        ? nettedSettlements.filter((s) => s.groupId === selectedGroupId)
        : nettedSettlements,
    [selectedGroupId, nettedSettlements],
  );
  const completedSettlements = filteredSettlements.filter(
    (s) => s.status === 'completed',
  );

  const refreshData = async () => {
    try {
      await loadData();
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to refresh settlements.',
      );
    }
  };

  const remainingFor = useCallback(
    (settlement: Settlement) => {
      if (settlement.isNetted && settlement.payableRemainingAmount !== undefined) {
        return Math.max(0, Number(settlement.payableRemainingAmount));
      }
      return Math.max(
        0,
        Number(settlement.amount) -
          sumPayments(settlement.payments, 'confirmed') -
          sumPayments(settlement.payments, 'awaiting_confirmation'),
      );
    },
    [],
  );

  const startPayment = useCallback(
    (settlement: Settlement) => {
      if (settlement.isNetted) {
        setConfirmingSettlement(settlement);
        return;
      }
      setReportingId(settlement.id);
      setPaymentMethod(
        settlement.toMember?.upiHandle ? 'upi' : 'cash',
      );
      setPaymentAmount(String(remainingFor(settlement)));
      setPaymentReference('');
      setPaymentNote('');
    },
    [remainingFor],
  );

  const handleReportPayment = async (
    e: React.FormEvent,
    settlement: Settlement,
  ) => {
    e.preventDefault();
    const amount = Number(paymentAmount);
    const remaining = remainingFor(settlement);
    if (!Number.isFinite(amount) || amount <= 0 || amount > remaining) {
      showToast({
        variant: 'error',
        title: 'Enter an amount within the remaining balance',
      });
      return;
    }
    if (paymentMethod === 'upi' && !settlement.toMember?.upiHandle) {
      showToast({
        variant: 'error',
        title: 'Recipient has no UPI ID. Choose cash or bank transfer.',
      });
      return;
    }

    if (submittingPayment) return;
    setSubmittingPayment(true);
    try {
      if (settlement.isNetted) {
        await apiClient.reportNettedPayment(selectedGroupId!, {
          toMemberId: settlement.toMemberId,
          amount,
          method: paymentMethod,
          reference: paymentReference.trim() || undefined,
          notes: paymentNote.trim() || undefined,
        });
      } else {
        await apiClient.reportPayment(selectedGroupId!, {
          settlementId: settlement.id,
          amount,
          method: paymentMethod,
          reference: paymentReference.trim() || undefined,
          notes: paymentNote.trim() || undefined,
        });
      }
      showToast({
        variant: 'success',
        title: 'Payment reported',
        description:
          'The recipient must confirm receipt before the balance is cleared.',
      });
      setReportingId(null);
    } catch (err) {
      showToast({
        variant: 'error',
        title:
          err instanceof Error ? err.message : 'Failed to report payment',
      });
      return;
    } finally {
      setSubmittingPayment(false);
    }
    await refreshData();
  };

  const handleConfirmNetted = async (payload: NettedSettlementConfirmPayload) => {
    if (!confirmingSettlement || !selectedGroupId) return;
    await apiClient.reportNettedPayment(selectedGroupId, {
      toMemberId: confirmingSettlement.toMemberId,
      amount: payload.amount,
      method: payload.method,
      reference: payload.reference,
      notes: payload.notes,
      idempotencyKey: payload.idempotencyKey,
    });
    showToast({
      variant: 'success',
      title: 'Payment reported',
      description: 'The recipient must confirm receipt before the balance is cleared.',
    });
    await refreshData();
  };

  const handlePaymentDecision = async (
    paymentId: string,
    decision: 'confirm' | 'reject',
  ) => {
    setBusyPaymentId(paymentId);
    try {
      if (decision === 'confirm') {
        const res = await apiClient.confirmPayment(paymentId);
        showToast({
          variant: 'success',
          title: res?.settlementCompleted
            ? 'Payment confirmed — settlement completed!'
            : 'Payment confirmed',
        });
      } else {
        await apiClient.rejectPayment(paymentId);
        showToast({ variant: 'success', title: 'Payment rejected' });
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : `Failed to ${decision} payment`,
      });
      return;
    } finally {
      setBusyPaymentId(null);
    }
    await refreshData();
  };

  const copyUPILink = useCallback(
    (upiHandle: string, amount: number, receiverName: string, note: string) => {
      navigator.clipboard.writeText(
        getPaymentLink(upiHandle, amount, receiverName, note),
      );
      showToast({ variant: 'success', title: 'UPI payment link copied' });
    },
    [],
  );

  if (loading) {
    return (
      <PageWrap className="max-w-4xl mx-auto space-y-gutter-lg" aria-busy="true">
        <div className="h-8 w-48 rounded-lg bg-surface-container-high shimmer" aria-hidden="true" />
        <LoadingSkeleton variant="overview" />
      </PageWrap>
    );
  }

  return (
    <PageWrap className="max-w-4xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Settlements"
        subtitle="Pay, report, and confirm group payments"
      />

      {loadError && (
        <StateBanner
          variant="error"
          title="Could not load settlements"
          description={loadError}
          actionLabel="Retry"
          onAction={refreshData}
        />
      )}

      {groups.length > 1 && (
        <Card>
          <CardContent className="p-gutter-md">
            <div className="flex flex-col items-stretch gap-gutter-sm sm:flex-row sm:items-center sm:gap-gutter-md">
              <span className="text-label-md font-label text-on-surface-variant">
                Filter by group:
              </span>
              <select
                value={selectedGroupId || 'all'}
                onChange={(e) =>
                  setSelectedGroupId(
                    e.target.value === 'all' ? null : e.target.value,
                  )
                }
                className="min-h-11 flex-1 rounded-lg border border-outline-variant bg-surface-container-lowest px-gutter-md text-sm text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/15"
              >
                <option value="all">All Groups</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm sm:gap-gutter-md">
        <PastelPanel tone="peach" className="p-gutter-md sm:p-gutter-lg text-center shadow-card">
          <PastelDecoration tone="peach" />
          <div className="relative flex flex-col items-center">
            <p className="text-label-md font-label text-on-peach/90">You Owe</p>
            <p className="text-2xl font-display text-on-peach money tabular-nums mt-1">
              {formatCurrency(youOwe)}
            </p>
          </div>
        </PastelPanel>
        <PastelPanel tone="mint" className="p-gutter-md sm:p-gutter-lg text-center shadow-card">
          <PastelDecoration tone="mint" />
          <div className="relative flex flex-col items-center">
            <p className="text-label-md font-label text-on-mint/90">You’re Owed</p>
            <p className="text-2xl font-display text-on-mint money tabular-nums mt-1">
              {formatCurrency(youAreOwed)}
            </p>
          </div>
        </PastelPanel>
        <PastelPanel tone="sky" className="col-span-2 sm:col-span-1 p-gutter-md sm:p-gutter-lg text-center shadow-card flex flex-col items-center justify-center">
          <PastelDecoration tone="sky" />
          <div className="relative flex flex-col items-center">
            <FinIllustration kind="handshake" className="w-11 h-11 mb-1" />
            <p className="text-label-md font-label text-on-sky/90">Pending Count</p>
            <p className="text-2xl font-display text-on-sky money tabular-nums mt-0.5">
              {pendingSettlements.length}
            </p>
          </div>
        </PastelPanel>
      </div>

      {pendingSettlements.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-gutter-xs">
              <span className="text-title-md font-title text-on-surface">
                Open Settlements
              </span>
              <span className="inline-flex items-center rounded-full bg-warning-container px-2.5 py-0.5 text-label-sm font-label text-on-warning-container shrink-0">
                {pendingSettlements.length} open
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <StaggerGroup respectReducedMotion className="space-y-gutter-md">
              {pendingSettlements.map((settlement) => {
                const isIOwe = settlement.fromMemberId === currentMemberId;
                const isOwedToMe =
                  settlement.toMemberId === currentMemberId;
                const otherParty = isIOwe
                  ? settlement.toMember
                  : settlement.fromMember;
                const upiHandle = settlement.toMember?.upiHandle || '';
                const hasUpiDetails = Boolean(
                  upiHandle || settlement.toMember?.upiHandle,
                );
                const remaining = remainingFor(settlement);
                const awaitingPayments = (
                  settlement.awaitingPayments ??
                  settlement.payments ??
                  []
                ).filter((payment) => payment.status === 'awaiting_confirmation');

                return (
                  <motion.div
                    key={settlement.id}
                    variants={listItemVariants}
                    className="p-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest"
                  >
                    <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex items-start gap-gutter-md min-w-0">
                        <div
                          className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                            isIOwe
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-success-container text-on-success-container'
                          }`}
                        >
                          {isIOwe ? (
                            <ArrowRight className="h-5 w-5" />
                          ) : (
                            <CheckCircle className="h-5 w-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface">
                            {isIOwe ? 'You owe' : 'You’re owed by'}{' '}
                            {otherParty?.name || 'a group member'} —{' '}
                            <span className="tabular-nums">{formatCurrency(Number(settlement.amount))}</span>
                          </p>
                          <p className="text-body-sm text-on-surface-variant">
                            {settlement.expenseTitle || settlement.expense?.title || 'Expense'} ·{' '}
                            {settlement.group?.name || 'Group'}
                          </p>
                          <p className="text-body-sm font-medium text-on-surface mt-1">
                            Remaining {formatCurrency(remaining)} of{' '}
                            {formatCurrency(Number(settlement.amount))}
                          </p>
                          <NettedBreakdown
                            breakdown={settlement.breakdown}
                            grossForwardAmount={settlement.grossForwardAmount}
                            grossOffsetAmount={settlement.grossOffsetAmount}
                            netAmount={Number(settlement.amount)}
                            fromMemberName={settlement.fromMemberName || settlement.fromMember?.name}
                            toMemberName={settlement.toMemberName || settlement.toMember?.name}
                          />
                          {awaitingPayments.length > 0 && (
                            <p className="text-body-sm text-warning mt-1">
                              {formatCurrency(
                                sumPayments(
                                  settlement.payments,
                                  'awaiting_confirmation',
                                ),
                              )} awaiting confirmation
                            </p>
                          )}
                        </div>
                      </div>
                      {isIOwe && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => startPayment(settlement)}
                          disabled={remaining <= 0}
                        >
                          Pay / Report
                        </Button>
                      )}
                    </div>

                    {isIOwe && !settlement.isNetted && reportingId === settlement.id && (
                      <form
                        onSubmit={(e) => handleReportPayment(e, settlement)}
                        className="mt-gutter-md space-y-gutter-md border-t border-outline-variant pt-gutter-md"
                      >
                        <Select
                          label="Payment method"
                          options={paymentMethods
                            .filter(
                              (method) =>
                                method.value !== 'upi' || hasUpiDetails,
                            )
                            .map((method) => ({
                              value: method.value,
                              label: method.label,
                            }))}
                          value={paymentMethod}
                          onChange={(e) =>
                            setPaymentMethod(e.target.value as PaymentMethod)
                          }
                        />
                        {paymentMethod === 'upi' && upiHandle && (
                          <div className="rounded-lg bg-surface-container-low p-gutter-md space-y-gutter-sm">
                            <p className="text-body-sm text-on-surface">
                              Pay {otherParty?.name || 'the recipient'} using
                              UPI ID <strong>{upiHandle}</strong>.
                            </p>
                            <a
                              href={getPaymentLink(
                                upiHandle,
                                Math.min(
                                  Number(paymentAmount) || remaining,
                                  remaining,
                                ),
                                otherParty?.name || '',
                                settlement.expense?.title ||
                                  'Group settlement',
                              )}
                              className="inline-flex min-h-11 items-center gap-gutter-sm rounded-lg bg-accent px-gutter-md text-sm font-medium text-on-accent"
                            >
                              <Smartphone className="h-4 w-4" aria-hidden="true" />
                              Open UPI app
                            </a>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              leftIcon={<Copy className="h-4 w-4" />}
                              onClick={() =>
                                copyUPILink(
                                  upiHandle,
                                  Math.min(
                                    Number(paymentAmount) || remaining,
                                    remaining,
                                  ),
                                  otherParty?.name || '',
                                  settlement.expense?.title ||
                                    'Group settlement',
                                )
                              }
                            >
                              Copy UPI link
                            </Button>
                          </div>
                        )}
                        <div className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
                          <Input
                            label="Amount"
                            type="number"
                            min="0.01"
                            max={remaining}
                            step="0.01"
                            required
                            value={paymentAmount}
                            onChange={(e) => setPaymentAmount(e.target.value)}
                          />
                          <Input
                            label={
                              paymentMethod === 'bank_transfer'
                                ? 'Bank reference / UTR (optional)'
                                : 'Reference (optional)'
                            }
                            maxLength={200}
                            value={paymentReference}
                            onChange={(e) =>
                              setPaymentReference(e.target.value)
                            }
                          />
                          <Input
                            label="Payment note (optional)"
                            maxLength={300}
                            value={paymentNote}
                            onChange={(e) => setPaymentNote(e.target.value)}
                          />
                        </div>
                        <p className="text-body-xs text-on-surface-variant">
                          Reporting does not complete the settlement. The
                          recipient confirms receipt before the balance is
                          cleared.
                        </p>
                        <div className="flex flex-wrap gap-gutter-sm">
                          <Button type="submit">
                            I’ve paid — report payment
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setReportingId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </form>
                    )}

                    {awaitingPayments.map((payment) => (
                      <div
                        key={payment.id}
                        className="mt-gutter-md flex flex-col gap-gutter-sm rounded-lg bg-warning-container/10 p-gutter-md sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-body-sm font-medium text-on-surface">
                            {formatCurrency(Number(payment.amount))} ·{' '}
                            {String(payment.method).replace('_', ' ')} ·
                            awaiting confirmation
                          </p>
                          {payment.reference && (
                            <p className="text-body-xs text-on-surface-variant">
                              Reference: {payment.reference}
                            </p>
                          )}
                        </div>
                        {isOwedToMe ? (
                          <div className="flex flex-wrap gap-gutter-sm">
                            <Button
                              size="sm"
                              onClick={() =>
                                handlePaymentDecision(payment.id, 'confirm')
                              }
                              loading={busyPaymentId === payment.id}
                              leftIcon={<CheckCircle className="h-4 w-4" />}
                            >
                              Confirm received
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                handlePaymentDecision(payment.id, 'reject')
                              }
                              disabled={busyPaymentId === payment.id}
                              leftIcon={<XCircle className="h-4 w-4" />}
                            >
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="text-body-xs text-on-surface-variant">
                            Waiting for{' '}
                            {settlement.toMember?.name || 'recipient'} to
                            confirm
                          </span>
                        )}
                      </div>
                    ))}

                    {!isIOwe && !isOwedToMe && (
                      <div className="mt-gutter-sm flex items-center gap-gutter-sm text-body-sm text-on-surface-variant">
                        <AlertCircle className="h-4 w-4" />
                        This settlement is between other group members.
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </StaggerGroup>
          </CardContent>
        </Card>
      )}

      {completedSettlements.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="text-title-md font-title text-on-surface">
                Completed Settlements
              </span>
              <span className="inline-flex items-center rounded-full bg-success-container px-2.5 py-0.5 text-label-sm font-label text-on-success-container shrink-0">
                {completedSettlements.length} completed
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <StaggerGroup respectReducedMotion className="space-y-gutter-sm">
              {completedSettlements.slice(0, 10).map((settlement) => {
                const isIOwe = settlement.fromMemberId === currentMemberId;
                const otherParty = isIOwe
                  ? settlement.toMember
                  : settlement.fromMember;
                return (
                  <motion.div
                    key={settlement.id}
                    variants={listItemVariants}
                    className="flex items-center justify-between gap-gutter-md rounded-xl border border-outline-variant/70 bg-surface-container-low/80 dark:bg-surface-container/50 px-gutter-md py-gutter-sm"
                  >
                    <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
                      <span
                        className="h-9 w-9 rounded-xl bg-success-container text-on-success-container flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <CheckCircle className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-body-md font-medium text-on-surface truncate">
                          {isIOwe ? 'You paid' : 'You received from'}{' '}
                          {otherParty?.name || 'a group member'}
                        </p>
                        <p className="text-body-xs text-on-surface-variant truncate">
                          {settlement.expense?.title || 'Expense'} ·{' '}
                          {formatRelativeDate(
                            settlement.completedAt || settlement.createdAt,
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-body-md font-semibold text-success money tabular-nums">
                        {formatCurrency(Number(settlement.amount))}
                      </p>
                      <p className="text-label-xs font-label text-on-success-container/80">
                        Settled
                      </p>
                    </div>
                  </motion.div>
                );
              })}
            </StaggerGroup>
          </CardContent>
        </Card>
      )}

      {!loadError && pendingSettlements.length === 0 && completedSettlements.length === 0 && (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            {groups.length === 0 ? (
              <EmptyState
                icon={<Banknote className="h-5 w-5 text-on-surface-variant" />}
                title="No groups yet"
                description="Join or create a group to start tracking settlements."
              />
            ) : (
              <EmptyState
                icon={<Banknote className="h-5 w-5 text-on-surface-variant" />}
                title="All settled up!"
                description="No settlements are open for this group."
              />
            )}
          </CardContent>
        </Card>
      )}

      {pendingSettlements.length > 0 && (
        <Card className="shadow-card">
          <CardHeader>
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="text-title-md font-title text-on-surface">
                Payment methods
              </span>
              <span className="inline-flex items-center rounded-full bg-surface-container px-2.5 py-0.5 text-label-sm font-label text-on-surface-variant shrink-0">
                Supported options
              </span>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <div className="flex items-start gap-gutter-sm rounded-xl border border-outline-variant/70 bg-surface-container-low/75 dark:bg-surface-container/40 p-gutter-md">
              <span className="h-9 w-9 rounded-xl bg-mint text-on-mint flex items-center justify-center shrink-0" aria-hidden="true">
                <Smartphone className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-body-md font-medium text-on-surface">UPI transfer</p>
                <p className="mt-0.5 text-body-xs text-on-surface-variant leading-relaxed">
                  Pay with UPI using the recipient’s saved UPI ID, then report the payment for confirmation.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-gutter-sm rounded-xl border border-outline-variant/70 bg-surface-container-low/75 dark:bg-surface-container/40 p-gutter-md">
              <span className="h-9 w-9 rounded-xl bg-peach text-on-peach flex items-center justify-center shrink-0" aria-hidden="true">
                <Banknote className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-body-md font-medium text-on-surface">Cash &amp; bank transfer</p>
                <p className="mt-0.5 text-body-xs text-on-surface-variant leading-relaxed">
                  Cash and bank transfers can also be reported. The recipient confirms only after receiving the payment.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-gutter-sm rounded-xl border border-outline-variant/70 bg-surface-container-low/75 dark:bg-surface-container/40 p-gutter-md">
              <span className="h-9 w-9 rounded-xl bg-sky text-on-sky flex items-center justify-center shrink-0" aria-hidden="true">
                <QrCode className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-body-md font-medium text-on-surface">UPI ID &amp; QR</p>
                <p className="mt-0.5 text-body-xs text-on-surface-variant leading-relaxed">
                  Add your UPI ID under Profile so recipients can pay you.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-gutter-sm rounded-xl border border-outline-variant/70 bg-surface-container-low/75 dark:bg-surface-container/40 p-gutter-md">
              <span className="h-9 w-9 rounded-xl bg-lavender text-on-lavender flex items-center justify-center shrink-0" aria-hidden="true">
                <ExternalLink className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-body-md font-medium text-on-surface">Manual confirmation</p>
                <p className="mt-0.5 text-body-xs text-on-surface-variant leading-relaxed">
                  SubTrack records reports and confirmations; it does not process or verify money transfers automatically.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <NettedSettlementConfirmDialog
        open={Boolean(confirmingSettlement)}
        settlement={confirmingSettlement}
        currentMemberId={currentMemberId}
        onClose={() => setConfirmingSettlement(null)}
        onConfirm={handleConfirmNetted}
      />
    </PageWrap>
  );
};
