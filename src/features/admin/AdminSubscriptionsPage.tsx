import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Pencil, PlusCircle, ReceiptText, Search, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiGroupMember,
  type ApiSubscription,
  type BackendExpenseCategory,
  type BackendExpenseType,
} from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/FormControls';
import { SubscriptionIdentity } from '../../components/ui/SubscriptionIdentity';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { formatINR, formatShortDate } from '../../utils/format';
import { SubscriptionFormModal } from './modals/SubscriptionFormModal';
import { ManageAssignmentsModal } from './modals/ManageAssignmentsModal';

export const AdminSubscriptionsPage: React.FC = () => {
  const { selectedGroup, groups } = useAuth();
  const { showToast } = useToast();

  const [subs, setSubs] = useState<ApiSubscription[]>([]);
  const [members, setMembers] = useState<ApiGroupMember[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [defaultExpenseType, setDefaultExpenseType] = useState<BackendExpenseType>('recurring');
  const [editingSub, setEditingSub] = useState<ApiSubscription | null>(null);
  const [assignSubId, setAssignSubId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<ApiSubscription | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiSubscription | null>(null);
  const [mutating, setMutating] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | BackendExpenseCategory>('all');
  const [typeStatusFilter, setTypeStatusFilter] = useState<
    'all' | 'recurring' | 'one_time' | 'active' | 'paused' | 'archived'
  >('all');

  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const loadData = useCallback(async () => {
    if (!selectedGroup) {
      setSubs([]);
      setMembers([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [subList, memberList] = await Promise.all([
        apiClient.listSubscriptions(selectedGroup.id, includeArchived),
        apiClient.listGroupMembers(selectedGroup.id),
      ]);
      setSubs(subList);
      setMembers(memberList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load subscriptions.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, includeArchived]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleArchiveConfirm = async () => {
    if (!selectedGroup || !archiveTarget) return;
    setMutating(true);
    try {
      await apiClient.archiveSubscription(selectedGroup.id, archiveTarget.id);
      showToast({
        variant: 'info',
        title: `${archiveTarget.name} archived`,
      });
      setArchiveTarget(null);
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Archive failed',
        description: err instanceof ApiError ? err.message : 'Could not archive subscription.',
      });
    } finally {
      setMutating(false);
    }
  };

  const handleRestore = async (sub: ApiSubscription) => {
    if (!selectedGroup) return;
    try {
      await apiClient.restoreSubscription(selectedGroup.id, sub.id);
      showToast({
        variant: 'success',
        title: `${sub.name} restored`,
      });
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Restore failed',
        description: err instanceof ApiError ? err.message : 'Could not restore subscription.',
      });
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedGroup || !deleteTarget) return;
    setMutating(true);
    try {
      await apiClient.deleteSubscription(selectedGroup.id, deleteTarget.id);
      showToast({
        variant: 'success',
        title: `${deleteTarget.name} deleted`,
      });
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Cannot delete subscription',
        description:
          err instanceof ApiError ? err.message : 'Could not delete subscription.',
      });
    } finally {
      setMutating(false);
    }
  };

  const assignSub = subs.find((s) => s.id === assignSubId) || null;

  const filteredSubs = useMemo(() => {
    return subs.filter((s) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !s.name.toLowerCase().includes(q) &&
          !s.provider.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (categoryFilter !== 'all' && s.category !== categoryFilter) {
        return false;
      }
      if (typeStatusFilter === 'recurring' && s.expense_type !== 'recurring') return false;
      if (typeStatusFilter === 'one_time' && s.expense_type !== 'one_time') return false;
      if (
        (typeStatusFilter === 'active' ||
          typeStatusFilter === 'paused' ||
          typeStatusFilter === 'archived') &&
        s.status !== typeStatusFilter
      ) {
        return false;
      }
      return true;
    });
  }, [subs, searchQuery, categoryFilter, typeStatusFilter]);

  if (loading && subs.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeading title="Subscriptions" />
        <LoadingSkeleton variant="list" rows={3} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Subscriptions & Expenses"
        description={
          selectedGroup
            ? `Recurring plans and one-time shared expenses for ${selectedGroup.name}.`
            : 'Select a group to view plans and expenses.'
        }
        actions={
          canManage &&
          selectedGroup && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                leftIcon={<ReceiptText className="h-4 w-4" />}
                onClick={() => {
                  setEditingSub(null);
                  setDefaultExpenseType('one_time');
                  setFormOpen(true);
                }}
              >
                + Add Expense
              </Button>
              <Button
                leftIcon={<PlusCircle className="h-4 w-4" />}
                onClick={() => {
                  setEditingSub(null);
                  setDefaultExpenseType('recurring');
                  setFormOpen(true);
                }}
              >
                Create subscription
              </Button>
            </div>
          )
        }
      />

      {!canManage && selectedGroup && (
        <StateBanner
          variant="info"
          title="Read-only access"
          description={`Your role (${selectedGroup.my_role}) can view subscriptions but cannot create or edit them.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load subscriptions"
          description={error}
          actionLabel="Retry"
          onAction={loadData}
        />
      )}

      {selectedGroup && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative w-full sm:w-56">
              <Search className="h-4 w-4 text-[#59615B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search plans and expenses"
                placeholder="Search title or provider..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 rounded-lg border border-[#E8EBE7] bg-white pl-9 pr-3 text-sm text-[#202522] outline-none focus:border-[#253D32]"
              />
            </div>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | BackendExpenseCategory)
              }
              className="h-9 rounded-lg border border-[#E8EBE7] bg-white px-2.5 text-sm text-[#202522] outline-none focus:border-[#253D32]"
            >
              <option value="all">All categories</option>
              <option value="streaming">Streaming</option>
              <option value="utilities">Utilities</option>
              <option value="rent">Rent</option>
              <option value="food_groceries">Food & Groceries</option>
              <option value="travel">Travel</option>
              <option value="other">Other</option>
            </select>
            <select
              aria-label="Filter by type or status"
              value={typeStatusFilter}
              onChange={(e) => {
                const val = e.target.value as typeof typeStatusFilter;
                setTypeStatusFilter(val);
                if (val === 'archived' && !includeArchived) {
                  setIncludeArchived(true);
                }
              }}
              className="h-9 rounded-lg border border-[#E8EBE7] bg-white px-2.5 text-sm text-[#202522] outline-none focus:border-[#253D32]"
            >
              <option value="all">All types & statuses</option>
              <option value="recurring">Recurring</option>
              <option value="one_time">One-time</option>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <Checkbox
            checked={includeArchived}
            onChange={setIncludeArchived}
            label="Show archived subscriptions"
          />
        </div>
      )}

      {groups.length === 0 ? (
        <EmptyState
          title="No groups yet"
          description="Join or create a group to manage shared subscriptions."
        />
      ) : filteredSubs.length === 0 ? (
        <EmptyState
          title={subs.length === 0 ? 'No plans or expenses yet' : 'No matching plans or expenses'}
          description={
            subs.length === 0
              ? 'Add a recurring plan like YouTube Premium Family or log a one-time shared expense.'
              : 'Try adjusting your search or filter criteria.'
          }
          action={
            subs.length === 0 && canManage ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingSub(null);
                  setDefaultExpenseType('recurring');
                  setFormOpen(true);
                }}
              >
                Create subscription
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredSubs.map((sub) => {
            const frequencyLabel =
              sub.expense_type === 'one_time' || sub.billing_frequency === 'one_time'
                ? 'One-time'
                : sub.billing_frequency === 'custom'
                ? `Every ${sub.custom_interval_days} days`
                : sub.billing_frequency === 'annual'
                ? 'Annual'
                : 'Monthly';

            return (
              <ContentSection
                key={sub.id}
                title={sub.name}
                description={`${frequencyLabel} · Next renewal ${formatShortDate(
                  sub.next_renewal_date
                )}`}
                actions={
                  <div className="flex items-center gap-2 sm:gap-3 flex-wrap justify-end">
                    <StatusBadge status={sub.status} />
                    <span className="text-base font-semibold text-[#202522] money font-display">
                      {formatINR(Number(sub.price_amount))}
                    </span>
                  </div>
                }
                noPadding
              >
                <div className="p-4 border-b border-[#E8EBE7] bg-[#F6F7F5]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex-1" title={sub.description || undefined}>
                    <SubscriptionIdentity
                      name={sub.provider}
                      provider={sub.provider}
                      subtitle={sub.description || `${sub.currency} shared plan`}
                      size="sm"
                    />
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">
                      {sub.status !== 'archived' ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<Pencil className="h-3.5 w-3.5" />}
                            onClick={() => {
                              setEditingSub(sub);
                              setFormOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<Users className="h-3.5 w-3.5" />}
                            onClick={() => setAssignSubId(sub.id)}
                          >
                            Assignments
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<Archive className="h-3.5 w-3.5 text-[#59615B]" />}
                            onClick={() => setArchiveTarget(sub)}
                          >
                            Archive
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete ${sub.name}`}
                            title="Delete subscription"
                            onClick={() => setDeleteTarget(sub)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#D75C54]" />
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            leftIcon={<ArchiveRestore className="h-3.5 w-3.5" />}
                            onClick={() => handleRestore(sub)}
                          >
                            Restore
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete ${sub.name}`}
                            title="Delete subscription"
                            onClick={() => setDeleteTarget(sub)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#D75C54]" />
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="divide-y divide-[#E8EBE7]">
                  {sub.assignments.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-[#59615B]">
                      No members assigned to this subscription.
                    </p>
                  ) : (
                    sub.assignments.map((a) => (
                      <div
                        key={a.id}
                        className="px-4 py-2.5 flex items-center justify-between text-sm"
                      >
                        <div className="flex items-center gap-2.5">
                          <Avatar name={a.member_display_name || a.member_email} size="sm" />
                          <span className="font-medium text-[#202522]">
                            {a.member_display_name}
                          </span>
                        </div>
                        <span className="font-semibold text-[#202522] money">
                          {formatINR(Number(a.contribution_amount))}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </ContentSection>
            );
          })}
        </div>
      )}

      {selectedGroup && (
        <>
          <SubscriptionFormModal
            open={formOpen}
            onClose={() => setFormOpen(false)}
            groupId={selectedGroup.id}
            members={members}
            editing={editingSub}
            defaultExpenseType={defaultExpenseType}
            onSaved={loadData}
          />
          <ManageAssignmentsModal
            open={Boolean(assignSub)}
            onClose={() => setAssignSubId(null)}
            groupId={selectedGroup.id}
            subscription={assignSub}
            members={members}
            onUpdated={loadData}
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title={`Archive ${archiveTarget?.name}?`}
        description="Archiving hides this subscription from active lists while preserving its history. You can restore it anytime."
        confirmLabel="Archive subscription"
        destructive
        loading={mutating}
        onConfirm={handleArchiveConfirm}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete ${deleteTarget?.name}?`}
        description={`This permanently removes ${deleteTarget?.name || 'this subscription'} and its member splits and cannot be undone. If you only want to pause future billing while keeping history, archive it instead.`}
        confirmLabel="Delete subscription"
        destructive
        loading={mutating}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};
