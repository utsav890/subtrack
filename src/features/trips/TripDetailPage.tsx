import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft, CalendarDays, Check, Download, MapPin, Plus, ReceiptText,
  Settings2, Trash2, UserPlus, Users, AlertTriangle, Pencil, HandCoins,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { StateBanner } from '../../components/ui/StateBanner';
import { Avatar } from '../../components/ui/Avatar';
import { Input, Select, Textarea } from '../../components/ui/FormControls';
import { StaggerGroup, memberListItemVariants } from '../../components/ui/Motion';
import { FinIllustration } from '../../components/illustrations/FinIllustrations';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { apiClient } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { formatCurrency, formatShortDate, formatMonthDay, pluralize } from '../../utils/format';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'members', label: 'Members' },
  { id: 'settlements', label: 'Settlements' },
  { id: 'itinerary', label: 'Itinerary' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const CATEGORIES = ['travel', 'food', 'transport', 'entertainment', 'shopping', 'bills', 'health', 'other'];
const CATEGORY_ICONS: Record<string, string> = {
  travel: 'flight', food: 'restaurant', transport: 'directions_car', entertainment: 'movie',
  shopping: 'shopping_bag', bills: 'receipt_long', health: 'medical_services', other: 'category',
};
const STATUS_STYLES: Record<string, string> = {
  active: 'bg-accent-tint text-on-accent-tint',
  upcoming: 'bg-surface-container-high text-on-surface-variant',
  completed: 'bg-success-container text-on-success-container',
  archived: 'bg-surface-container-high text-on-surface-variant',
};

function todayInput(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function durationLabel(start: string, end: string): string {
  const days = Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000) + 1;
  if (!Number.isFinite(days) || days < 1) return '';
  return `${days} ${pluralize(days, 'day')}`;
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function money(paise: number): string {
  return formatCurrency(Number(paise || 0) / 100);
}

function signedMoney(paise: number): string {
  const sign = paise > 0 ? '+' : paise < 0 ? '-' : '';
  return `${sign}${money(Math.abs(paise))}`;
}

const defaultExpenseForm = (memberId: string, allMemberIds: string[]) => ({
  title: '',
  amount: '',
  category: 'food',
  date: todayInput(),
  description: '',
  paidBy: memberId,
  participants: allMemberIds,
  splitMethod: 'equal' as 'equal' | 'exact' | 'percentage' | 'shares',
  customShares: {} as Record<string, string>,
  percentages: {} as Record<string, string>,
  weights: {} as Record<string, string>,
});

const defaultItineraryForm = {
  title: '',
  date: todayInput(),
  time: '',
  location: '',
  description: '',
  estimatedCost: '',
  notes: '',
};

export const TripDetailPage: React.FC = () => {
  const { tripId } = useParams<{ tripId: string }>();
  const { showToast } = useToast();
  const prefersReducedMotion = Boolean(useReducedMotion());

  const [detail, setDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);

  const [statusBusy, setStatusBusy] = useState(false);
  const [lifecycleConfirm, setLifecycleConfirm] = useState<'COMPLETED' | 'ARCHIVED' | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<any | null>(null);
  const [expenseForm, setExpenseForm] = useState(() => defaultExpenseForm('', []));
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [expenseBusy, setExpenseBusy] = useState(false);
  const [deletingExpense, setDeletingExpense] = useState<any | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const [settleTarget, setSettleTarget] = useState<any | null>(null);
  const [settleForm, setSettleForm] = useState({ amount: '', method: 'UPI', reference: '', notes: '' });
  const [settleBusy, setSettleBusy] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);

  const [itineraryOpen, setItineraryOpen] = useState(false);
  const [editingItinerary, setEditingItinerary] = useState<any | null>(null);
  const [itineraryForm, setItineraryForm] = useState(defaultItineraryForm);
  const [itineraryError, setItineraryError] = useState<string | null>(null);
  const [itineraryBusy, setItineraryBusy] = useState(false);
  const [deletingItinerary, setDeletingItinerary] = useState<any | null>(null);

  const loadDetail = useCallback(async () => {
    if (!tripId) return;
    setError(null);
    try {
      const result = await apiClient.getTrip(tripId);
      setDetail(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this trip');
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    setLoading(true);
    loadDetail();
  }, [loadDetail]);

  const trip = detail?.trip;
  const members: any[] = detail?.members ?? [];
  const balances: any[] = detail?.balances ?? [];
  const analytics = detail?.analytics;
  const expenses: any[] = detail?.expenses ?? [];
  const itinerary: any[] = detail?.itinerary ?? [];
  const nettedSettlements: any[] = detail?.nettedSettlements ?? [];
  const settlements: any[] = detail?.settlements ?? [];
  const currentMember = detail?.currentMember;
  const isAdmin = Boolean(detail?.isAdmin);
  const membersById = useMemo(() => new Map(members.map((member) => [member.id, member])), [members]);
  const balanceByMember = useMemo(() => new Map(balances.map((row) => [row.memberId, row])), [balances]);

  const refresh = async () => {
    await loadDetail();
  };

  /* ---------------- invite ---------------- */
  const handleInvite = async () => {
    const email = inviteEmail.trim().toLowerCase();
    if (!email) return;
    setInviteBusy(true);
    try {
      await apiClient.inviteTripMember(trip.id, email);
      showToast({ variant: 'success', title: 'Member invited', description: `${email} joined the trip.` });
      setInviteEmail('');
      setInviteOpen(false);
      await refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not invite member',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setInviteBusy(false);
    }
  };

  /* ---------------- lifecycle ---------------- */
  const handleLifecycle = async () => {
    if (!lifecycleConfirm) return;
    setStatusBusy(true);
    try {
      await apiClient.updateTrip(trip.id, { status: lifecycleConfirm });
      showToast({
        variant: 'success',
        title: lifecycleConfirm === 'COMPLETED' ? 'Trip completed' : 'Trip archived',
        description: lifecycleConfirm === 'COMPLETED'
          ? 'Expenses and settlements are kept in history.'
          : 'You can still view this trip in history.',
      });
      setLifecycleConfirm(null);
      await refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not update trip',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setStatusBusy(false);
    }
  };

  const handleReopen = async () => {
    setStatusBusy(true);
    try {
      await apiClient.updateTrip(trip.id, { status: 'ACTIVE' });
      showToast({ variant: 'success', title: 'Trip reopened' });
      await refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not reopen trip',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setStatusBusy(false);
    }
  };

  /* ---------------- expenses ---------------- */
  const openAddExpense = () => {
    if (!currentMember) return;
    setEditingExpense(null);
    setExpenseError(null);
    setExpenseForm(defaultExpenseForm(currentMember.id, members.map((member) => member.id)));
    setExpenseModalOpen(true);
  };

  const openEditExpense = (expense: any) => {
    setEditingExpense(expense);
    setExpenseError(null);
    const splitMethod = String(expense.splitMethod || 'EQUAL').toLowerCase();
    const normalizedMethod = (['equal', 'exact', 'percentage', 'shares'].includes(splitMethod) ? splitMethod : 'equal') as 'equal' | 'exact' | 'percentage' | 'shares';
    const customShares: Record<string, string> = {};
    const percentages: Record<string, string> = {};
    const weights: Record<string, string> = {};
    const amount = Number(expense.amount);
    for (const share of expense.shares ?? []) {
      customShares[share.memberId] = String(Number(share.amount));
      percentages[share.memberId] = amount > 0 ? String(Math.round((Number(share.amount) / amount) * 10000) / 100) : '0';
      weights[share.memberId] = '1';
    }
    setExpenseForm({
      title: expense.title || '',
      amount: String(amount),
      category: String(expense.category || 'other').toLowerCase(),
      date: String(expense.date || expense.createdAt || todayInput()).slice(0, 10),
      description: expense.description || '',
      paidBy: expense.paidById || expense.paidBy?.id || currentMember?.id || '',
      participants: (expense.participants?.length ? expense.participants : (expense.shares ?? []).map((share: any) => share.memberId)),
      splitMethod: normalizedMethod,
      customShares,
      percentages,
      weights,
    });
    setExpenseModalOpen(true);
  };

  const toggleParticipant = (memberId: string) => {
    setExpenseForm((prev) => {
      const selected = prev.participants.includes(memberId);
      const next = selected ? prev.participants.filter((id) => id !== memberId) : [...prev.participants, memberId];
      return { ...prev, participants: next };
    });
  };

  const submitExpense = async () => {
    setExpenseError(null);
    const amount = Number(expenseForm.amount);
    if (!expenseForm.title.trim()) return setExpenseError('Title is required.');
    if (!Number.isFinite(amount) || amount <= 0) return setExpenseError('Enter a positive amount.');
    if (expenseForm.participants.length === 0) return setExpenseError('Select at least one participant.');
    if (!expenseForm.paidBy) return setExpenseError('Select who paid.');

    const payload: any = {
      groupId: trip.groupId,
      title: expenseForm.title.trim(),
      amount,
      category: expenseForm.category,
      date: expenseForm.date,
      description: expenseForm.description.trim() || undefined,
      paidBy: expenseForm.paidBy,
      participants: expenseForm.participants,
      splitMethod: expenseForm.splitMethod,
    };

    if (expenseForm.splitMethod === 'exact') {
      const shares: Record<string, string> = {};
      let total = 0;
      for (const memberId of expenseForm.participants) {
        const value = expenseForm.customShares[memberId] ?? '';
        const numeric = Number(value || 0);
        if (!Number.isFinite(numeric) || numeric < 0) return setExpenseError('Enter valid share amounts.');
        shares[memberId] = String(numeric);
        total += Math.round(numeric * 100);
      }
      if (total !== Math.round(amount * 100)) return setExpenseError('Exact shares must add up to the total amount.');
      payload.customShares = shares;
    } else if (expenseForm.splitMethod === 'percentage') {
      const shares: Record<string, string> = {};
      let total = 0;
      for (const memberId of expenseForm.participants) {
        const numeric = Number(expenseForm.percentages[memberId] ?? 0);
        if (!Number.isFinite(numeric) || numeric < 0) return setExpenseError('Enter valid percentages.');
        shares[memberId] = String(numeric);
        total += numeric;
      }
      if (Math.abs(total - 100) > 0.01) return setExpenseError('Percentages must add up to 100%.');
      payload.percentageShares = shares;
    } else if (expenseForm.splitMethod === 'shares') {
      const shares: Record<string, string> = {};
      let total = 0;
      for (const memberId of expenseForm.participants) {
        const numeric = Number(expenseForm.weights[memberId] ?? 1);
        if (!Number.isFinite(numeric) || numeric < 0) return setExpenseError('Enter valid share weights.');
        shares[memberId] = String(numeric);
        total += numeric;
      }
      if (total <= 0) return setExpenseError('Share weights must be greater than zero.');
      payload.shareWeights = shares;
    }

    setExpenseBusy(true);
    try {
      if (editingExpense) {
        await apiClient.updateExpense(editingExpense.id, payload);
        showToast({ variant: 'success', title: 'Expense updated' });
      } else {
        await apiClient.createExpense(payload);
        showToast({ variant: 'success', title: 'Expense added to trip' });
      }
      setExpenseModalOpen(false);
      setEditingExpense(null);
      await refresh();
    } catch (err) {
      setExpenseError(err instanceof Error ? err.message : 'Could not save expense');
    } finally {
      setExpenseBusy(false);
    }
  };

  const confirmDeleteExpense = async () => {
    if (!deletingExpense) return;
    setDeleteBusy(true);
    try {
      await apiClient.deleteExpense(deletingExpense.id);
      showToast({ variant: 'success', title: 'Expense deleted' });
      setDeletingExpense(null);
      await refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not delete expense',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  /* ---------------- settlements ---------------- */
  const openSettle = (transfer: any) => {
    setSettleTarget(transfer);
    setSettleError(null);
    setSettleForm({
      amount: String(transfer.payableRemainingAmount ?? transfer.remainingAmount ?? transfer.amount ?? ''),
      method: 'UPI',
      reference: '',
      notes: '',
    });
  };

  const submitSettlement = async () => {
    setSettleError(null);
    const amount = Number(settleForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) return setSettleError('Enter a positive amount.');
    const max = Number(settleTarget?.payableRemainingAmount ?? settleTarget?.remainingAmount ?? 0);
    if (amount > max + 0.001) return setSettleError(`Amount cannot exceed ${formatCurrency(max)}.`);
    setSettleBusy(true);
    try {
      await apiClient.reportNettedPayment(trip.groupId, {
        toMemberId: settleTarget.toMemberId,
        amount,
        method: settleForm.method.toLowerCase() as any,
        reference: settleForm.reference.trim() || undefined,
        notes: settleForm.notes.trim() || undefined,
      });
      showToast({
        variant: 'success',
        title: 'Payment reported',
        description: `${settleTarget.toMemberName} must confirm before it is marked paid.`,
      });
      setSettleTarget(null);
      await refresh();
    } catch (err) {
      setSettleError(err instanceof Error ? err.message : 'Could not report payment');
    } finally {
      setSettleBusy(false);
    }
  };

  const handleConfirmPayment = async (paymentId: string) => {
    try {
      await apiClient.confirmPayment(paymentId);
      showToast({ variant: 'success', title: 'Payment confirmed' });
      await refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not confirm payment',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleRejectPayment = async (paymentId: string) => {
    try {
      await apiClient.rejectPayment(paymentId);
      showToast({ variant: 'info', title: 'Payment rejected' });
      await refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not reject payment',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  /* ---------------- itinerary ---------------- */
  const openAddItinerary = () => {
    setEditingItinerary(null);
    setItineraryError(null);
    setItineraryForm(defaultItineraryForm);
    setItineraryOpen(true);
  };

  const openEditItinerary = (item: any) => {
    setEditingItinerary(item);
    setItineraryError(null);
    setItineraryForm({
      title: item.title || '',
      date: String(item.date || '').slice(0, 10),
      time: item.time || '',
      location: item.location || '',
      description: item.description || '',
      estimatedCost: item.estimatedCostPaise === null || item.estimatedCostPaise === undefined
        ? ''
        : String(Number(item.estimatedCostPaise) / 100),
      notes: item.notes || '',
    });
    setItineraryOpen(true);
  };

  const submitItinerary = async () => {
    setItineraryError(null);
    if (!itineraryForm.title.trim()) return setItineraryError('Activity name is required.');
    if (!itineraryForm.date) return setItineraryError('Date is required.');
    const cost = itineraryForm.estimatedCost === '' ? undefined : Number(itineraryForm.estimatedCost);
    if (cost !== undefined && (!Number.isFinite(cost) || cost < 0)) {
      return setItineraryError('Estimated cost must be zero or more.');
    }
    setItineraryBusy(true);
    try {
      const payload = {
        title: itineraryForm.title.trim(),
        date: itineraryForm.date,
        time: itineraryForm.time || '',
        location: itineraryForm.location.trim() || undefined,
        description: itineraryForm.description.trim() || undefined,
        estimatedCost: cost,
        notes: itineraryForm.notes.trim() || undefined,
      };
      if (editingItinerary) {
        await apiClient.updateItineraryItem(trip.id, editingItinerary.id, payload);
        showToast({ variant: 'success', title: 'Itinerary updated' });
      } else {
        await apiClient.createItineraryItem(trip.id, payload);
        showToast({ variant: 'success', title: 'Itinerary entry added' });
      }
      setItineraryOpen(false);
      setEditingItinerary(null);
      await refresh();
    } catch (err) {
      setItineraryError(err instanceof Error ? err.message : 'Could not save itinerary entry');
    } finally {
      setItineraryBusy(false);
    }
  };

  const confirmDeleteItinerary = async () => {
    if (!deletingItinerary) return;
    setItineraryBusy(true);
    try {
      await apiClient.deleteItineraryItem(trip.id, deletingItinerary.id);
      showToast({ variant: 'success', title: 'Itinerary entry deleted' });
      setDeletingItinerary(null);
      await refresh();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not delete entry',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setItineraryBusy(false);
    }
  };

  /* ---------------- export ---------------- */
  const exportCsv = () => {
    if (!detail) return;
    const lines: string[] = [];
    const push = (...cells: unknown[]) => lines.push(cells.map(csvCell).join(','));

    push('Trip Report');
    push('Trip', trip.name);
    push('Destination', trip.destination);
    push('Dates', `${String(trip.startDate).slice(0, 10)} to ${String(trip.endDate).slice(0, 10)}`);
    push('Status', trip.status);
    push('Currency', trip.currency);
    push('Budget', trip.budget ?? '');
    push('Total spent', money(analytics?.totalSpentPaise ?? 0));
    push('');
    push('Members');
    push('Name', 'Email', 'Role', 'Paid', 'Share', 'Net');
    for (const member of members) {
      const row = balanceByMember.get(member.id);
      push(member.name, member.email, member.role, money(row?.totalContributedPaise ?? 0), money(row?.totalAllocatedPaise ?? 0), signedMoney(row?.netBalancePaise ?? 0));
    }
    push('');
    push('Expenses');
    push('Date', 'Title', 'Category', 'Description', 'Amount', 'Paid by', 'Split');
    for (const expense of expenses) {
      push(String(expense.date).slice(0, 10), expense.title, expense.category, expense.description || '', money(Math.round(Number(expense.amount) * 100)), expense.paidBy?.name || '', expense.splitMethod);
    }
    push('');
    push('Expense Shares');
    push('Expense', 'Member', 'Share', 'Paid');
    for (const expense of expenses) {
      for (const share of expense.shares ?? []) {
        push(expense.title, share.member?.name || '', money(Math.round(Number(share.amount) * 100)), share.paid ? 'Yes' : 'No');
      }
    }
    push('');
    push('Settlement History');
    push('Created', 'From', 'To', 'Amount', 'Status', 'Expense');
    for (const settlement of settlements) {
      push(String(settlement.createdAt).slice(0, 10), settlement.fromMember?.name || '', settlement.toMember?.name || '', money(Number(settlement.amountPaise ?? 0)), settlement.status, settlement.expense?.title || '');
    }
    push('');
    push('Category Summary');
    for (const row of analytics?.byCategory ?? []) push(row.category, money(row.amountPaise), `${row.percentage}%`);
    push('');
    push('Final Balances');
    push('Member', 'Net');
    for (const member of members) {
      push(member.name, signedMoney(balanceByMember.get(member.id)?.netBalancePaise ?? 0));
    }

    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `trip-${String(trip.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="space-y-gutter-lg">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  if (error || !detail || !trip) {
    return (
      <div className="space-y-gutter-lg">
        <Link to="/member/trips" className="inline-flex items-center gap-1.5 min-h-11 text-body-sm text-on-surface-variant hover:text-on-surface">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to trips
        </Link>
        <StateBanner
          variant="error"
          title="Could not load trip"
          description={error || 'Trip not found.'}
          actionLabel="Retry"
          onAction={() => {
            setLoading(true);
            loadDetail();
          }}
        />
      </div>
    );
  }

  const warning = analytics?.warningLevel;
  const budgetPaise = Number(trip.budgetPaise ?? 0);
  const spentPaise = Number(analytics?.totalSpentPaise ?? 0);
  const utilization = analytics?.utilizationPercent ?? 0;
  const canEditExpense = (expense: any) =>
    isAdmin || expense.createdById === currentMember?.userId || expense.creator?.id === currentMember?.userId;

  const renderOverview = () => (
    <div className="space-y-gutter-lg">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm sm:gap-gutter-md">
        <Card>
          <CardContent className="p-gutter-md sm:p-gutter-lg">
            <p className="text-label-sm font-label text-on-surface-variant">Total spending</p>
            <p className="text-2xl font-display text-on-surface money tabular-nums mt-1">{money(spentPaise)}</p>
            <p className="text-body-xs text-on-surface-variant mt-0.5">{expenses.length} {pluralize(expenses.length, 'expense')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-gutter-md sm:p-gutter-lg">
            <p className="text-label-sm font-label text-on-surface-variant">Remaining budget</p>
            <p className={`text-2xl font-display money tabular-nums mt-1 ${budgetPaise > 0 && spentPaise > budgetPaise ? 'text-danger' : 'text-on-surface'}`}>
              {budgetPaise > 0 ? money(budgetPaise - spentPaise) : '—'}
            </p>
            <p className="text-body-xs text-on-surface-variant mt-0.5">
              {budgetPaise > 0 ? `of ${money(budgetPaise)} budget` : 'No budget set'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-gutter-md sm:p-gutter-lg">
            <p className="text-label-sm font-label text-on-surface-variant">Outstanding</p>
            <p className="text-2xl font-display text-on-surface money tabular-nums mt-1">
              {formatCurrency(Number(detail.totalOutstanding ?? 0))}
            </p>
            <p className="text-body-xs text-on-surface-variant mt-0.5">Open balances to settle</p>
          </CardContent>
        </Card>
      </div>

      {budgetPaise > 0 && (
        <Card>
          <CardContent className="p-gutter-md sm:p-gutter-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-body-sm font-medium text-on-surface">Budget used</p>
              <span className={`text-body-sm font-medium ${warning === 'OVER_100' ? 'text-danger' : warning === 'WARN_90' ? 'text-warning' : 'text-on-surface'}`}>
                {utilization}%{warning === 'OVER_100' ? ' · over budget' : ''}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-surface-container-high overflow-hidden">
              <motion.div
                initial={{ width: prefersReducedMotion ? `${Math.min(100, utilization)}%` : 0 }}
                animate={{ width: `${Math.min(100, utilization)}%` }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className={`h-full rounded-full ${warning === 'OVER_100' ? 'bg-danger' : warning === 'WARN_90' ? 'bg-warning' : 'bg-accent'}`}
              />
            </div>
            {warning && warning !== 'NONE' && (
              <div className={`flex items-start gap-2 rounded-lg p-2.5 text-body-sm ${
                warning === 'OVER_100' ? 'bg-danger-container text-on-danger-container' : warning === 'WARN_90' ? 'bg-warning-container text-on-warning-container' : 'bg-surface-container-low text-on-surface-variant'
              }`}>
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {warning === 'OVER_100'
                    ? 'Trip spending has reached or crossed the budget.'
                    : warning === 'WARN_90'
                      ? 'Trip has used at least 90% of the budget.'
                      : 'Trip has used at least 75% of the budget.'}
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        <Card>
          <CardHeader>
            <h3 className="text-title-md font-title text-on-surface">Who paid and who owes</h3>
          </CardHeader>
          <CardContent className="p-0">
            {members.length === 0 ? (
              <p className="p-gutter-md text-body-sm text-on-surface-variant">No members yet.</p>
            ) : (
              <div className="divide-y divide-outline-variant/50">
                {members.map((member) => {
                  const row = balanceByMember.get(member.id);
                  const net = Number(row?.netBalancePaise ?? 0);
                  return (
                    <div key={member.id} className="flex items-center justify-between gap-3 px-gutter-md py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={member.name} src={member.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-body-sm font-medium text-on-surface truncate">{member.name}</p>
                          <p className="text-body-xs text-on-surface-variant">
                            Paid {money(row?.totalContributedPaise ?? 0)} · Share {money(row?.totalAllocatedPaise ?? 0)}
                          </p>
                        </div>
                      </div>
                      <span className={`shrink-0 text-body-sm font-medium tabular-nums ${net > 0 ? 'text-success' : net < 0 ? 'text-danger' : 'text-on-surface-variant'}`}>
                        {signedMoney(net)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-title-md font-title text-on-surface">Spending by category</h3>
          </CardHeader>
          <CardContent>
            {(analytics?.byCategory ?? []).length === 0 ? (
              <p className="text-body-sm text-on-surface-variant">Add trip expenses to see the breakdown.</p>
            ) : (
              <div className="space-y-3">
                {(analytics?.byCategory ?? []).map((row: any, index: number) => (
                  <div key={row.category} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-body-sm">
                      <span className="capitalize text-on-surface">{row.category}</span>
                      <span className="text-on-surface-variant tabular-nums">
                        <span className="text-on-surface font-medium">{money(row.amountPaise)}</span> ({row.percentage}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                      <motion.div
                        initial={{ width: prefersReducedMotion ? `${row.percentage}%` : 0 }}
                        animate={{ width: `${row.percentage}%` }}
                        transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: index * 0.04, ease: [0.22, 1, 0.36, 1] }}
                        className="h-full rounded-full bg-accent"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        <Card>
          <CardHeader className="flex items-center justify-between gap-2">
            <h3 className="text-title-md font-title text-on-surface">Recent expenses</h3>
            <button type="button" onClick={() => setActiveTab('expenses')} className="inline-flex min-h-11 items-center px-2 text-body-sm text-primary hover:underline cursor-pointer">
              View all
            </button>
          </CardHeader>
          <CardContent className="p-0">
            {expenses.length === 0 ? (
              <p className="px-gutter-md pb-gutter-md text-body-sm text-on-surface-variant">No trip expenses yet.</p>
            ) : (
              <div className="divide-y divide-outline-variant/50">
                {expenses.slice(0, 4).map((expense: any) => (
                  <div key={expense.id} className="flex items-center justify-between gap-3 px-gutter-md py-2.5">
                    <div className="min-w-0">
                      <p className="text-body-sm font-medium text-on-surface truncate">{expense.title}</p>
                      <p className="text-body-xs text-on-surface-variant">{formatShortDate(expense.date)} · {expense.paidBy?.name || 'Member'}</p>
                    </div>
                    <span className="shrink-0 text-body-sm font-medium money tabular-nums text-on-surface">{formatCurrency(Number(expense.amount))}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center justify-between gap-2">
            <h3 className="text-title-md font-title text-on-surface">Upcoming itinerary</h3>
            <button type="button" onClick={() => setActiveTab('itinerary')} className="inline-flex min-h-11 items-center px-2 text-body-sm text-primary hover:underline cursor-pointer">
              View all
            </button>
          </CardHeader>
          <CardContent className="p-0">
            {itinerary.length === 0 ? (
              <p className="px-gutter-md pb-gutter-md text-body-sm text-on-surface-variant">No itinerary entries yet.</p>
            ) : (
              <div className="divide-y divide-outline-variant/50">
                {itinerary.slice(0, 4).map((item: any) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 px-gutter-md py-2.5">
                    <div className="min-w-0">
                      <p className="text-body-sm font-medium text-on-surface truncate">{item.title}</p>
                      <p className="text-body-xs text-on-surface-variant">
                        {formatShortDate(item.date)}{item.time ? ` · ${item.time}` : ''}{item.location ? ` · ${item.location}` : ''}
                      </p>
                    </div>
                    {item.estimatedCostPaise !== null && item.estimatedCostPaise !== undefined && (
                      <span className="shrink-0 text-body-sm tabular-nums text-on-surface-variant">{money(Number(item.estimatedCostPaise))}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {(analytics?.byMember ?? []).length > 0 && (
        <Card>
          <CardHeader>
            <h3 className="text-title-md font-title text-on-surface">Spending by member</h3>
          </CardHeader>
          <CardContent className="space-y-3">
            {(analytics?.byMember ?? []).map((row: any) => {
              const percent = spentPaise > 0 ? Math.round((row.amountPaise / spentPaise) * 100) : 0;
              return (
                <div key={row.memberId} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-body-sm">
                    <span className="text-on-surface">{membersById.get(row.memberId)?.name || 'Member'}</span>
                    <span className="tabular-nums text-on-surface font-medium">{money(row.amountPaise)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                    <motion.div
                      initial={{ width: prefersReducedMotion ? `${percent}%` : 0 }}
                      animate={{ width: `${percent}%` }}
                      transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full rounded-full bg-primary/70"
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {(analytics?.dailyTrend ?? []).length > 0 && (
        <Card>
          <CardHeader>
            <h3 className="text-title-md font-title text-on-surface">Daily spending trend</h3>
          </CardHeader>
          <CardContent>
            <div className="flex items-end gap-2 h-36 overflow-x-auto hide-scrollbar pb-1">
              {(analytics?.dailyTrend ?? []).map((row: any, index: number) => {
                const max = Math.max(...(analytics?.dailyTrend ?? []).map((item: any) => item.amountPaise), 1);
                const height = Math.max(6, Math.round((row.amountPaise / max) * 100));
                return (
                  <div key={row.date} className="flex-1 min-w-[42px] flex flex-col items-center gap-1">
                    <span className="text-[10px] text-on-surface-variant tabular-nums whitespace-nowrap">{formatMonthDay(row.date)}</span>
                    <div className="w-full flex items-end h-24">
                      <motion.div
                        initial={{ height: prefersReducedMotion ? `${height}%` : 0 }}
                        animate={{ height: `${height}%` }}
                        transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: index * 0.04, ease: [0.22, 1, 0.36, 1] }}
                        className="w-full rounded-t-md bg-accent"
                        title={`${row.date}: ${money(row.amountPaise)}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );

  const renderExpenses = () => (
    <div className="space-y-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm text-on-surface-variant">
          {expenses.length} {pluralize(expenses.length, 'expense')} · {money(spentPaise)} total
        </p>
        <Button leftIcon={<Plus className="h-4 w-4" />} size="sm" onClick={openAddExpense}>
          Add trip expense
        </Button>
      </div>
      {expenseError && !expenseModalOpen && <StateBanner variant="error" title={expenseError} compact />}
      {expenses.length === 0 ? (
        <Card>
          <CardContent className="py-gutter-xl">
            <EmptyState
              icon={<ReceiptText className="h-5 w-5 text-on-surface-variant" />}
              title="No trip expenses yet"
              description="Add the first expense. It will use the same splitting and settlement rules as group expenses."
              action={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={openAddExpense}>Add expense</Button>}
            />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <StaggerGroup respectReducedMotion className="divide-y divide-outline-variant/50">
              {expenses.map((expense: any) => (
                <motion.div key={expense.id} variants={memberListItemVariants} className="p-gutter-md">
                  <div className="flex items-start gap-3">
                    <span className="h-9 w-9 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px] text-on-accent-tint" aria-hidden="true">
                        {CATEGORY_ICONS[String(expense.category).toLowerCase()] || 'category'}
                      </span>
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface break-words">{expense.title}</p>
                          <p className="text-body-xs text-on-surface-variant">
                            {formatShortDate(expense.date)} · Paid by {expense.paidBy?.name || 'Member'} · {String(expense.splitMethod || '').toLowerCase()} split
                          </p>
                        </div>
                        <p className="text-body-md font-medium money tabular-nums text-on-surface shrink-0">
                          {formatCurrency(Number(expense.amount))}
                        </p>
                      </div>
                      {expense.description && (
                        <p className="text-body-xs text-on-surface-variant mt-1 break-words">{expense.description}</p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        {(expense.shares ?? []).slice(0, 6).map((share: any) => (
                          <span key={share.memberId} className="inline-flex items-center rounded-full bg-surface-container px-2 py-0.5 text-label-sm text-on-surface">
                            {share.member?.name || 'Member'}: {formatCurrency(Number(share.amount))}
                          </span>
                        ))}
                      </div>
                      {canEditExpense(expense) && (
                        <div className="flex flex-wrap items-center gap-1 mt-2">
                          <Button variant="ghost" size="sm" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={() => openEditExpense(expense)}>
                            Edit
                          </Button>
                          <Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-3.5 w-3.5 text-danger" />} onClick={() => setDeletingExpense(expense)}>
                            Delete
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              ))}
            </StaggerGroup>
          </CardContent>
        </Card>
      )}
    </div>
  );

  const renderMembers = () => (
    <div className="space-y-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm text-on-surface-variant">
          {members.length} {pluralize(members.length, 'member')}
        </p>
        {isAdmin && (
          <Button size="sm" leftIcon={<UserPlus className="h-4 w-4" />} onClick={() => setInviteOpen(true)}>
            Invite member
          </Button>
        )}
      </div>
      <Card>
        <CardContent className="p-0">
          <div className="divide-y divide-outline-variant/50">
            <div className="hidden sm:grid grid-cols-[1.6fr_1fr_1fr_1fr] gap-3 px-gutter-md py-2 text-label-sm font-label text-on-surface-variant">
              <span>Member</span><span className="text-right">Total paid</span><span className="text-right">Personal share</span><span className="text-right">Net balance</span>
            </div>
            {members.map((member) => {
              const row = balanceByMember.get(member.id);
              const net = Number(row?.netBalancePaise ?? 0);
              const owed = Math.max(0, -net);
              const receivable = Math.max(0, net);
              return (
                <div key={member.id} className="p-gutter-md">
                  <div className="grid grid-cols-1 sm:grid-cols-[1.6fr_1fr_1fr_1fr] gap-2 sm:gap-3 sm:items-center">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={member.name} src={member.avatarUrl} size="md" />
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium text-on-surface truncate">
                          {member.name}
                          {member.id === currentMember?.id && <span className="text-on-surface-variant font-normal"> (You)</span>}
                        </p>
                        <p className="text-body-xs text-on-surface-variant truncate">
                          {member.email}
                          {member.role === 'ADMIN' ? ' · Trip admin' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 sm:contents gap-2 text-body-xs sm:text-body-sm">
                      <div className="sm:text-right">
                        <p className="text-on-surface-variant sm:hidden">Paid</p>
                        <p className="tabular-nums text-on-surface">{money(row?.totalContributedPaise ?? 0)}</p>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-on-surface-variant sm:hidden">Share</p>
                        <p className="tabular-nums text-on-surface">{money(row?.totalAllocatedPaise ?? 0)}</p>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-on-surface-variant sm:hidden">Net</p>
                        <p className={`tabular-nums font-medium ${net > 0 ? 'text-success' : net < 0 ? 'text-danger' : 'text-on-surface'}`}>
                          {signedMoney(net)}
                        </p>
                      </div>
                    </div>
                  </div>
                  {(owed > 0 || receivable > 0) && (
                    <p className="text-body-xs text-on-surface-variant mt-1.5 sm:pl-[46px]">
                      {owed > 0 ? `Owes ${money(owed)}` : `Is owed ${money(receivable)}`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );

  const renderSettlements = () => {
    return (
      <div className="space-y-gutter-lg">
        <section aria-labelledby="trip-suggested-transfers">
          <div className="flex items-center justify-between gap-2 mb-gutter-md">
            <h3 id="trip-suggested-transfers" className="text-title-md font-title text-on-surface">Suggested payments</h3>
            <span className="text-body-sm text-on-surface-variant">{nettedSettlements.length}</span>
          </div>
          {nettedSettlements.length === 0 ? (
            <Card>
              <CardContent className="py-gutter-lg">
                <EmptyState
                  icon={<Check className="h-5 w-5 text-success" />}
                  title="All settled"
                  description="No open balances between trip members right now."
                />
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-gutter-md">
              {nettedSettlements.map((transfer) => {
                const isDebtor = transfer.fromMemberId === currentMember?.id;
                const isCreditor = transfer.toMemberId === currentMember?.id;
                const payable = Number(transfer.payableRemainingPaise ?? 0);
                const pending = Number(transfer.pendingAmountPaise ?? 0);
                return (
                  <Card key={transfer.id}>
                    <CardContent className="p-gutter-md space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-body-md font-medium text-on-surface break-words">
                            {transfer.fromMemberName} <span className="text-on-surface-variant font-normal">owes</span> {transfer.toMemberName}
                          </p>
                          <p className="text-body-xs text-on-surface-variant">
                            {transfer.expenseTitle || 'Trip balance'}
                            {pending > 0 ? ` · ${money(pending)} awaiting confirmation` : ''}
                          </p>
                        </div>
                        <p className="text-title-md font-title money tabular-nums text-on-surface shrink-0">
                          {money(Number(transfer.remainingPaise ?? 0))}
                        </p>
                      </div>
                      {transfer.breakdown?.length > 0 && (
                        <div className="rounded-lg bg-surface-container-low p-2.5 space-y-1 text-body-xs">
                          {transfer.breakdown.slice(0, 3).map((item: any) => (
                            <div key={`${item.settlementId}-${item.expenseId}`} className="flex items-center justify-between gap-2">
                              <span className="truncate text-on-surface-variant">{item.expenseTitle}</span>
                              <span className="shrink-0 tabular-nums text-on-surface">{money(Math.round(Number(item.remainingAmount ?? 0) * 100))}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {isDebtor && payable > 0 && (
                        <Button size="sm" leftIcon={<HandCoins className="h-4 w-4" />} onClick={() => openSettle(transfer)}>
                          Report payment
                        </Button>
                      )}
                      {!isDebtor && payable > 0 && (
                        <p className="text-body-xs text-on-surface-variant">Only {transfer.fromMemberName} can report this payment.</p>
                      )}

                      {(transfer.awaitingPayments ?? []).length > 0 && (
                        <div className="space-y-2">
                          {(transfer.awaitingPayments ?? []).map((payment: any) => (
                            <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-outline-variant p-2.5">
                              <div className="min-w-0 text-body-xs">
                                <p className="text-on-surface font-medium">
                                  {payment.member?.name || membersById.get(payment.memberId)?.name || 'Member'} reported {formatCurrency(Number(payment.amount))}
                                </p>
                                <p className="text-on-surface-variant">
                                  {String(payment.method || '').toLowerCase()} · {formatShortDate(payment.paidAt)}
                                </p>
                              </div>
                              {isCreditor ? (
                                <div className="flex items-center gap-1.5">
                                  <Button size="sm" onClick={() => handleConfirmPayment(payment.id)}>Confirm</Button>
                                  <Button size="sm" variant="secondary" onClick={() => handleRejectPayment(payment.id)}>Reject</Button>
                                </div>
                              ) : (
                                <span className="text-label-sm text-warning">Awaiting confirmation</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="trip-settlement-history">
          <div className="flex items-center justify-between gap-2 mb-gutter-md">
            <h3 id="trip-settlement-history" className="text-title-md font-title text-on-surface">Settlement history</h3>
            <span className="text-body-sm text-on-surface-variant">{settlements.length}</span>
          </div>
          {settlements.length === 0 ? (
            <Card>
              <CardContent className="py-gutter-lg text-center text-body-sm text-on-surface-variant">
                No settlement history yet.
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <div className="divide-y divide-outline-variant/50">
                  {settlements.map((row) => (
                    <div key={row.id} className="flex flex-wrap items-start justify-between gap-2 px-gutter-md py-2.5">
                      <div className="min-w-0">
                        <p className="text-body-sm text-on-surface break-words">
                          {row.fromMember?.name || 'Member'} → {row.toMember?.name || 'Member'}
                        </p>
                        <p className="text-body-xs text-on-surface-variant">
                          {row.expense?.title || 'Trip balance'} · {row.status.toLowerCase()}
                          {row.status === 'COMPLETED' ? ' · confirmed' : row.confirmedPaise > 0 ? ` · ${money(row.confirmedPaise)} confirmed` : ''}
                        </p>
                      </div>
                      <p className="text-body-sm font-medium money tabular-nums text-on-surface shrink-0">{money(row.amountPaise)}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </section>
      </div>
    );
  };

  const renderItinerary = () => (
    <div className="space-y-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-body-sm text-on-surface-variant">
          {itinerary.length} {pluralize(itinerary.length, 'activity')} (activities)
        </p>
        <Button size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openAddItinerary}>
          Add activity
        </Button>
      </div>
      {itinerary.length === 0 ? (
        <Card>
          <CardContent className="py-gutter-xl">
            <EmptyState
              icon={<CalendarDays className="h-5 w-5 text-on-surface-variant" />}
              title="No itinerary yet"
              description="Plan activities, places and rough costs so everyone knows the plan."
              action={<Button leftIcon={<Plus className="h-4 w-4" />} onClick={openAddItinerary}>Add first activity</Button>}
            />
          </CardContent>
        </Card>
      ) : (
        <ol className="relative space-y-gutter-md before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-px before:bg-outline-variant">
          {itinerary.map((item: any, index: number) => {
            const canEdit = isAdmin || item.createdById === currentMember?.userId;
            return (
              <motion.li
                key={item.id}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.2, delay: Math.min(index * 0.04, 0.25) }}
                className="relative pl-10"
              >
                <span className="absolute left-0 top-3 h-8 w-8 rounded-full bg-accent-tint border-2 border-surface flex items-center justify-center text-on-accent-tint" aria-hidden="true">
                  <MapPin className="h-4 w-4" />
                </span>
                <Card>
                  <CardContent className="p-gutter-md space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-body-md font-medium text-on-surface break-words">{item.title}</p>
                        <p className="text-body-xs text-on-surface-variant">
                          {formatShortDate(item.date)}
                          {item.time ? ` · ${item.time}` : ''}
                          {item.location ? ` · ${item.location}` : ''}
                        </p>
                      </div>
                      {item.estimatedCostPaise !== null && item.estimatedCostPaise !== undefined && (
                        <span className="shrink-0 text-body-sm font-medium money tabular-nums text-on-surface">
                          {money(Number(item.estimatedCostPaise))}
                        </span>
                      )}
                    </div>
                    {item.description && <p className="text-body-sm text-on-surface-variant break-words">{item.description}</p>}
                    {item.notes && <p className="text-body-xs text-on-surface-variant break-words">Note: {item.notes}</p>}
                    {canEdit && (
                      <div className="flex items-center gap-1 pt-1">
                        <Button variant="ghost" size="sm" leftIcon={<Pencil className="h-3.5 w-3.5" />} onClick={() => openEditItinerary(item)}>Edit</Button>
                        <Button variant="ghost" size="sm" leftIcon={<Trash2 className="h-3.5 w-3.5 text-danger" />} onClick={() => setDeletingItinerary(item)}>Delete</Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </motion.li>
            );
          })}
        </ol>
      )}
    </div>
  );

  return (
    <div className="space-y-gutter-lg">
      <Link to="/member/trips" className="inline-flex items-center gap-1.5 min-h-11 text-body-sm text-on-surface-variant hover:text-on-surface">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to trips
      </Link>

      {error && (
        <StateBanner variant="error" title="Could not refresh trip" description={error} actionLabel="Retry" onAction={() => loadDetail()} />
      )}

      <Card className="overflow-hidden">
        <div className="relative h-36 sm:h-48 overflow-hidden">
          {trip.coverImageUrl ? (
            <img src={trip.coverImageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <PastelPanel tone="mint" className="h-full w-full flex items-center justify-center">
              <PastelDecoration tone="mint" />
              <div className="relative flex items-center gap-3 text-on-mint">
                <FinIllustration kind="suitcase" animated className="h-20 w-20 sm:h-24 sm:w-24" />
                <div className="hidden sm:block">
                  <p className="text-label-sm font-label text-on-mint/75">Trip</p>
                  <p className="text-title-md font-title text-on-mint">{trip.destination}</p>
                </div>
              </div>
            </PastelPanel>
          )}
        </div>
        <CardContent className="p-gutter-md sm:p-gutter-lg space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-headline-lg font-headline text-on-surface break-words">{trip.name}</h1>
                <span className={`rounded-full px-2.5 py-0.5 text-label-sm font-label capitalize ${STATUS_STYLES[trip.status] || STATUS_STYLES.upcoming}`}>
                  {trip.status}
                </span>
              </div>
              <p className="text-body-md text-on-surface-variant mt-0.5">{trip.destination}</p>
              <p className="text-body-sm text-on-surface-variant mt-1 inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  {formatShortDate(trip.startDate)} – {formatShortDate(trip.endDate)}
                  {durationLabel(trip.startDate, trip.endDate) ? ` · ${durationLabel(trip.startDate, trip.endDate)}` : ''}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  {members.length} {pluralize(members.length, 'member')}
                </span>
              </p>
              {trip.description && <p className="text-body-sm text-on-surface-variant mt-2 max-w-2xl break-words">{trip.description}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" leftIcon={<Download className="h-4 w-4" />} onClick={exportCsv}>
                Export CSV
              </Button>
              {isAdmin && trip.status !== 'archived' && (
                <Button variant="tertiary" size="sm" leftIcon={<Settings2 className="h-4 w-4" />} onClick={() => setLifecycleConfirm('COMPLETED')} disabled={statusBusy}>
                  Complete
                </Button>
              )}
              {isAdmin && trip.status !== 'archived' && (
                <Button variant="tertiary" size="sm" onClick={() => setLifecycleConfirm('ARCHIVED')} disabled={statusBusy}>
                  Archive
                </Button>
              )}
              {isAdmin && (trip.status === 'completed' || trip.status === 'archived') && (
                <Button variant="tertiary" size="sm" onClick={handleReopen} loading={statusBusy}>
                  Reopen
                </Button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {members.slice(0, 8).map((member) => (
              <Avatar key={member.id} name={member.name} src={member.avatarUrl} size="sm" />
            ))}
            {members.length > 8 && <span className="text-body-xs text-on-surface-variant">+{members.length - 8} more</span>}
          </div>
        </CardContent>
      </Card>

      <div className="overflow-x-auto hide-scrollbar -mx-gutter-md px-gutter-md sm:mx-0 sm:px-0">
        <div role="tablist" aria-label="Trip sections" className="inline-flex min-w-full sm:min-w-0 gap-1 bg-surface-container-low rounded-xl p-1">
          {TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex flex-1 items-center justify-center sm:flex-none min-h-11 sm:min-h-10 px-3.5 rounded-lg text-body-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  selected ? 'text-on-mint' : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="trip-tab-active"
                    className="absolute inset-0 rounded-lg bg-mint shadow-card"
                    transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 36 }}
                    aria-hidden="true"
                  />
                )}
                <span className="relative">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
          transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
        >
          {activeTab === 'overview' && renderOverview()}
          {activeTab === 'expenses' && renderExpenses()}
          {activeTab === 'members' && renderMembers()}
          {activeTab === 'settlements' && renderSettlements()}
          {activeTab === 'itinerary' && renderItinerary()}
        </motion.div>
      </AnimatePresence>

      {/* Invite member */}
      <Modal
        open={inviteOpen}
        onClose={() => {
          if (!inviteBusy) setInviteOpen(false);
        }}
        title="Invite trip member"
        size="sm"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setInviteOpen(false)} disabled={inviteBusy} className="w-full sm:w-auto">Cancel</Button>
            <Button type="submit" form="invite-trip-member-form" loading={inviteBusy} className="w-full sm:w-auto">Send invite</Button>
          </>
        }
      >
        <form
          id="invite-trip-member-form"
          onSubmit={(event) => {
            event.preventDefault();
            handleInvite();
          }}
        >
          <Input
            label="Email address"
            type="email"
            placeholder="friend@example.com"
            value={inviteEmail}
            onChange={(event) => setInviteEmail(event.target.value)}
            required
            autoFocus
          />
          <p className="text-body-xs text-on-surface-variant mt-1.5">
            The person must already have a SubTrack account. They will get a notification.
          </p>
        </form>
      </Modal>

      {/* Expense modal */}
      <Modal
        open={expenseModalOpen}
        onClose={() => {
          if (!expenseBusy) setExpenseModalOpen(false);
        }}
        title={editingExpense ? 'Edit trip expense' : 'Add trip expense'}
        size="md"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setExpenseModalOpen(false)} disabled={expenseBusy} className="w-full sm:w-auto">Cancel</Button>
            <Button type="submit" form="trip-expense-form" loading={expenseBusy} className="w-full sm:w-auto">
              {editingExpense ? 'Save changes' : 'Add expense'}
            </Button>
          </>
        }
      >
        <form
          id="trip-expense-form"
          onSubmit={(event) => {
            event.preventDefault();
            submitExpense();
          }}
          className="space-y-gutter-md"
        >
          {expenseError && <StateBanner variant="error" title="Check the form" description={expenseError} compact />}
          <Input
            label="Title"
            placeholder="e.g. Beach shack dinner"
            value={expenseForm.title}
            onChange={(event) => setExpenseForm((prev) => ({ ...prev, title: event.target.value }))}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
            <Input
              label="Amount"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              value={expenseForm.amount}
              onChange={(event) => setExpenseForm((prev) => ({ ...prev, amount: event.target.value }))}
              required
            />
            <Select
              label="Category"
              value={expenseForm.category}
              onChange={(event) => setExpenseForm((prev) => ({ ...prev, category: event.target.value }))}
              options={CATEGORIES.map((category) => ({ value: category, label: category[0].toUpperCase() + category.slice(1) }))}
            />
            <Input
              label="Date"
              type="date"
              value={expenseForm.date}
              onChange={(event) => setExpenseForm((prev) => ({ ...prev, date: event.target.value }))}
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <Select
              label="Paid by"
              value={expenseForm.paidBy}
              onChange={(event) => setExpenseForm((prev) => ({ ...prev, paidBy: event.target.value }))}
              options={members.map((member) => ({ value: member.id, label: member.name }))}
            />
            <Select
              label="Split method"
              value={expenseForm.splitMethod}
              onChange={(event) => setExpenseForm((prev) => ({ ...prev, splitMethod: event.target.value as any }))}
              options={[
                { value: 'equal', label: 'Equal' },
                { value: 'exact', label: 'Exact amounts' },
                { value: 'percentage', label: 'Percentage' },
                { value: 'shares', label: 'Shares' },
              ]}
            />
          </div>
          <Textarea
            label="Description (optional)"
            rows={2}
            value={expenseForm.description}
            onChange={(event) => setExpenseForm((prev) => ({ ...prev, description: event.target.value }))}
          />
          <div>
            <p className="text-label-md font-label text-on-surface mb-1.5">Participants</p>
            <div className="flex flex-wrap gap-2">
              {members.map((member) => {
                const selected = expenseForm.participants.includes(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleParticipant(member.id)}
                    className={`min-h-11 sm:min-h-9 px-3 rounded-lg border text-body-sm transition-colors cursor-pointer ${
                      selected ? 'border-accent bg-accent-tint text-on-accent-tint' : 'border-outline-variant text-on-surface hover:bg-surface-container-lowest'
                    }`}
                  >
                    {member.name}
                  </button>
                );
              })}
            </div>
          </div>
          {expenseForm.splitMethod !== 'equal' && (
            <div className="space-y-2">
              <p className="text-label-md font-label text-on-surface">
                {expenseForm.splitMethod === 'exact' ? 'Exact amounts' : expenseForm.splitMethod === 'percentage' ? 'Percentages (%)' : 'Share weights'}
              </p>
              {expenseForm.participants.length === 0 ? (
                <p className="text-body-xs text-on-surface-variant">Select participants first.</p>
              ) : (
                <div className="space-y-2">
                  {expenseForm.participants.map((memberId) => {
                    const member = membersById.get(memberId);
                    const value = expenseForm.splitMethod === 'exact'
                      ? expenseForm.customShares[memberId] ?? ''
                      : expenseForm.splitMethod === 'percentage'
                        ? expenseForm.percentages[memberId] ?? ''
                        : expenseForm.weights[memberId] ?? '1';
                    const setValue = (next: string) => setExpenseForm((prev) => {
                      if (prev.splitMethod === 'exact') return { ...prev, customShares: { ...prev.customShares, [memberId]: next } };
                      if (prev.splitMethod === 'percentage') return { ...prev, percentages: { ...prev.percentages, [memberId]: next } };
                      return { ...prev, weights: { ...prev.weights, [memberId]: next } };
                    });
                    return (
                      <div key={memberId} className="flex items-center justify-between gap-3">
                        <label htmlFor={`split-${memberId}`} className="text-body-sm text-on-surface truncate">{member?.name || 'Member'}</label>
                        <input
                          id={`split-${memberId}`}
                          type="number"
                          step={expenseForm.splitMethod === 'percentage' ? '0.01' : '0.01'}
                          min="0"
                          value={value}
                          onChange={(event) => setValue(event.target.value)}
                          className="w-28 min-h-11 sm:min-h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-3 text-body-sm text-on-surface text-right tabular-nums"
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </form>
      </Modal>

      {/* Report payment modal */}
      <Modal
        open={Boolean(settleTarget)}
        onClose={() => {
          if (!settleBusy) setSettleTarget(null);
        }}
        title="Report trip payment"
        description={settleTarget ? `Paying ${settleTarget.toMemberName}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setSettleTarget(null)} disabled={settleBusy} className="w-full sm:w-auto">Cancel</Button>
            <Button type="submit" form="trip-settle-form" loading={settleBusy} className="w-full sm:w-auto">Report payment</Button>
          </>
        }
      >
        <form
          id="trip-settle-form"
          onSubmit={(event) => {
            event.preventDefault();
            submitSettlement();
          }}
          className="space-y-gutter-md"
        >
          {settleError && <StateBanner variant="error" title="Check the payment" description={settleError} compact />}
          <Input
            label="Amount"
            type="number"
            step="0.01"
            min="0.01"
            value={settleForm.amount}
            onChange={(event) => setSettleForm((prev) => ({ ...prev, amount: event.target.value }))}
            required
          />
          <Select
            label="Method"
            value={settleForm.method}
            onChange={(event) => setSettleForm((prev) => ({ ...prev, method: event.target.value }))}
            options={[
              { value: 'UPI', label: 'UPI' },
              { value: 'CASH', label: 'Cash' },
              { value: 'BANK_TRANSFER', label: 'Bank transfer' },
            ]}
          />
          <Input
            label="Reference (optional)"
            placeholder="UPI reference or note"
            value={settleForm.reference}
            onChange={(event) => setSettleForm((prev) => ({ ...prev, reference: event.target.value }))}
          />
          <Input
            label="Notes (optional)"
            value={settleForm.notes}
            onChange={(event) => setSettleForm((prev) => ({ ...prev, notes: event.target.value }))}
          />
          <p className="text-body-xs text-on-surface-variant">
            The receiver must confirm this payment before the balance is marked settled.
          </p>
        </form>
      </Modal>

      {/* Itinerary modal */}
      <Modal
        open={itineraryOpen}
        onClose={() => {
          if (!itineraryBusy) setItineraryOpen(false);
        }}
        title={editingItinerary ? 'Edit itinerary entry' : 'Add itinerary entry'}
        size="sm"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setItineraryOpen(false)} disabled={itineraryBusy} className="w-full sm:w-auto">Cancel</Button>
            <Button type="submit" form="trip-itinerary-form" loading={itineraryBusy} className="w-full sm:w-auto">
              {editingItinerary ? 'Save changes' : 'Add entry'}
            </Button>
          </>
        }
      >
        <form
          id="trip-itinerary-form"
          onSubmit={(event) => {
            event.preventDefault();
            submitItinerary();
          }}
          className="space-y-gutter-md"
        >
          {itineraryError && <StateBanner variant="error" title="Check the form" description={itineraryError} compact />}
          <Input
            label="Activity name"
            placeholder="e.g. Sunset cruise"
            value={itineraryForm.title}
            onChange={(event) => setItineraryForm((prev) => ({ ...prev, title: event.target.value }))}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <Input
              label="Date"
              type="date"
              value={itineraryForm.date}
              onChange={(event) => setItineraryForm((prev) => ({ ...prev, date: event.target.value }))}
              required
            />
            <Input
              label="Time (optional)"
              type="time"
              value={itineraryForm.time}
              onChange={(event) => setItineraryForm((prev) => ({ ...prev, time: event.target.value }))}
            />
          </div>
          <Input
            label="Location (optional)"
            value={itineraryForm.location}
            onChange={(event) => setItineraryForm((prev) => ({ ...prev, location: event.target.value }))}
          />
          <Input
            label="Estimated cost (optional)"
            type="number"
            min="0"
            step="0.01"
            value={itineraryForm.estimatedCost}
            onChange={(event) => setItineraryForm((prev) => ({ ...prev, estimatedCost: event.target.value }))}
          />
          <Textarea
            label="Description (optional)"
            rows={2}
            value={itineraryForm.description}
            onChange={(event) => setItineraryForm((prev) => ({ ...prev, description: event.target.value }))}
          />
          <Input
            label="Notes (optional)"
            value={itineraryForm.notes}
            onChange={(event) => setItineraryForm((prev) => ({ ...prev, notes: event.target.value }))}
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(lifecycleConfirm)}
        onClose={() => {
          if (!statusBusy) setLifecycleConfirm(null);
        }}
        onConfirm={handleLifecycle}
        title={lifecycleConfirm === 'COMPLETED' ? 'Complete this trip?' : 'Archive this trip?'}
        description={
          lifecycleConfirm === 'COMPLETED'
            ? 'The trip will move to history. Expenses, payments and settlement records stay intact.'
            : 'The trip will be hidden from active planning. All records stay available in history.'
        }
        confirmLabel={lifecycleConfirm === 'COMPLETED' ? 'Complete trip' : 'Archive trip'}
        loading={statusBusy}
      />

      <ConfirmDialog
        open={Boolean(deletingExpense)}
        onClose={() => {
          if (!deleteBusy) setDeletingExpense(null);
        }}
        onConfirm={confirmDeleteExpense}
        title="Delete this expense?"
        description={deletingExpense ? `"${deletingExpense.title}" will be removed from the trip. Completed payments and history are kept.` : ''}
        confirmLabel="Delete expense"
        destructive
        loading={deleteBusy}
      />

      <ConfirmDialog
        open={Boolean(deletingItinerary)}
        onClose={() => {
          if (!itineraryBusy) setDeletingItinerary(null);
        }}
        onConfirm={confirmDeleteItinerary}
        title="Delete itinerary entry?"
        description={deletingItinerary ? `"${deletingItinerary.title}" will be removed from the plan.` : ''}
        confirmLabel="Delete entry"
        destructive
        loading={itineraryBusy}
      />
    </div>
  );
};
