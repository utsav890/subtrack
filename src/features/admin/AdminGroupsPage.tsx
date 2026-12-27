import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency } from '../../utils/format';
import { Plus, FolderOpen, Users, CreditCard, Trash2, Edit, Search, UserPlus } from 'lucide-react';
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
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [directAddGroupId, setDirectAddGroupId] = useState<string | null>(null);
  const [directAddUserId, setDirectAddUserId] = useState('');
  const [directAddRole, setDirectAddRole] = useState<'ADMIN' | 'MEMBER'>('MEMBER');
  const [directAddLoading, setDirectAddLoading] = useState(false);

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        setLoading(true);
        const groupList = await apiClient.adminListGroups();
        // Enhance with stats from balances and recentExpenses
        const enhancedGroups = groupList.map((g: any) => {
          const memberCount = (g as any).memberCount ?? (g as any)._count?.members ?? 0;
          const totalExpenses = (g as any).expenseCount ?? (g as any)._count?.expenses ?? 0;
          const totalAmount = (g as any).expenses?.reduce((sum: number, e: any) => sum + Number(e.amount ?? 0), 0) || 0;
          return {
            ...g,
            memberCount,
            totalExpenses,
            totalAmount,
          };
        });
        setGroups(enhancedGroups);
      } catch {
        // Group list load failure is surfaced by the empty state below.
      } finally {
        setLoading(false);
      }
    };
    fetchGroups();
  }, []);

  const filteredGroups = groups.filter(
    (g) =>
      g.name.toLowerCase().includes(search.toLowerCase()) ||
      g.description.toLowerCase().includes(search.toLowerCase())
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
      const groupList = await apiClient.listGroups();
      setGroups(groupList);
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
      const groupList = await apiClient.listGroups();
      setGroups(groupList);
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to add member' });
    } finally {
      setDirectAddLoading(false);
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    if (!confirm('Are you sure you want to delete this group? This will remove all expenses and settlements.')) {
      return;
    }
    try {
      await apiClient.deleteGroup(groupId);
      showToast({ variant: 'success', title: 'Group deleted' });
      setGroups((prev) => prev.filter((g) => g.id !== groupId));
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to delete group' });
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto p-6">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Group Management"
        subtitle={groups.length === 1 ? 'Manage 1 group' : `Manage all ${groups.length} groups`}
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
              placeholder="Search groups..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-10 pr-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>
        </CardContent>
      </Card>

      {filteredGroups.length > 0 ? (
        <Card>
          <CardContent className="p-0">
            <div className="space-y-0">
              {filteredGroups.map((group) => (
                <div
                  key={group.id}
                  className="flex items-center justify-between p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors"
                >
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-accent-tint flex items-center justify-center shrink-0">
                      <FolderOpen className="h-6 w-6 text-on-accent-tint" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-body-md font-medium text-on-surface truncate">{group.name}</p>
                      <p className="text-body-sm text-on-surface-variant truncate">{group.description || 'No description'}</p>
                      <div className="flex items-center gap-gutter-md mt-1 text-body-xs text-on-surface-variant">
                        <span>{group.memberCount} member{group.memberCount !== 1 ? 's' : ''}</span>
                        <span>{group.totalExpenses} expense{group.totalExpenses !== 1 ? 's' : ''}</span>
                        <span>{formatCurrency(group.totalAmount || 0)} total</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-row items-center gap-gutter-xs shrink-0 whitespace-nowrap overflow-hidden">
                    <Button
                      variant="ghost"
                      size="icon"
                      leftIcon={<CreditCard className="h-4 w-4" />}
                      onClick={() => navigate(`/admin/expenses?group=${group.id}`)}
                      aria-label="View expenses"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      leftIcon={<Users className="h-4 w-4" />}
                      onClick={() => navigate(`/member/groups/${group.id}`)}
                      aria-label="View group"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      leftIcon={<Edit className="h-4 w-4" />}
                      onClick={() => {}}
                      aria-label="Edit group"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      leftIcon={<UserPlus className="h-4 w-4" />}
                      onClick={() => {
                        setDirectAddGroupId(group.id);
                        setDirectAddUserId('');
                        setDirectAddRole('MEMBER');
                      }}
                      disabled={directAddLoading}
                      aria-label="Add member directly"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      leftIcon={<Trash2 className="h-4 w-4 text-danger" />}
                      onClick={() => handleDeleteGroup(group.id)}
                      aria-label="Delete group"
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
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
      )}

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
            <Button type="submit" loading={creating} className="w-full sm:w-auto">
              Create Group
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateGroup} className="space-y-gutter-md">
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
              loading={directAddLoading}
              disabled={!directAddUserId}
              className="w-full sm:w-auto"
            >
              Add Member
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => {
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
    </div>
  );
};
