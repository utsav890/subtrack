import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PlusCircle, ReceiptText } from 'lucide-react';
import { Link } from 'react-router-dom';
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
import { StatusBadge } from '../../components/ui/StatusBadge';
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
    <div className="space-y-section">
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
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <Button
                variant="secondary"
                leftIcon={<ReceiptText className="h-4 w-4" />}
                onClick={() => {
                  setEditingSub(null);
                  setDefaultExpenseType('one_time');
                  setFormOpen(true);
                }}
              >
                <span className="text-label-lg font-label">+ Add Expense</span>
              </Button>
              <Button
                leftIcon={<PlusCircle className="h-4 w-4" />}
                onClick={() => {
                  setEditingSub(null);
                  setDefaultExpenseType('recurring');
                  setFormOpen(true);
                }}
              >
                <span className="text-label-lg font-label">Create subscription</span>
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm flex-1">
            <div className="relative w-full sm:w-56">
              <span
                className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="text"
                aria-label="Search plans and expenses"
                placeholder="Search title or provider..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 rounded-md border border-outline-variant bg-surface-container-lowest pl-9 pr-gutter-md text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | BackendExpenseCategory)
              }
              className="h-9 rounded-md border border-outline-variant bg-surface-container-lowest px-gutter-sm text-body-sm text-on-surface outline-none focus:border-primary"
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
              className="h-9 rounded-md border border-outline-variant bg-surface-container-lowest px-gutter-sm text-body-sm text-on-surface outline-none focus:border-primary"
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
            label="Show archived"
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
                <span className="text-label-lg font-label">Create subscription</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ContentSection noPadding>
          <div className="divide-y divide-outline-variant">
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
                <Link
                  key={sub.id}
                  to="/admin/subscriptions"
                  className="grid grid-cols-12 gap-gutter-md items-center px-gutter-lg py-gutter-md hover:bg-surface-container-low transition-colors duration-state-change"
                >
                  <div className="col-span-4 flex items-center gap-gutter-md min-w-0">
                    <div className="w-10 h-10 rounded bg-surface-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[20px] text-on-surface" aria-hidden="true">
                        {sub.category === 'streaming' ? 'play_circle' :
                         sub.category === 'utilities' ? 'bolt' :
                         sub.category === 'rent' ? 'home' :
                         sub.category === 'food_groceries' ? 'restaurant' :
                         sub.category === 'travel' ? 'flight' : 'design_services'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-title-md font-title text-on-surface">{sub.name}</p>
                      <p className="text-body-sm font-body text-on-surface-variant">
                        {sub.provider} · {frequencyLabel}
                      </p>
                    </div>
                  </div>
                  <div className="col-span-2">
                    <p className="text-body-md font-body text-on-surface tabular-nums money">
                      {formatINR(Number(sub.price_amount))}
                    </p>
                    <p className="text-body-sm font-body text-on-surface-variant">{frequencyLabel}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-body-md font-body text-on-surface tabular-nums">
                      {formatShortDate(sub.next_renewal_date)}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-title-md font-title text-on-surface tabular-nums money">
                      {formatINR(Number(sub.assignments.reduce((sum, a) => sum + Number(a.contribution_amount), 0)))}
                    </p>
                  </div>
                  <div className="col-span-2 text-right">
                    <StatusBadge status={sub.status} />
                  </div>
                </Link>
              );
            })}
          </div>
        </ContentSection>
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