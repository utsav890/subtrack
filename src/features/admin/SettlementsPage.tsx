import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { PageWrap, StaggerGroup, listItemVariants } from '../../components/ui/Motion';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { NettedBreakdown } from '../../components/ui/NettedBreakdown';
import { Input, Select } from '../../components/ui/FormControls';
import { formatCurrency, formatRelativeDate } from '../../utils/format';
import {
  Users,
  Wallet,
  Search,
  RefreshCw as Refresh,
  ArrowRight,
  Trash2,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';

type SettlementStatus = 'pending' | 'partial' | 'completed';

interface AdminSettlement {
  id: string;
  groupId: string;
  group: { id: string; name: string };
  expense?: { id: string; title: string } | null;
  fromMember: { id: string; name: string; email: string; upiHandle?: string | null };
  toMember: { id: string; name: string; email: string; upiHandle?: string | null };
  amount: number;
  status: SettlementStatus;
  notes?: string | null;
  createdAt: string;
  payments: Array<{
    id: string;
    amount: number | string;
    method: string | null;
    reference: string | null;
    status: string;
    member: { id: string; name: string };
  }>;
  canDelete: boolean;
}

const statusConfig: Record<SettlementStatus, { label: string; color: string; bg: string }> = {
  pending: { label: 'Pending', color: 'text-on-warning-container', bg: 'bg-warning-container' },
  partial: { label: 'Partially Paid', color: 'text-on-warning-container', bg: 'bg-warning-container' },
  completed: { label: 'Completed', color: 'text-on-success-container', bg: 'bg-success-container' },
};

export const AdminSettlementsPage: React.FC = () => {
  const navigate = useNavigate();
  const [settlements, setSettlements] = useState<AdminSettlement[]>([]);
  const [nettedSettlements, setNettedSettlements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SettlementStatus | 'all'>('all');
  const [groupFilter, setGroupFilter] = useState<string | 'all'>('all');
  const [groups, setGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingSettlementId, setDeletingSettlementId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [settlementToDelete, setSettlementToDelete] = useState<AdminSettlement | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [settlementData, groupResp] = await Promise.all([
        apiClient.adminListAllSettlementsWithNetted().catch(() => ({ settlements: [], nettedSettlements: [] })),
        apiClient.listGroups().catch(() => [] as any[]),
      ]);
      const settlementsArray = Array.isArray(settlementData.settlements) ? settlementData.settlements : [];
      setNettedSettlements(Array.isArray(settlementData.nettedSettlements) ? settlementData.nettedSettlements : []);
      const mapped: AdminSettlement[] = settlementsArray.map((s) => {
        try {
          const settlement = s || {};
          const from = settlement?.fromMember || { id: '', name: 'Unknown', email: '', upiHandle: null };
          const to = settlement?.toMember || { id: '', name: 'Unknown', email: '', upiHandle: null };
          const group = settlement?.group || { id: settlement?.groupId || '', name: 'Unknown Group' };
          return {
            id: settlement?.id || '',
            groupId: settlement?.groupId || '',
            group: { id: group?.id || settlement?.groupId || '', name: group?.name || 'Unknown Group' },
            expense: settlement?.expense ? { id: settlement.expense.id, title: settlement.expense.title } : null,
            fromMember: {
              id: from.id,
              name: from.name || 'Unknown',
              email: from.email ?? '',
              upiHandle: from.upiHandle ?? null,
            },
            toMember: {
              id: to.id,
              name: to.name || 'Unknown',
              email: to.email ?? '',
              upiHandle: to.upiHandle ?? null,
            },
            amount: Number(settlement?.amount) || 0,
            status: ((settlement?.status as string)?.toLowerCase() as SettlementStatus) || 'pending',
            notes: settlement?.notes ?? null,
            createdAt: settlement?.createdAt || '',
            canDelete: Boolean(settlement?.canDelete),
            payments: Array.isArray(settlement?.payments) ? settlement.payments.map((p: any) => {
              const payment = p || {};
              const member = payment?.member || { id: '', name: 'Unknown' };
              return {
                id: payment?.id || '',
                amount: Number(payment?.amount) || 0,
                method: payment?.method || '',
                reference: payment?.reference ?? null,
                status: (payment?.status as string)?.toLowerCase() || 'pending',
                member: { id: member.id, name: member.name || 'Unknown' },
              };
            }) : [],
          };
        } catch {
          return null;
        }
      }).filter(Boolean) as AdminSettlement[];
      setSettlements(mapped);
      setGroups(Array.isArray(groupResp) ? groupResp : []);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load settlements.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredSettlements = useMemo(() => {
    return settlements.filter((s) => {
      const matchesSearch =
        s.fromMember.name.toLowerCase().includes(search.toLowerCase()) ||
        s.toMember.name.toLowerCase().includes(search.toLowerCase()) ||
        s.expense?.title.toLowerCase().includes(search.toLowerCase()) ||
        (s.payments.some((p) => p.reference && p.reference.toLowerCase().includes(search.toLowerCase())));
      const matchesStatus = statusFilter === 'all' || s.status === statusFilter;
      const matchesGroup = groupFilter === 'all' || s.groupId === groupFilter;
      return matchesSearch && matchesStatus && matchesGroup;
    });
  }, [settlements, search, statusFilter, groupFilter]);

  const totalAmount = filteredSettlements.reduce((sum, s) => sum + Number(s.amount), 0);
  const pendingCount = filteredSettlements.filter((s) => s.status === 'pending').length;
  const partialCount = filteredSettlements.filter((s) => s.status === 'partial').length;
  const completedCount = filteredSettlements.filter((s) => s.status === 'completed').length;

  const refreshData = async () => {
    try {
      await loadData();
      setLoadError(null);
      setDeleteError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to refresh.');
    }
  };

  const handleDeleteSettlement = async (settlement: AdminSettlement) => {
    setSettlementToDelete(settlement);
    setDeleteModalOpen(true);
    setDeleteError(null);
  };

  const confirmDeleteSettlement = async () => {
    if (!settlementToDelete) return;
    setDeletingSettlementId(settlementToDelete.id);
    setDeleteError(null);
    try {
      await apiClient.adminDeleteSettlement(settlementToDelete.id);
      setDeleteModalOpen(false);
      setSettlementToDelete(null);
      await refreshData();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Failed to delete settlement.'
      );
      setDeletingSettlementId(null);
    }
  };

  if (loading) {
    return (
      <PageWrap className="max-w-6xl mx-auto space-y-gutter-lg" aria-busy="true">
        <div className="h-8 w-64 rounded-lg bg-surface-container-high shimmer" aria-hidden="true" />
        <LoadingSkeleton variant="overview" />
      </PageWrap>
    );
  }

  return (
    <PageWrap className="max-w-6xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Settlement Management"
        subtitle="View and manage all group settlements"
        actions={
          <div className="flex items-center gap-gutter-sm">
            <span className="text-body-sm text-on-surface-variant">
              {pendingCount} pending • {partialCount} partial • {completedCount} completed
            </span>
          </div>
        }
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

      {/* Filters */}
      <Card>
        <CardContent className="p-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-md">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
              <Input
                placeholder="Search members, expense, reference"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select
              label="Status"
              options={[
                { value: 'all', label: 'All Status' },
                { value: 'pending', label: 'Pending' },
                { value: 'partial', label: 'Partially Paid' },
                { value: 'completed', label: 'Completed' },
              ]}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as SettlementStatus | 'all')}
            />
            <Select
              label="Group"
              options={[
                { value: 'all', label: 'All Groups' },
                ...groups.map((g) => ({ value: g.id, label: g.name })),
              ]}
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value as string | 'all')}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={refreshData}
              leftIcon={<Refresh className="h-4 w-4" />}
            >
              Refresh
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Stats summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-gutter-md">
        <PastelPanel tone="mint" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg text-center">
          <PastelDecoration tone="mint" />
          <p className="relative text-label-sm font-label text-on-mint/75">Settlement Volume</p>
          <p className="relative text-2xl font-display text-on-mint money tabular-nums mt-1">
            {formatCurrency(totalAmount)}
          </p>
        </PastelPanel>
        <PastelPanel tone="sky" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg text-center">
          <PastelDecoration tone="sky" />
          <p className="relative text-label-sm font-label text-on-sky/75">Total Settlements</p>
          <p className="relative text-2xl font-display text-on-sky money tabular-nums mt-1">
            {filteredSettlements.length}
          </p>
        </PastelPanel>
        <PastelPanel tone="peach" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg text-center">
          <PastelDecoration tone="peach" />
          <p className="relative text-label-sm font-label text-on-peach/75">Pending</p>
          <p className="relative text-2xl font-display text-on-peach money tabular-nums mt-1">
            {pendingCount}
          </p>
        </PastelPanel>
        <PastelPanel tone="lavender" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg text-center">
          <PastelDecoration tone="lavender" />
          <p className="relative text-label-sm font-label text-on-lavender/75">Completed</p>
          <p className="relative text-2xl font-display text-on-lavender money tabular-nums mt-1">
            {completedCount}
          </p>
        </PastelPanel>
      </div>
      <p className="text-body-sm text-on-surface-variant">
        These amounts and status counts reflect individual settlement records. The dashboard shows net open balances per member pair and group, where opposing obligations may offset.
      </p>

      {/* Netted Open Balances */}
      {nettedSettlements.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-baseline justify-between gap-x-gutter-md gap-y-1">
              <span className="text-title-md font-title text-on-surface">
                Netted Open Balances ({nettedSettlements.filter((n) => groupFilter === 'all' || n.groupId === groupFilter).length})
              </span>
              <span className="text-body-sm text-on-surface-variant">
                One net obligation per member pair per group
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <StaggerGroup respectReducedMotion className="space-y-gutter-sm">
              {nettedSettlements
                .filter((n) => {
                  if (groupFilter !== 'all' && n.groupId !== groupFilter) return false;
                  if (!search.trim()) return true;
                  const q = search.toLowerCase();
                  return (
                    (n.fromMemberName || '').toLowerCase().includes(q) ||
                    (n.toMemberName || '').toLowerCase().includes(q) ||
                    (n.groupName || '').toLowerCase().includes(q)
                  );
                })
                .map((n) => (
                  <motion.div
                    key={n.id}
                    variants={listItemVariants}
                    className="p-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest"
                  >
                    <div className="flex items-center justify-between gap-gutter-md">
                      <div className="min-w-0">
                        <p className="text-body-md font-medium text-on-surface">
                          {n.fromMemberName} owes {n.toMemberName}
                        </p>
                        <p className="text-body-sm text-on-surface-variant">
                          {n.groupName} · {n.expenseTitle}
                        </p>
                      </div>
                      <p className="text-body-lg font-title text-warning money tabular-nums shrink-0">
                        {formatCurrency(n.amount)}
                      </p>
                    </div>
                    <NettedBreakdown
                      breakdown={n.breakdown}
                      grossForwardAmount={n.grossForwardAmount}
                      grossOffsetAmount={n.grossOffsetAmount}
                      fromMemberName={n.fromMemberName}
                      toMemberName={n.toMemberName}
                    />
                  </motion.div>
                ))}
            </StaggerGroup>
          </CardContent>
        </Card>
      )}

      {/* Settlements table */}
      <Card>
        <CardHeader>
          <span className="text-title-md font-title text-on-surface">All Settlements</span>
        </CardHeader>
        <CardContent>
          {filteredSettlements.length === 0 ? (
            !loadError && (
              <EmptyState
                icon={<Wallet className="h-5 w-5 text-on-surface-variant" />}
                title={search ? 'No settlements found' : 'No settlements yet'}
                description={search ? 'Try adjusting your search or filters' : 'Settlements will appear here as users report payments.'}
              />
            )
          ) : (
            <div className="overflow-x-auto -mx-gutter-md px-gutter-md sm:mx-0 sm:px-0">
              <table className="w-full min-w-[880px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant">
                    <th className="p-gutter-sm text-label-sm font-label text-on-surface-variant whitespace-nowrap">Payer → Payee</th>
                    <th className="p-gutter-sm text-label-sm font-label text-on-surface-variant whitespace-nowrap">Amount</th>
                    <th className="p-gutter-sm text-label-sm font-label text-on-surface-variant whitespace-nowrap">Method</th>
                    <th className="p-gutter-sm text-label-sm font-label text-on-surface-variant whitespace-nowrap">Reference</th>
                    <th className="p-gutter-sm text-label-sm font-label text-on-surface-variant whitespace-nowrap">Status</th>
                    <th className="p-gutter-sm text-label-sm font-label text-on-surface-variant whitespace-nowrap">Group</th>
                    <th className="p-gutter-sm text-label-sm font-label text-on-surface-variant whitespace-nowrap">Date</th>
                    <th className="p-gutter-sm text-label-sm font-label text-on-surface-variant whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSettlements.map((s) => {
                    const statusKey = (s.status ?? 'pending').toLowerCase();
                    const cfg = statusConfig[statusKey as SettlementStatus] ?? statusConfig.pending;
                    const latestPayment = s.payments[0];
                    return (
                      <tr
                        key={s.id}
                        onClick={() => navigate(`/member/groups/${s.groupId}`)}
                        className="border-b border-outline-variant/50 hover:bg-surface-container-lowest transition-colors cursor-pointer"
                      >
                        <td className="p-gutter-sm">
                          <div className="flex items-center gap-gutter-sm">
                            <div className="w-8 h-8 rounded-full bg-surface-container-high flex items-center justify-center shrink-0">
                              <Users className="h-4 w-4 text-on-surface-variant" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-body-sm font-medium text-on-surface truncate">
                                {s.fromMember?.name || 'Unknown'}
                              </p>
                              <p className="text-body-xs text-on-surface-variant truncate">
                                → {s.toMember?.name || 'Unknown'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="p-gutter-sm">
                          <p className="text-body-sm font-medium text-on-surface money tabular-nums">
                            {formatCurrency(Number(s.amount))}
                          </p>
                        </td>
                        <td className="p-gutter-sm">
                          <span className="text-body-sm text-on-surface-variant">
                            {latestPayment?.method?.replace('_', ' ') || '—'}
                          </span>
                        </td>
                        <td className="p-gutter-sm">
                          <span className="text-body-sm text-on-surface-variant truncate max-w-[120px]">
                            {latestPayment?.reference || '—'}
                          </span>
                        </td>
                        <td className="p-gutter-sm">
                          <span
                            className={`inline-flex items-center px-gutter-sm py-0.5 rounded-full text-label-sm font-label whitespace-nowrap ${cfg.bg} ${cfg.color}`}
                          >
                            {cfg.label}
                          </span>
                        </td>
                        <td className="p-gutter-sm">
                          <span className="text-body-sm text-on-surface-variant truncate">
                            {s.group?.name || 'Unknown Group'}
                          </span>
                        </td>
                        <td className="p-gutter-sm whitespace-nowrap">
                          <span className="text-body-sm text-on-surface-variant">
                            {formatRelativeDate(s.createdAt)}
                          </span>
                        </td>
                        <td className="p-gutter-sm">
                          <div className="flex items-center gap-gutter-xs">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/member/groups/${s.groupId}`);
                              }}
                              leftIcon={<ArrowRight className="h-4 w-4" />}
                            >
                              View Group
                            </Button>
                            {s.canDelete && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteSettlement(s);
                                }}
                                disabled={deletingSettlementId === s.id}
                                aria-label="Delete settlement"
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4 text-danger" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setSettlementToDelete(null);
          setDeleteError(null);
          setDeletingSettlementId(null);
        }}
        title="Delete Settlement"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setDeleteModalOpen(false);
                setSettlementToDelete(null);
                setDeleteError(null);
                setDeletingSettlementId(null);
              }}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              loading={deletingSettlementId === settlementToDelete?.id}
              disabled={!settlementToDelete || deletingSettlementId !== null}
              onClick={confirmDeleteSettlement}
              className="w-full sm:w-auto"
            >
              Delete Settlement
            </Button>
          </>
        }
      >
        {settlementToDelete && (
          <div className="space-y-gutter-md">
            <p className="text-body-md text-on-surface">
              Delete settlement from <strong>{settlementToDelete.fromMember.name}</strong> to{' '}
              <strong>{settlementToDelete.toMember.name}</strong>?
            </p>
            <p className="text-body-sm text-on-surface-variant">
              Amount: {formatCurrency(settlementToDelete.amount)} • Status:{' '}
              {settlementToDelete.status.charAt(0).toUpperCase() + settlementToDelete.status.slice(1)}
            </p>
            <p className="text-body-sm text-on-surface-variant">
              Any unconfirmed payment records tied to this settlement will also be removed.
            </p>
            {deleteError && (
              <div className="p-gutter-md bg-danger-container/20 rounded-lg text-danger text-body-sm">
                {deleteError}
              </div>
            )}
          </div>
        )}
      </Modal>
    </PageWrap>
  );
};
