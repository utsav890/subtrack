import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useAppState } from '../../context/AppStateContext';
import { useToast } from '../../context/ToastContext';
import { apiClient, ApiError } from '../../services/apiClient';
import { Button } from '../ui/Button';
import { Avatar } from '../ui/Avatar';
import { Modal } from '../ui/Modal';
import { Input, Select, Textarea } from '../ui/FormControls';
import { StateBanner } from '../ui/StateBanner';

interface AppHeaderProps {
  onOpenMobileNav: () => void;
  sidebarCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  onOpenMobileNav,
  sidebarCollapsed,
  onToggleCollapse,
}) => {
  const {
    user,
    groups,
    selectedGroupId: realGroupId,
    setSelectedGroupId: setRealGroupId,
    refreshGroups,
    unreadNotificationsCount,
    logout,
  } = useAuth();
  const { showToast } = useToast();
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupCurrency, setNewGroupCurrency] = useState('INR');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [createGroupError, setCreateGroupError] = useState<string | null>(null);
  const {
    role,
    setRole,
    reloadData,
    loading,
  } = useAppState();
  const navigate = useNavigate();
  const location = useLocation();

  const hasAdminRole = groups.some(
    (g) => g.my_role === 'group_admin' || g.my_role === 'super_admin'
  );
  const inAdminView = role === 'admin' || location.pathname.startsWith('/admin');

  const handleRoleSwitch = (nextRole: 'admin' | 'member') => {
    setRole(nextRole);
    navigate(nextRole === 'admin' ? '/admin/overview' : '/member/home');
  };

  const handleLogout = async () => {
    navigate('/login', { replace: true });
    await logout();
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) {
      setCreateGroupError('Group name is required.');
      return;
    }
    setCreateGroupError(null);
    setCreatingGroup(true);
    try {
      const created = await apiClient.createGroup({
        name: newGroupName.trim(),
        currency: newGroupCurrency,
        description: newGroupDesc.trim() || null,
      });
      await refreshGroups();
      setRealGroupId(created.id);
      setCreateGroupOpen(false);
      setNewGroupName('');
      setNewGroupDesc('');
      showToast({ variant: 'success', title: `Group "${created.name}" created` });
      navigate('/admin/overview');
    } catch (err) {
      setCreateGroupError(err instanceof ApiError ? err.message : 'Unable to create group.');
    } finally {
      setCreatingGroup(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-surface-container-lowest/95 backdrop-blur border-b border-outline-variant px-gutter-xl flex items-center justify-between">
      <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden shrink-0 p-gutter-xs rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">menu</span>
          <span className="visually-hidden">Open navigation</span>
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex shrink-0 p-gutter-xs rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container cursor-pointer"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
            {sidebarCollapsed ? 'chevron_right' : 'chevron_left'}
          </span>
          <span className="visually-hidden">{sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
        </button>

        {/* Group selector */}
        <div className="flex items-center gap-gutter-sm min-w-0">
          {groups.length > 0 ? (
            <>
              <label htmlFor="header-group-select" className="sr-only">
                Active group
              </label>
              <select
                id="header-group-select"
                value={realGroupId || ''}
                onChange={(e) => {
                  if (e.target.value === '__create__') {
                    setCreateGroupError(null);
                    setCreateGroupOpen(true);
                    return;
                  }
                  setRealGroupId(e.target.value);
                }}
                className="h-9 max-w-[150px] sm:max-w-[220px] truncate rounded-md border border-outline-variant bg-surface-container-low px-gutter-sm text-label-lg font-label text-on-surface outline-none focus:border-primary cursor-pointer"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                <option value="__create__">+ Create new group</option>
              </select>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => {
                setCreateGroupError(null);
                setCreateGroupOpen(true);
              }}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
              <span className="text-label-lg font-label">Create group</span>
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-gutter-sm shrink-0">
        {/* Role View Switcher — visible only to group admins */}
        {hasAdminRole && (
          <div
            className="flex items-center gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-xs"
            aria-label="Role view switcher"
            title="Switch between Admin console and Member personal view"
          >
            <button
              type="button"
              onClick={() => handleRoleSwitch('admin')}
              className={[
                'px-gutter-md py-gutter-xs rounded-sm text-label-md font-label transition-colors cursor-pointer',
                role === 'admin'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface',
              ].join(' ')}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => handleRoleSwitch('member')}
              className={[
                'px-gutter-md py-gutter-xs rounded-sm text-label-md font-label transition-colors cursor-pointer',
                role === 'member'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface',
              ].join(' ')}
            >
              Member
            </button>
          </div>
        )}

        <Button
          variant="ghost"
          size="icon"
          onClick={() => navigate(inAdminView ? '/admin/notifications' : '/member/notifications')}
          aria-label={`Notifications (${unreadNotificationsCount} unread)`}
          title="In-app notifications"
          className="relative"
        >
          <span className="material-symbols-outlined text-[24px] text-on-surface-variant" aria-hidden="true">notifications</span>
          {unreadNotificationsCount > 0 && (
            <span
              data-testid="header-unread-badge"
              className="absolute -top-1 -right-1 min-w-[18px] h-5 px-gutter-xs rounded-full bg-accent text-on-accent text-label-sm font-label flex items-center justify-center"
            >
              {unreadNotificationsCount}
            </span>
          )}
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={() => reloadData(false)}
          aria-label="Refresh data"
          title="Refresh data"
        >
          <span className={`material-symbols-outlined text-[24px] text-on-surface-variant ${loading ? 'animate-spin' : ''}`} aria-hidden="true">refresh</span>
        </Button>

        {user && (
          <div className="flex items-center gap-gutter-sm pl-gutter-sm">
            <Avatar name={user.display_name} size="sm" />
            <span className="hidden sm:inline text-label-lg font-label text-on-surface">
              {user.display_name}
            </span>
          </div>
        )}

        <Button
          variant="ghost"
          size="icon"
          onClick={handleLogout}
          title="Sign out"
        >
          <span className="material-symbols-outlined text-[24px] text-on-surface-variant" aria-hidden="true">logout</span>
          <span className="visually-hidden">Sign out</span>
        </Button>
      </div>

      <Modal
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        title="Create new group"
        description="Start a new shared subscription and expense group."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateGroupOpen(false)} disabled={creatingGroup}>
              Cancel
            </Button>
            <Button type="submit" form="header-create-group-form" loading={creatingGroup}>
              Create group
            </Button>
          </>
        }
      >
        <form id="header-create-group-form" onSubmit={handleCreateGroup} className="space-y-4">
          {createGroupError && (
            <StateBanner variant="error" title="Could not create group" description={createGroupError} />
          )}
          <Input
            label="Group name"
            required
            placeholder="e.g. Goa Trip or Flat 402"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
          />
          <Select
            label="Currency"
            value={newGroupCurrency}
            onChange={(e) => setNewGroupCurrency(e.target.value)}
            options={[
              { value: 'INR', label: 'INR (₹)' },
              { value: 'USD', label: 'USD ($)' },
              { value: 'EUR', label: 'EUR (€)' },
            ]}
          />
          <Textarea
            label="Description (optional)"
            rows={2}
            placeholder="What are you splitting in this group?"
            value={newGroupDesc}
            onChange={(e) => setNewGroupDesc(e.target.value)}
          />
        </form>
      </Modal>
    </header>
  );
};