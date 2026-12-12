import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input, Select } from '../../../components/ui/FormControls';
import { StateBanner } from '../../../components/ui/StateBanner';
import {
  apiClient,
  ApiError,
  type ApiGroupMember,
  type ApiSubscription,
} from '../../../services/apiClient';
import { useToast } from '../../../context/ToastContext';
import { formatINR } from '../../../utils/format';

interface ManageAssignmentsModalProps {
  open: boolean;
  onClose: () => void;
  groupId: string;
  subscription: ApiSubscription | null;
  members: ApiGroupMember[];
  onUpdated: () => void;
}

export const ManageAssignmentsModal: React.FC<ManageAssignmentsModalProps> = ({
  open,
  onClose,
  groupId,
  subscription,
  members,
  onUpdated,
}) => {
  const { showToast } = useToast();
  const [editAmounts, setEditAmounts] = useState<Record<string, string>>({});
  const [newMemberId, setNewMemberId] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!subscription) return null;

  const assignedIds = new Set(subscription.assignments.map((a) => a.member_user_id));
  const unassignedMembers = members.filter(
    (m) => m.status === 'active' && !assignedIds.has(m.user_id)
  );
  const selectedNewId = newMemberId || unassignedMembers[0]?.user_id || '';

  const planTotal = Number(subscription.price_amount) || 0;
  const assignedTotal = subscription.assignments.reduce((sum, a) => {
    const val = editAmounts[a.id] ?? String(Number(a.contribution_amount));
    return sum + (Number(val) || 0);
  }, 0);
  const hasMismatch = Math.abs(assignedTotal - planTotal) > 0.01;

  const handleSplitEqually = async () => {
    const count = subscription.assignments.length;
    if (count === 0 || planTotal <= 0) return;

    const totalPaise = Math.round(planTotal * 100);
    const base = Math.floor(totalPaise / count);
    const remainder = totalPaise - base * count;

    setError(null);
    setBusyId('split');
    try {
      const nextAmounts: Record<string, string> = {};
      await Promise.all(
        subscription.assignments.map((a, idx) => {
          const paise = base + (idx < remainder ? 1 : 0);
          const amtStr = (paise / 100).toFixed(2);
          nextAmounts[a.id] = amtStr.replace(/\.00$/, '');
          return apiClient.updateAssignment(groupId, subscription.id, a.id, {
            contribution_amount: amtStr,
          });
        })
      );
      setEditAmounts(nextAmounts);
      showToast({
        variant: 'success',
        title: `Split ${formatINR(planTotal)} equally across ${count} members`,
      });
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to split shares equally.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateAmount = async (assignmentId: string, defaultAmt: string) => {
    const val = editAmounts[assignmentId] ?? defaultAmt;
    const num = Number(val);
    if (Number.isNaN(num) || num < 0) {
      setError('Contribution amount must be 0 or greater.');
      return;
    }
    setError(null);
    setBusyId(assignmentId);
    try {
      await apiClient.updateAssignment(groupId, subscription.id, assignmentId, {
        contribution_amount: num.toFixed(2),
      });
      showToast({ variant: 'success', title: 'Contribution updated' });
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update contribution.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (assignmentId: string, name: string) => {
    setError(null);
    setBusyId(assignmentId);
    try {
      await apiClient.deleteAssignment(groupId, subscription.id, assignmentId);
      setConfirmRemoveId(null);
      showToast({ variant: 'info', title: `Removed ${name} from ${subscription.name}` });
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to remove member.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNewId) return;
    const num = Number(newAmount);
    if (Number.isNaN(num) || num < 0) {
      setError('Contribution amount must be 0 or greater.');
      return;
    }
    setError(null);
    setBusyId('add');
    try {
      await apiClient.addAssignment(groupId, subscription.id, {
        member_user_id: selectedNewId,
        contribution_amount: num.toFixed(2),
      });
      showToast({ variant: 'success', title: 'Member assigned' });
      setNewAmount('');
      setNewMemberId('');
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to assign member.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        setConfirmRemoveId(null);
        onClose();
      }}
      title={`Assignments · ${subscription.name}`}
      description="Add or remove active group members and set custom contribution amounts."
      size="md"
      footer={
        <Button
          variant="secondary"
          onClick={() => {
            setConfirmRemoveId(null);
            onClose();
          }}
        >
          Done
        </Button>
      }
    >
      <div className="space-y-4">
        {error && <StateBanner variant="error" title="Assignment error" description={error} />}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E8EBE7] bg-[#F6F7F5] px-3 py-2">
          <div className="text-xs">
            <span className="font-semibold tabular-nums text-[#202522]">
              {formatINR(assignedTotal)} / {formatINR(planTotal)} assigned
            </span>
            {hasMismatch && (
              <p className="mt-0.5 font-medium text-[#9A6700]">
                Assigned shares do not match total plan cost
              </p>
            )}
          </div>
          {subscription.assignments.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={busyId === 'split'}
              onClick={() => void handleSplitEqually()}
            >
              Split equally
            </Button>
          )}
        </div>

        <div className="rounded-lg border border-[#E8EBE7] divide-y divide-[#E8EBE7]">
          {subscription.assignments.length === 0 ? (
            <p className="p-4 text-xs text-[#59615B]">No members assigned yet.</p>
          ) : (
            subscription.assignments.map((a) => (
              <div key={a.id} className="px-3 py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#202522] truncate">
                      {a.member_display_name}
                    </p>
                    <p className="text-xs text-[#59615B] truncate">{a.member_email}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      aria-label={`Contribution for ${a.member_display_name}`}
                      value={editAmounts[a.id] ?? String(Number(a.contribution_amount))}
                      onChange={(e) =>
                        setEditAmounts((prev) => ({ ...prev, [a.id]: e.target.value }))
                      }
                      className="w-24 h-8 rounded border border-[#E8EBE7] px-2 text-right text-sm money outline-none focus:border-[#253D32]"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === a.id}
                      onClick={() => handleUpdateAmount(a.id, String(Number(a.contribution_amount)))}
                    >
                      Save
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove ${a.member_display_name}`}
                      disabled={busyId === a.id}
                      onClick={() => setConfirmRemoveId(a.id)}
                    >
                      <Trash2 className="h-4 w-4 text-[#D75C54]" />
                    </Button>
                  </div>
                </div>

                {confirmRemoveId === a.id && (
                  <div className="flex items-center justify-between gap-2 rounded-md bg-[#FDF2F2] border border-[#F5D0CD] px-2.5 py-1.5 text-xs">
                    <span className="text-[#202522]">
                      Remove <span className="font-medium">{a.member_display_name}</span> from this
                      subscription?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmRemoveId(null)}
                        disabled={busyId === a.id}
                      >
                        Cancel
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        loading={busyId === a.id}
                        onClick={() => void handleRemove(a.id, a.member_display_name)}
                      >
                        Confirm
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="pt-2 border-t border-[#E8EBE7] space-y-3">
          <p className="text-xs font-medium text-[#202522]">Assign another active member</p>
          {unassignedMembers.length === 0 ? (
            <p className="text-xs text-[#59615B]">
              All active group members are already assigned to this subscription.
            </p>
          ) : (
            <form onSubmit={handleAdd} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <div className="sm:col-span-2">
                  <Select
                    label="Member"
                    value={selectedNewId}
                    onChange={(e) => setNewMemberId(e.target.value)}
                    options={unassignedMembers.map((m) => ({
                      value: m.user_id,
                      label: `${m.display_name} (${m.email})`,
                    }))}
                  />
                </div>
                <Input
                  label="Share (₹)"
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  placeholder="250"
                  value={newAmount}
                  onChange={(e) => setNewAmount(e.target.value)}
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" loading={busyId === 'add'}>
                  Assign member
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Modal>
  );
};
