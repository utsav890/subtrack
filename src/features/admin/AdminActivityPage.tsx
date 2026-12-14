import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiAuditCategory,
  type ApiAuditLogEntry,
  type ApiGroupMember,
} from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatRelativeTime } from '../../utils/format';
import {
  formatActionLabel,
  formatActorLabel,
  formatSafeMetadataSummary,
  formatTargetLabel,
} from '../../utils/activityLabels';

const CATEGORIES: Array<{ value: '' | ApiAuditCategory; label: string }> = [
  { value: '', label: 'All categories' },
  { value: 'auth', label: 'Authentication' },
  { value: 'group', label: 'Group & Roles' },
  { value: 'invitation', label: 'Invitations' },
  { value: 'subscription', label: 'Subscriptions' },
  { value: 'billing', label: 'Billing' },
  { value: 'payment', label: 'Payments' },
  { value: 'reminder', label: 'Reminders' },
  { value: 'export', label: 'Exports' },
];

const TARGET_TYPES = [
  { value: '', label: 'All targets' },
  { value: 'group', label: 'Group' },
  { value: 'invitation', label: 'Invitation' },
  { value: 'subscription', label: 'Subscription' },
  { value: 'billing_obligation', label: 'Billing obligation' },
  { value: 'billing_cycle', label: 'Billing cycle' },
  { value: 'payment_submission', label: 'Payment submission' },
  { value: 'reminder', label: 'Reminder' },
  { value: 'report', label: 'Report' },
];

export const AdminActivityPage: React.FC = () => {
  const { selectedGroup } = useAuth();
  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const [logs, setLogs] = useState<ApiAuditLogEntry[]>([]);
  const [members, setMembers] = useState<ApiGroupMember[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [actorId, setActorId] = useState('');
  const [category, setCategory] = useState<'' | ApiAuditCategory>('');
  const [targetType, setTargetType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const loadMembers = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setMembers([]);
      return;
    }
    try {
      const list = await apiClient.listGroupMembers(selectedGroup.id);
      setMembers(list);
    } catch {
      // non-fatal for filter dropdown
    }
  }, [selectedGroup, canManage]);

  const loadLogs = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setLogs([]);
      setTotal(0);
      setTotalPages(1);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listAuditLogs(selectedGroup.id, {
        actor_id: actorId || undefined,
        category: category || undefined,
        target_type: targetType || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        page,
        page_size: 20,
      });
      setLogs(res.items);
      setTotal(res.total);
      setTotalPages(Math.max(1, res.total_pages));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, canManage, actorId, category, targetType, dateFrom, dateTo, page]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const resetFilters = () => {
    setActorId('');
    setCategory('');
    setTargetType('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeading
        title="Activity & Audit Log"
        description="Paginated, redacted audit trail for subscriptions, billing, manual-UPI reviews, reminders, and exports."
      />

      {!selectedGroup && (
        <EmptyState
          title="No group selected"
          description="Select a group to inspect its audit history."
        />
      )}

      {selectedGroup && !canManage && (
        <StateBanner
          variant="warning"
          title="Administrator access required"
          description={`Your role in ${selectedGroup.name} is "${selectedGroup.my_role}". Only group admins and super admins can view the audit log.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Failed to load audit log"
          description={error}
          actionLabel="Retry"
          onAction={() => void loadLogs()}
        />
      )}

      {selectedGroup && canManage && (
        <ContentSection
          title="Filter audit events"
          description={`${total} matching ${total === 1 ? 'entry' : 'entries'} in ${selectedGroup.name}.`}
          actions={
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#59615B]">Actor</label>
              <select
                aria-label="Filter by actor"
                value={actorId}
                onChange={(e) => {
                  setActorId(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-[#E8EBE7] bg-white px-2.5 py-1.5 text-sm text-[#202522] focus:border-[#253D32] focus:outline-none"
              >
                <option value="">All actors</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59615B]">Category</label>
              <select
                aria-label="Filter by category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value as '' | ApiAuditCategory);
                  setPage(1);
                }}
                className="w-full rounded-md border border-[#E8EBE7] bg-white px-2.5 py-1.5 text-sm text-[#202522] focus:border-[#253D32] focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59615B]">Target</label>
              <select
                aria-label="Filter by target type"
                value={targetType}
                onChange={(e) => {
                  setTargetType(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-[#E8EBE7] bg-white px-2.5 py-1.5 text-sm text-[#202522] focus:border-[#253D32] focus:outline-none"
              >
                {TARGET_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59615B]">From date</label>
              <input
                type="date"
                aria-label="Filter from date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-[#E8EBE7] bg-white px-2.5 py-1.5 text-sm text-[#202522] focus:border-[#253D32] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#59615B]">To date</label>
              <input
                type="date"
                aria-label="Filter to date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-[#E8EBE7] bg-white px-2.5 py-1.5 text-sm text-[#202522] focus:border-[#253D32] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-4">
            {loading ? (
              <LoadingSkeleton variant="table" rows={5} />
            ) : logs.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-5 w-5" />}
                title="No matching audit events"
                description="Try clearing or adjusting your filters."
              />
            ) : (
              <>
                <div className="overflow-x-auto" tabIndex={0}>
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E8EBE7] text-xs font-medium text-[#59615B]">
                        <th className="py-2 pr-4">When</th>
                        <th className="py-2 pr-4">Actor</th>
                        <th className="py-2 pr-4">Action</th>
                        <th className="py-2 pr-4">Target</th>
                        <th className="py-2">Safe Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EBE7]">
                      {logs.map((entry) => (
                        <tr key={entry.id}>
                          <td className="whitespace-nowrap py-2.5 pr-4 text-xs text-[#59615B]">
                            {formatRelativeTime(entry.created_at)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-[#202522]">
                            {formatActorLabel(entry.action, entry.actor_name)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-4 text-xs font-medium text-[#253D32]">
                            {formatActionLabel(entry.action)}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-4 text-xs text-[#59615B]">
                            {formatTargetLabel(entry.target_type)}
                          </td>
                          <td className="py-2.5 text-xs text-[#59615B]">
                            {formatSafeMetadataSummary(entry.safe_metadata)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#E8EBE7] pt-3">
                  <p className="text-xs text-[#59615B]">
                    Page {page} of {totalPages}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </ContentSection>
      )}
    </div>
  );
};
