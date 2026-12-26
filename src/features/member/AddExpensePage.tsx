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
import { formatCurrency } from '../../utils/format';
import { EXPENSE_CATEGORIES } from '../../data/mockData';
import { X, Save, Calculator } from 'lucide-react';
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
  customShares: Record<string, number>;
  description: string;
}

export const AddExpensePage: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState<FormData>({
    title: '',
    amount: '',
    category: 'food',
    date: new Date().toISOString().split('T')[0],
    paidBy: '',
    participants: [],
    splitMethod: 'equal',
    customShares: {},
    description: '',
  });

  useEffect(() => {
    if (!groupId) return;
    const fetchMembers = async () => {
      try {
        const memberList = await apiClient.listGroupMembers(groupId);
        setMembers(memberList);
        // Set current user as default payer
        const currentMember = memberList.find((m: { userId: string }) => m.userId === user?.id);
        if (currentMember) {
          setFormData((prev) => ({ ...prev, paidBy: currentMember.id, participants: [currentMember.id] }));
        }
      } catch (err) {
        // Error handled by empty state
      } finally {
        setLoading(false);
      }
    };
    fetchMembers();
  }, [groupId, user]);

  useEffect(() => {
    // Initialize participants with all members by default
    if (members.length > 0 && formData.participants.length === 0) {
      const allMemberIds = members.map((m) => m.id);
      setFormData((prev) => ({ ...prev, participants: allMemberIds }));
    }
  }, [members, formData.participants.length]);

  // Calculate shares
  const getShares = () => {
    const { amount, splitMethod, participants, customShares } = formData;
    const num = parseFloat(amount) || 0;
    const count = participants.length;

    if (count === 0 || num === 0) return {};

    if (splitMethod === 'equal') {
      const base = Math.floor((num * 100) / count) / 100;
      const remainder = Math.round((num - base * count) * 100) / 100;
      const shares: Record<string, number> = {};
      participants.forEach((id, i) => {
        let share = base;
        if (i < Math.round(remainder * 100)) {
          share = Math.round((share + 0.01) * 100) / 100;
        }
        shares[id] = share;
      });
      return shares;
    }
    return customShares;
  };

  const shares = getShares();
  const totalShares = Object.values(shares).reduce((sum, v) => sum + v, 0);
  const amount = parseFloat(formData.amount) || 0;
  const isValid = formData.title.trim() && amount > 0 && formData.participants.length > 0 && Math.abs(totalShares - amount) < 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    setSubmitting(true);
    try {
      await apiClient.createExpense({
        groupId: groupId!,
        title: formData.title.trim(),
        amount,
        category: formData.category,
        date: new Date(formData.date).toISOString(),
        paidBy: formData.paidBy,
        participants: formData.participants,
        splitMethod: formData.splitMethod,
        customShares: formData.splitMethod === 'custom' ? shares : undefined,
        description: formData.description.trim() || undefined,
      });
      navigate(`/member/groups/${groupId}`);
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to create expense' });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleParticipant = (memberId: string) => {
    setFormData((prev) => ({
      ...prev,
      participants: prev.participants.includes(memberId)
        ? prev.participants.filter((id) => id !== memberId)
        : [...prev.participants, memberId],
    }));
  };

  const updateCustomShare = (memberId: string, value: string) => {
    const num = parseFloat(value) || 0;
    setFormData((prev) => ({
      ...prev,
      customShares: { ...prev.customShares, [memberId]: num },
    }));
  };

  const handleSplitMethodChange = (method: SplitMethod) => {
    setFormData((prev) => ({ ...prev, splitMethod: method }));
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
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
            <span className="text-title-md font-title text-on-surface">Paid By</span>
          </CardHeader>
          <CardContent>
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
                  {formData.paidBy === member.id && (
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                  )}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Participants */}
        <Card>
          <CardHeader>
            <span className="text-title-md font-title text-on-surface">Participants</span>
          </CardHeader>
          <CardContent>
            <p className="text-body-sm text-on-surface-variant mb-gutter-md">
              Select who participated in this expense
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
                  {formData.participants.includes(member.id) && (
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">check</span>
                  )}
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
                  Total: {formatCurrency(totalShares)} / {formatCurrency(amount)}
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-gutter-md">
            <div className="flex gap-gutter-md">
              {(['equal', 'custom'] as SplitMethod[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => handleSplitMethodChange(method)}
                  aria-pressed={formData.splitMethod === method}
                  className={[
                    'min-h-11 flex-1 flex items-center justify-center gap-gutter-sm px-gutter-sm sm:px-gutter-md rounded-lg border transition-colors duration-state-change font-label',
                    formData.splitMethod === method
                      ? 'border-accent bg-accent-tint text-on-accent-tint'
                      : 'border-outline-variant text-on-surface hover:bg-surface-container-lowest',
                  ].join(' ')}
                >
                  {method === 'equal' ? (
                    <>
                      <span className="material-symbols-outlined text-[18px]">calculate</span>
                      <span>Equal Split</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[18px]">tune</span>
                      <span>Custom Amounts</span>
                    </>
                  )}
                </button>
              ))}
            </div>

            {/* Live Calculation */}
            <div className="bg-surface-container-lowest rounded-lg p-gutter-md">
              <p className="text-label-md font-label text-on-surface-variant mb-gutter-sm">
                {formData.splitMethod === 'equal' ? 'Equal split calculation:' : 'Custom amounts (adjust as needed):'}
              </p>
              <div className="space-y-gutter-xs">
                {formData.participants.map((memberId) => {
                  const member = members.find((m) => m.id === memberId);
                  const share = shares[memberId] || 0;
                  const isPayer = formData.paidBy === memberId;
                  return (
                    <div
                      key={memberId}
                      className="flex items-center justify-between p-gutter-sm rounded-md bg-surface-container-low"
                    >
                      <div className="flex items-center gap-gutter-sm">
                        <Avatar name={member?.name || 'Unknown'} size="sm" />
                        <div>
                          <p className="text-body-sm font-medium text-on-surface">{member?.name}</p>
                          <p className="text-body-xs text-on-surface-variant">
                            {isPayer ? 'Paid in full' : `Owes ${formatCurrency(share)}`}
                          </p>
                        </div>
                      </div>
                      {formData.splitMethod === 'custom' && !isPayer && member && (
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          max={amount}
                          value={share.toString()}
                          onChange={(e) => updateCustomShare(memberId, e.target.value)}
                          className="w-24 text-right"
                          style={{ padding: '0' } as React.CSSProperties}
                        />
                      )}
                      {isPayer && (
                        <span className="text-body-sm text-success font-medium">
                          {formatCurrency(share)} (paid)
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-between mt-gutter-sm pt-gutter-sm border-t border-outline-variant">
                <span className="text-label-md font-label text-on-surface">Total</span>
                <span className={`text-title-md font-title money tabular-nums ${Math.abs(totalShares - amount) < 0.01 ? 'text-on-surface' : 'text-danger'}`}>
                  {formatCurrency(totalShares)}
                </span>
              </div>
            </div>

            {Math.abs(totalShares - amount) >= 0.01 && (
              <p className="text-body-sm text-danger flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[16px]">error</span>
                Split total must equal expense amount ({formatCurrency(amount)})
              </p>
            )}
          </CardContent>
        </Card>

        {/* Submit */}
        <div className="flex gap-gutter-md pt-gutter-md">
          <Button variant="secondary" onClick={() => navigate(-1)} className="flex-1">
            Cancel
          </Button>
          <Button type="submit" loading={submitting} className="flex-1" disabled={!isValid}>
            <Save className="h-4 w-4" />
            Create Expense
          </Button>
        </div>
      </form>
    </div>
  );
};