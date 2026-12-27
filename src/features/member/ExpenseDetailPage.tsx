import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Input, Select } from '../../components/ui/FormControls';
import { formatCurrency, formatRelativeDate, formatShortDate } from '../../utils/format';
import { CATEGORY_ICONS } from '../../data/mockData';
import {
  Edit,
  Trash2,
  CheckCircle,
  Clock,
  AlertCircle,
  Smartphone,
  Copy,
  Wallet,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';

interface Expense {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  category: string;
  date: string;
  paidBy: string;
  participants: string[];
  splitMethod: string;
  shares: Array<{ memberId: string; amount: number; paid: boolean; paidAt?: string }>;
  settlements?: Array<{
    id: string;
    fromMemberId: string;
    toMemberId: string;
    amount: number;
    status: string;
  }>;
  description?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  paidByName?: string;
  groupName?: string;
}

interface GroupMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  upiHandle?: string;
  userId: string;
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

export const ExpenseDetailPage: React.FC = () => {
  const { expenseId: expenseIdParam } = useParams<{ expenseId: string }>();
  const expenseId = expenseIdParam!; // Route param is required
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [expense, setExpense] = useState<Expense | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  // Inline "settle your share" form state
  const [showSettleForm, setShowSettleForm] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'cash' | 'bank_transfer'>('upi');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [reporting, setReporting] = useState(false);

  const currentMemberId = useMemo(() => {
    return members.find((m) => m.userId === user?.id)?.id ?? null;
  }, [members, user?.id]);

  const currentUserShare = useMemo(() => {
    if (!expense || !currentMemberId) return null;
    return expense.shares.find((s) => s.memberId === currentMemberId) ?? null;
  }, [expense, currentMemberId]);

  const currentUserSettlement = useMemo(() => {
    if (!expense || !currentMemberId) return null;
    return (
      expense.settlements?.find((s) => s.fromMemberId === currentMemberId) ?? null
    );
  }, [expense, currentMemberId]);

  const canSettleOwnShare = Boolean(
    currentUserShare && !currentUserShare.paid && currentUserSettlement,
  );

  const payeeMember = useMemo(() => {
    if (!expense) return null;
    return members.find((m) => m.id === expense.paidBy) ?? null;
  }, [expense, members]);

  const upiHandle = useMemo(() => payeeMember?.upiHandle ?? null, [payeeMember]);

  useEffect(() => {
    if (!expenseId) return;
    const fetchData = async () => {
      try {
        setLoading(true);
        const expenseData = await apiClient.getExpense(expenseId);
        if (expenseData) {
          const memberList = await apiClient.listGroupMembers(expenseData.groupId || '');
          setExpense(expenseData);
          setMembers(memberList);
        } else {
          setError('Expense not found');
        }
      } catch (err) {
        setError('Failed to load expense');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [expenseId]);

  const handleDelete = async () => {
    if (!expenseId || !expense) return;
    const groupId = expense.groupId;
    try {
      await apiClient.deleteExpense(expenseId);
      showToast({ variant: 'success', title: 'Expense deleted' });
      navigate(`/member/groups/${groupId}`);
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to delete expense' });
    }
  };

  const handleReportExpensePayment = async () => {
    if (!expense || !currentUserShare || !currentUserSettlement) return;
    const amount = Number(paymentAmount);
    const shareAmount = Number(currentUserShare.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > shareAmount) {
      showToast({
        variant: 'error',
        title: 'Enter an amount within your share',
      });
      return;
    }
    if (paymentMethod === 'upi' && !upiHandle) {
      showToast({
        variant: 'error',
        title: 'Recipient has no UPI ID. Choose cash or bank transfer.',
      });
      return;
    }

    setReporting(true);
    try {
      await apiClient.reportPayment(expense.groupId, {
        settlementId: currentUserSettlement.id,
        amount,
        method: paymentMethod,
        reference: paymentReference.trim() || undefined,
        notes: paymentNote.trim() || undefined,
      });
      setReporting(false);
      showToast({
        variant: 'success',
        title: 'Payment reported',
        description:
          'The recipient must confirm receipt before your share is cleared.',
      });
      setShowSettleForm(false);
      setPaymentAmount(String(shareAmount));
      setPaymentReference('');
      setPaymentNote('');
      // Reflect the newly reported payment on this page
      const updated = await apiClient.getExpense(expenseId);
      if (updated) {
        const memberList = await apiClient.listGroupMembers(updated.groupId);
        setExpense(updated);
        setMembers(memberList);
      }
    } catch (err) {
      setReporting(false);
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Failed to report payment',
      });
    }
  };

  const canEdit = expense?.createdBy === user?.id;

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  if (error || !expense) {
    return (
      <div className="max-w-4xl mx-auto">
        <EmptyState
          icon={<AlertCircle className="h-5 w-5 text-on-surface-variant" />}
          title="Expense not found"
          description={error || 'This expense may have been deleted'}
          action={<Button onClick={() => navigate(-1)}>Go Back</Button>}
        />
      </div>
    );
  }

  const paidByMember = members.find((m) => m.id === expense.paidBy);

  return (
    <div className="max-w-3xl mx-auto space-y-gutter-lg">
      <PageHeading
        title={expense.title}
        subtitle={`${expense.groupName || 'Group'} • ${formatShortDate(expense.date)}`}
        actions={
          canEdit && (
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Button variant="secondary" leftIcon={<Edit className="h-4 w-4" />}>
                Edit
              </Button>
              <Button variant="ghost" onClick={() => setShowDeleteDialog(true)} leftIcon={<Trash2 className="h-4 w-4 text-danger" />}>
                Delete
              </Button>
            </div>
          )
        }
      />

      {/* Main Info Card */}      <Card>
        <CardContent className="p-gutter-lg space-y-gutter-lg">
          {/* Header with amount and category */}
          <div className="flex flex-col gap-gutter-md sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-gutter-md">
              <div className="w-14 h-14 rounded-xl bg-accent-tint flex items-center justify-center">
                <span className="material-symbols-outlined text-[28px] text-on-accent-tint" aria-hidden="true">
                  {CATEGORY_ICONS[expense.category as keyof typeof CATEGORY_ICONS] || 'receipt'}
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-headline-md font-headline text-on-surface money tabular-nums">
                  {formatCurrency(expense.amount)}
                </p>
                <p className="text-body-sm text-on-surface-variant capitalize">{expense.category}</p>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-body-sm text-on-surface-variant">Paid by</p>
              <div className="flex min-w-0 items-center gap-gutter-sm">
                <Avatar name={paidByMember?.name || 'Unknown'} size="sm" />
                <span className="break-words font-medium text-on-surface">{paidByMember?.name || 'Unknown'}</span>
              </div>
            </div>
          </div>

          {/* Description */}
          {expense.description && (
            <div className="pt-gutter-md border-t border-outline-variant">
              <p className="text-label-md font-label text-on-surface-variant mb-1">Description</p>
              <p className="text-body-md text-on-surface">{expense.description}</p>
            </div>
          )}

          {/* Split Details */}
          <div className="pt-gutter-md border-t border-outline-variant">
            <div className="flex items-center justify-between mb-gutter-md">
              <p className="text-label-md font-label text-on-surface">Split Details</p>
              <span className="text-body-sm text-on-surface-variant">
                {expense.splitMethod === 'equal' ? 'Equal split' : 'Custom amounts'}
              </span>
            </div>
            <div className="space-y-gutter-sm">
              {expense.shares.map((share) => {
                const member = members.find((m) => m.id === share.memberId);
                const isCurrentUser = member?.userId === user?.id;
                const isPaid = share.paid;
                return (
                  <div
                    key={share.memberId}
                    className="flex flex-col items-start gap-gutter-sm p-gutter-sm rounded-lg bg-surface-container-lowest sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-gutter-sm">
                      <Avatar name={member?.name || 'Unknown'} size="sm" />
                      <div>
                        <p className="text-body-md font-medium text-on-surface">
                          {member?.name || 'Unknown'} {isCurrentUser && '(You)'}
                        </p>
                        <p className="text-body-sm text-on-surface-variant">
                          Share: {formatCurrency(share.amount)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-gutter-sm sm:ml-gutter-md">
                      {isPaid ? (
                        <span className="flex items-center gap-gutter-xs text-success font-medium">
                          <CheckCircle className="h-4 w-4" />
                          Paid
                          {share.paidAt && (
                            <span className="text-body-sm text-on-surface-variant">
                              {formatRelativeDate(share.paidAt)}
                            </span>
                          )}
                        </span>
                      ) : isCurrentUser ? (
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon={<Wallet className="h-4 w-4" />}
                          onClick={() => setShowSettleForm(true)}
                        >
                          Settle your share
                        </Button>
                      ) : (
                        <span className="flex items-center gap-gutter-xs text-warning font-medium">
                          <Clock className="h-4 w-4" />
                          Pending
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Settlement Info */}
          <div className="pt-gutter-md border-t border-outline-variant">
            <p className="text-label-md font-label text-on-surface-variant mb-gutter-sm">
              Settlement Status
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md text-center">
              <div className="p-gutter-md bg-success-container/10 rounded-lg">
                <p className="text-2xl font-display text-success money tabular-nums">
                  {formatCurrency(expense.shares.filter((s) => s.paid).reduce((sum, s) => sum + s.amount, 0))}
                </p>
                <p className="text-body-sm text-on-surface-variant">Paid</p>
              </div>
              <div className="p-gutter-md bg-warning-container/10 rounded-lg">
                <p className="text-2xl font-display text-warning money tabular-nums">
                  {formatCurrency(expense.shares.filter((s) => !s.paid).reduce((sum, s) => sum + s.amount, 0))}
                </p>
                <p className="text-body-sm text-on-surface-variant">Pending</p>
              </div>
              <div className="p-gutter-md bg-surface-container-high/50 rounded-lg">
                <p className="text-2xl font-display text-on-surface money tabular-nums">
                  {formatCurrency(expense.amount)}
                </p>
                <p className="text-body-sm text-on-surface-variant">Total</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Inline "Settle your share" form */}
      {showSettleForm && canSettleOwnShare && currentUserShare && payeeMember && (
        <Card variant="outlined">
          <CardHeader>
            <span className="text-title-md font-title text-on-surface">Settle your share</span>
          </CardHeader>
          <CardContent className="space-y-gutter-md">
            <div className="flex items-start gap-gutter-md">
              <div className="flex items-center gap-gutter-sm shrink-0">
                <Wallet className="h-5 w-5 text-on-surface-variant" />
              </div>
              <div className="min-w-0">
                <p className="text-body-md font-medium text-on-surface">
                  Pay {payeeMember.name}
                </p>
                <p className="text-body-sm text-on-surface-variant">
                  Your share for "{expense.title}"
                </p>
              </div>
            </div>

            <Select
              label="Payment method"
              options={[
                { value: 'upi', label: 'UPI' },
                { value: 'cash', label: 'Cash' },
                { value: 'bank_transfer', label: 'Bank transfer' },
              ].filter((m) => m.value !== 'upi' || Boolean(upiHandle))}
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as 'upi' | 'cash' | 'bank_transfer')}
            />

            {paymentMethod === 'upi' && upiHandle && (
              <div className="rounded-lg bg-surface-container-low p-gutter-md space-y-gutter-sm">
                <p className="text-body-sm text-on-surface">
                  Pay {payeeMember.name} using UPI ID <strong>{upiHandle}</strong>.
                </p>
                <a
                  href={getPaymentLink(
                    upiHandle,
                    Number(paymentAmount) || Number(currentUserShare.amount),
                    payeeMember.name,
                    expense.title,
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
                  onClick={() => {
                    navigator.clipboard.writeText(
                      getPaymentLink(
                        upiHandle,
                        Number(paymentAmount) || Number(currentUserShare.amount),
                        payeeMember.name,
                        expense.title,
                      ),
                    );
                    showToast({ variant: 'success', title: 'UPI payment link copied' });
                  }}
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
                max={Number(currentUserShare.amount)}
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
                onChange={(e) => setPaymentReference(e.target.value)}
              />
            </div>
            <Input
              label="Payment note (optional)"
              maxLength={300}
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
            />
            <p className="text-body-xs text-on-surface-variant">
              Reporting does not complete the settlement. {payeeMember.name} confirms receipt before your share is cleared.
            </p>
            <div className="flex flex-wrap gap-gutter-sm">
              <Button
                type="button"
                onClick={handleReportExpensePayment}
                loading={reporting}
                disabled={reporting}
              >
                Report payment
              </Button>
              <Button type="button" variant="ghost" onClick={() => setShowSettleForm(false)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Participants List */}
      <Card>
        <CardHeader>
          <span className="text-title-md font-title text-on-surface">Participants</span>
        </CardHeader>
        <CardContent>
          <div className="space-y-gutter-sm">
            {expense.participants.map((memberId) => {
              const member = members.find((m) => m.id === memberId);
              const share = expense.shares.find((s) => s.memberId === memberId);
              return (
                <div
                  key={memberId}
                  className="flex flex-col items-start gap-gutter-sm p-gutter-sm rounded-lg hover:bg-surface-container-lowest transition-colors sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-gutter-md">
                    <Avatar name={member?.name || 'Unknown'} size="md" />
                    <div className="min-w-0">
                      <p className="text-body-md font-medium text-on-surface">{member?.name || 'Unknown'}</p>
                      <p className="break-all text-body-sm text-on-surface-variant">
                        {member?.email}
                        {member?.upiHandle && ` • ${member.upiHandle}`}
                      </p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-body-md font-medium text-on-surface money tabular-nums">
                      {formatCurrency(share?.amount || 0)}
                    </p>
                    <p className="text-body-sm text-on-surface-variant">
                      {share?.paid ? 'Paid' : 'Pending'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Delete Dialog */}
      <ConfirmDialog
        open={showDeleteDialog}
        onClose={() => setShowDeleteDialog(false)}
        onConfirm={handleDelete}
        title="Delete Expense"
        description="Are you sure you want to delete this expense? This will also remove any associated settlements and cannot be undone."
        confirmLabel="Delete"
      />
    </div>
  );
};
