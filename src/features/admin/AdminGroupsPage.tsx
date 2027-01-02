import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { PageWrap, listItemVariants, StaggerGroup } from '../../components/ui/Motion';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatCurrency, pluralize } from '../../utils/format';
import { Plus, FolderOpen, Users, CreditCard, Trash2, Edit, Search, UserPlus, MoreVertical } from 'lucide-react';
import { Input, Select } from '../../components/ui/FormControls';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/ui/Modal';

interface Group {
  id: string;
  name: string;
  description: string;
  currency: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  memberCount?: number;
  totalExpenses?: number;
  totalAmount?: number;
  balances?: Array<{ memberId: string; netBalance: number }>;
  recentExpenses?: Expense[];
}

interface Expense {
  id: string;
  amount: number;
}

export const AdminGroupsPage: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [directAddGroupId, setDirectAddGroupId] = useState<string | null>(null);
  const [directAddUserId, setDirectAddUserId] = useState('');
  const [directAddRole, setDirectAddRole] = useState<'ADMIN' | 'MEMBER'>('MEMBER');
  const [directAddLoading, setDirectAddLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchGroups = useCallback(async () => {
    setLoadError(null);
    setLoading(true);
    try {
      const groupList = await apiClient.adminListGroups();
      // Enhance with stats from balances and recentExpenses
      const enhancedGroups = groupList.map((g: any) => {
        const memberCount = (g as any).memberCount ?? (g as any)._count?.members ?? 0;
        const totalExpenses = (g as any).expenseCount ?? (g as any)._count?.expenses ?? 0;
        const totalAmount = Number(
          (g as any).totalAmount ??
            (g as any).expenses?.reduce((sum: number, e: any) => sum + Number(e.amount ?? 0), 0) ??
            0,
        );
        return {
          ...g,
          memberCount,
          totalExpenses,
          totalAmount,
        };
      });
      setGroups(enhancedGroups);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load groups.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  const filteredGroups = groups.filter(
    (g) =>
      (g.name ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (g.description ?? '').toLowerCase().includes(search.toLowerCase())
  );

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setCreating(true);
    try {
      await apiClient.createGroup({ name: newGroupName.trim(), description: newGroupDesc.trim() });
      setShowCreateDialog(false);
      setNewGroupName('');
      setNewGroupDesc('');
      // Refresh
      await fetchGroups();
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to create group' });
    } finally {
      setCreating(false);
    }
  };

  const handleDirectAddMember = async () => {
    if (!directAddGroupId || !directAddUserId) return;
    setDirectAddLoading(true);
    try {
      await apiClient.adminDirectAddMember(directAddGroupId, {
        userId: directAddUserId,
        role: directAddRole,
      });
      setDirectAddGroupId(null);
      setDirectAddUserId('');
      setDirectAddRole('MEMBER');
      showToast({ variant: 'success', title: 'Member added to group' });
      // Refresh groups to get updated member counts
      await fetchGroups();
    } catch (err: any) {
      showToast({
        variant: 'error',
        title: 'Failed to add member',
        description: err?.message || 'Please try again.',
      });
    } finally {
      setDirectAddLoading(false);
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!confirm('Are you sure you want to delete this group? This will remove all expenses and settlements.')) {
      return;
    }
    try {
      await apiClient.adminDeleteGroup(groupId);
      showToast({ variant: 'success', title: 'Group deleted' });
      setGroups((prev) => prev.filter((g) => g.id !== groupId));
    } catch (err: any) {
      showToast({
        variant: 'error',
        title: 'Failed to delete group',
        description: err?.message || 'Please try again.',
      });
    }
  };

  if (loading) {
    return (
      <PageWrap className="max-w-4xl mx-auto space-y-gutter-lg" aria-busy="true">
        <div className="h-8 w-56 rounded-lg bg-surface-container-high shimmer" aria-hidden="true" />
        <LoadingSkeleton variant="overview" />
      </PageWrap>
    );
  }

  return (
    <PageWrap className="max-w-4xl mx-auto space-y-gutter-lg">
      {loadError && (
        <StateBanner
          variant="error"
          title="Could not load groups"
          description={loadError}
          actionLabel="Retry"
          onAction={fetchGroups}
        />
      )}

      <PageHeading
        title="Group Management"
        subtitle={groups.length === 1 ? 'Manage 1 group' : `Manage all ${groups.length} ${pluralize(groups.length, 'group')}`}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setShowCreateDialog(true)}>
            Create Group
          </Button>
        }
      />

      {/* Search */}
      <Card>
        <CardContent className="p-gutter-md">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
            <input
              type="text"
              aria-label="Search groups"
              placeholder="Search groups..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-11 sm:h-9 pl-10 pr-gutter-md rounded-xl border border-outline-variant bg-surface-container-lowest text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>
        </CardContent>
      </Card>

      {filteredGroups.length > 0 ? (
        <Card>
          <CardContent className="p-0">
            <StaggerGroup key={search} respectReducedMotion className="space-y-0">
              {filteredGroups.map((group) => (
                <motion.div
                  key={group.id}
                  variants={listItemVariants}
                  className="p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors"
                >
                  <div className="flex items-start justify-between gap-gutter-md">
                    <div className="flex items-start gap-gutter-md min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl bg-mint text-on-mint flex items-center justify-center shrink-0">
                        <FolderOpen className="h-6 w-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-body-md font-medium text-on-surface break-words">{group.name}</p>
                        <p className="text-body-sm text-on-surface-variant break-words leading-snug">{group.description || 'No description'}</p>
                      </div>
                    </div>
                    <div className="relative shrink-0">
                    <button
                      type="button"
                      className="inline-flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                      aria-label="Group actions"
                      aria-haspopup="menu"
                      aria-expanded={openMenuId === group.id}
                      onClick={() => setOpenMenuId(openMenuId === group.id ? null : group.id)}
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                    <AnimatePresence>
                    {openMenuId === group.id && (
                      <motion.div
                        role="menu"
                        initial={prefersReducedMotion ? false : { opacity: 0, y: -4, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
                        transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.14, ease: 'easeOut' }}
                        className="absolute right-0 mt-gutter-xs w-48 origin-top-right rounded-md border border-outline-variant bg-surface-container-lowest shadow-lg py-gutter-xs z-50"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            navigate(`/admin/expenses?group=${group.id}`);
                          }}
                          className="flex w-full min-h-11 items-center gap-gutter-sm text-left px-gutter-sm py-2 text-sm text-on-surface hover:bg-surface-container transition-colors"
                        >
                          <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
                          View expenses
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            navigate(`/member/groups/${group.id}`);
                          }}
                          className="flex w-full min-h-11 items-center gap-gutter-sm text-left px-gutter-sm py-2 text-sm text-on-surface hover:bg-surface-container transition-colors"
                        >
                          <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                          View group
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => setOpenMenuId(null)}
                          className="flex w-full min-h-11 items-center gap-gutter-sm text-left px-gutter-sm py-2 text-sm text-on-surface hover:bg-surface-container transition-colors"
                        >
                          <Edit className="h-4 w-4 shrink-0" aria-hidden="true" />
                          Edit group
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          disabled={directAddLoading}
                          onClick={() => {
                            setOpenMenuId(null);
                            setDirectAddGroupId(group.id);
                            setDirectAddUserId('');
                            setDirectAddRole('MEMBER');
                          }}
                          className="flex w-full min-h-11 items-center gap-gutter-sm text-left px-gutter-sm py-2 text-sm text-on-surface hover:bg-surface-container transition-colors disabled:opacity-50"
                        >
                          <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                          Add member
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            handleDeleteGroup(group.id);
                          }}
                          className="flex w-full min-h-11 items-center gap-gutter-sm text-left px-gutter-sm py-2 text-danger hover:bg-danger-container/10 transition-colors"
                        >
                          <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                          Delete group
                        </button>
                      </motion.div>
                    )}
                    </AnimatePresence>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 mt-gutter-sm text-body-xs text-on-surface-variant">
                    <span className="whitespace-nowrap">{group.memberCount} {pluralize(group.memberCount ?? 0, 'member')}</span>
                    <span className="whitespace-nowrap">{group.totalExpenses} {pluralize(group.totalExpenses ?? 0, 'expense')}</span>
                    <span className="whitespace-nowrap">{formatCurrency(group.totalAmount || 0)} total</span>
                  </div>
                </motion.div>
              ))}
            </StaggerGroup>
          </CardContent>
        </Card>
      ) : !loadError ? (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            <EmptyState
              icon={<FolderOpen className="h-5 w-5 text-on-surface-variant" />}
              title={search ? 'No groups found' : 'No groups yet'}
              description={search ? 'Try adjusting your search' : 'Create your first group to get started'}
              action={
                !search && (
                  <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setShowCreateDialog(true)}>
                    Create Group
                  </Button>
                )
              }
            />
          </CardContent>
        </Card>
      ) : null}

      {/* Create Group Dialog */}
      <Modal
        open={showCreateDialog}
        onClose={() => setShowCreateDialog(false)}
        title="Create Group"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateDialog(false)} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" form="admin-create-group-form" loading={creating} className="w-full sm:w-auto">
              Create Group
            </Button>
          </>
        }
      >
        <form id="admin-create-group-form" onSubmit={handleCreateGroup} className="space-y-gutter-md">
          <Input
            label="Group Name"
            placeholder="e.g. Weekend Crew"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            required
            autoFocus
          />
          <Input
            label="Description (optional)"
            placeholder="e.g. Dinner, drinks, and weekend trips"
            value={newGroupDesc}
            onChange={(e) => setNewGroupDesc(e.target.value)}
          />
        </form>
      </Modal>

      {/* Direct Add Member Modal */}
      <Modal
        open={directAddGroupId !== null}
        onClose={() => {
          setDirectAddGroupId(null);
          setDirectAddUserId('');
          setDirectAddRole('MEMBER');
        }}
        title="Add Member Directly"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => {
              setDirectAddGroupId(null);
              setDirectAddUserId('');
              setDirectAddRole('MEMBER');
            }} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-direct-add-member-form"
              loading={directAddLoading}
              disabled={!directAddUserId}
              className="w-full sm:w-auto"
            >
              Add Member
            </Button>
          </>
        }
      >
        <form id="admin-direct-add-member-form" onSubmit={(e) => {
          e.preventDefault();
          if (directAddGroupId && directAddUserId) {
            handleDirectAddMember();
          }
        }} className="space-y-gutter-md">
          <Input
            label="User ID or Email"
            placeholder="Enter user ID or email address"
            value={directAddUserId}
            onChange={(e) => setDirectAddUserId(e.target.value)}
            required
            autoFocus
          />
          <Select
            label="Role"
            options={[
              { value: 'ADMIN', label: 'Admin' },
              { value: 'MEMBER', label: 'Member' },
            ]}
            value={directAddRole}
            onChange={(e) => setDirectAddRole(e.target.value as 'ADMIN' | 'MEMBER')}
          />
          <p className="text-body-xs text-on-surface-variant">
            The user will be added to this group immediately without an invitation.
          </p>
        </form>
      </Modal>
    </PageWrap>
  );
};
