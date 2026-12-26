import React, { useEffect, useState } from 'react';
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
import { formatCurrency, formatRelativeDate, formatShortDate } from '../../utils/format';
import { CATEGORY_ICONS } from '../../data/mockData';
import { Edit, Trash2, CheckCircle, Clock, CreditCard, AlertCircle } from 'lucide-react';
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
  const [settlingShareId, setSettlingShareId] = useState<string | null>(null);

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

  const handleRecordPayment = async (memberId: string) => {
    if (!expense) return;
    const share = expense.shares.find((s) => s.memberId === memberId);
    if (!share || share.paid) return;

    // Find the settlement for this share
    const settlements = await apiClient.listGroupSettlements(expense.groupId);
    const settlement = settlements.find(
      (s: any) => s.expenseId === expense.id && s.fromMemberId === memberId && s.status !== 'completed'
    );

    if (settlement) {
      setSettlingShareId(memberId);
      try {
        await apiClient.confirmPayment(settlement.id);
        // Refresh
        const updatedExpense = await apiClient.getExpense(expenseId);
        if (updatedExpense) setExpense(updatedExpense);
      } catch (err) {
        showToast({ variant: 'error', title: 'Failed to record payment' });
      } finally {
        setSettlingShareId(null);
      }
    }
  };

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

      {/* Main Info Card */}
      <Card>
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
                          leftIcon={<CreditCard className="h-4 w-4" />}
                          onClick={() => handleRecordPayment(share.memberId)}
                          disabled={settlingShareId === share.memberId}
                        >
                          {settlingShareId === share.memberId ? (
                            <>
                              <Clock className="h-4 w-4 animate-spin" />
                              Recording...
                            </>
                          ) : (
                            'Mark Paid'
                          )}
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