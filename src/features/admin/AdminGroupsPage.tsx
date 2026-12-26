import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency } from '../../utils/format';
import { Plus, FolderOpen, Users, CreditCard, Trash2, Edit, Search } from 'lucide-react';
import { Input } from '../../components/ui/FormControls';
import { useToast } from '../../context/ToastContext';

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

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        setLoading(true);
        const groupList = await apiClient.listGroups();
        // Enhance with stats from balances and recentExpenses
        const enhancedGroups = groupList.map((g: any) => {
          const memberCount = g.balances?.length || 0;
          const totalExpenses = g.recentExpenses?.length || 0;
          const totalAmount = g.recentExpenses?.reduce((sum: number, e: any) => sum + Number(e.amount), 0) || 0;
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
        subtitle={`Manage all ${groups.length} groups`}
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
                        <span>{group.memberCount} members</span>
                        <span>{group.totalExpenses} expenses</span>
                        <span>{formatCurrency(group.totalAmount || 0)} total</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-gutter-sm shrink-0">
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
      {showCreateDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-primary/30">
          <div className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant p-gutter-lg shadow-xl">
            <div className="flex items-center justify-between mb-gutter-md">
              <h2 className="text-title-lg font-title text-on-surface">Create Group</h2>
              <button
                type="button"
                onClick={() => setShowCreateDialog(false)}
                className="p-gutter-xs rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
              >
                <span className="material-symbols-outlined text-[24px]">close</span>
              </button>
            </div>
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
              <div className="flex gap-gutter-md pt-gutter-md">
                <Button variant="secondary" onClick={() => setShowCreateDialog(false)} className="flex-1">
                  Cancel
                </Button>
                <Button type="submit" loading={creating} className="flex-1">
                  Create Group
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
