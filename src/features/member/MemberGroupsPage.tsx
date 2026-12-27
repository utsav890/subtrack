import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatCurrency, pluralize } from '../../utils/format';
import { Plus } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { motion } from 'framer-motion';
import { HoverCard, memberListItemVariants, StaggerGroup } from '../../components/ui/Motion';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/FormControls';

interface GroupSummary {
  group: any;
  memberCount: number;
  totalExpenses: number;
  myBalance: number;
  recentExpenses: any[];
}

export const MemberGroupsPage: React.FC = () => {
  const { showToast } = useToast();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        setLoading(true);
        const dashboard = await apiClient.getDashboardData();
        setGroups(dashboard.groups);
      } catch (err) {
        // Error handled by empty state
      } finally {
        setLoading(false);
      }
    };
    fetchGroups();
  }, []);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setCreating(true);
    try {
      await apiClient.createGroup({ name: newGroupName.trim(), description: newGroupDesc.trim() });
      setShowCreateDialog(false);
      setNewGroupName('');
      setNewGroupDesc('');
      const dashboard = await apiClient.getDashboardData();
      setGroups(dashboard.groups);
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to create group' });
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="space-y-gutter-xl">
      <PageHeading
        title="Groups"
        subtitle="All your expense groups"
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setShowCreateDialog(true)}>
            Create Group
          </Button>
        }
      />

      {groups.length > 0 ? (
        <StaggerGroup
          respectReducedMotion
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md"
        >
          {groups.map(({ group, memberCount, totalExpenses, myBalance, recentExpenses }) => (
            <motion.div key={group.id} variants={memberListItemVariants} className="block group">
              <Link
                to={`/member/groups/${group.id}`}
                className="block"
              >
                <HoverCard className="h-full">
                  <Card className="h-full">
                    <CardContent className="p-gutter-lg">
                  <div className="flex items-start justify-between gap-gutter-md mb-gutter-md">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-title-md font-title text-on-surface truncate group-hover:text-primary">
                        {group.name}
                      </h3>
                      <p className="text-body-sm text-on-surface-variant mt-0.5 truncate">
                        {group.description || 'No description'}
                      </p>
                    </div>
                    <div
                      className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${
                        myBalance > 0 ? 'bg-success' : myBalance < 0 ? 'bg-danger' : 'bg-secondary'
                      }`}
                    />
                  </div>

                  <div className="flex items-center gap-gutter-sm mb-gutter-md">
                    <div className="flex -space-x-2">
                      {recentExpenses.slice(0, 3).map((expense) => (
                        <Avatar
                          key={expense.id}
                          name={expense.paidByName || 'Unknown'}
                          size="sm"
                          className="border-2 border-surface-container-lowest"
                        />
                      ))}
                      {memberCount > 3 && (
                        <Avatar
                          name={`${memberCount - 3}+`}
                          size="sm"
                          className="border-2 border-surface-container-lowest bg-surface-container-high"
                        />
                      )}
                    </div>
                    <span className="text-body-sm text-on-surface-variant">
                      {memberCount} {pluralize(memberCount, 'member')}
                    </span>
                  </div>

                  <div className="space-y-1 text-body-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-on-surface-variant">Total expenses</span>
                      <span className="font-medium text-on-surface money tabular-nums">
                        {formatCurrency(totalExpenses)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-on-surface-variant">Your balance</span>
                      <span
                        className={`font-medium money tabular-nums ${
                          myBalance > 0 ? 'text-success' : myBalance < 0 ? 'text-danger' : 'text-on-surface'
                        }`}
                      >
                        {myBalance > 0 ? '+' : ''}{formatCurrency(myBalance)}
                      </span>
                    </div>
                  </div>

                  {recentExpenses.length > 0 && (
                    <div className="mt-gutter-md pt-gutter-md border-t border-outline-variant">
                      <p className="text-label-sm font-label text-on-surface-variant mb-1">
                        Recent activity
                      </p>
                      <div className="space-y-1 max-h-24 overflow-y-auto">
                        {recentExpenses.slice(0, 2).map((expense) => (
                          <div
                            key={expense.id}
                            className="flex items-center justify-between text-body-sm"
                          >
                            <span className="text-on-surface-variant truncate pr-2">
                              {expense.title}
                            </span>
                            <span className="font-medium text-on-surface money tabular-nums shrink-0">
                              {formatCurrency(expense.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </HoverCard>
            </Link>
          </motion.div>
          ))}
        </StaggerGroup>
      ) : (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            <EmptyState
              icon={<span className="material-symbols-outlined text-[24px] text-on-surface-variant">folder_shared</span>}
              title="No groups yet"
              description="Create a group to start splitting expenses with friends."
              action={
                <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setShowCreateDialog(true)}>
                  Create Your First Group
                </Button>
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
    </div>
  );
};