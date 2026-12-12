import React, { useState } from 'react';
import { Bell, LogOut, Menu, PanelLeftClose, PanelLeftOpen, RefreshCw } from 'lucide-react';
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
    <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur border-b border-[#E8EBE7] px-4 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation"
          className="md:hidden shrink-0 p-2 -ml-2 rounded-lg text-[#59615B] hover:text-[#202522] hover:bg-[#F6F7F5] cursor-pointer"
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden md:inline-flex shrink-0 p-1.5 rounded-lg text-[#59615B] hover:text-[#202522] hover:bg-[#F6F7F5] cursor-pointer"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <PanelLeftClose className="h-4 w-4" />
          )}
        </button>

        {/* Real authenticated group selector */}
        <div className="flex items-center gap-2 min-w-0">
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
                className="h-8 max-w-[150px] sm:max-w-[220px] truncate rounded-lg border border-[#E8EBE7] bg-[#F6F7F5] px-2.5 text-xs font-medium text-[#202522] outline-none focus:border-[#253D32] cursor-pointer"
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
              + Create group
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {/* Temporary Role Switcher — dev-only UI preview for admins, never grants backend access */}
        {import.meta.env.DEV && hasAdminRole && (
          <div
            className="flex items-center gap-1 rounded-lg border border-[#E8EBE7] bg-[#F6F7F5] p-0.5"
            aria-label="Development role switcher"
            title="Demo UI preview only — does not change backend permissions"
          >
            <span className="hidden lg:inline px-1.5 text-[10px] font-medium text-[#59615B]">
              Demo UI
            </span>
            <button
              type="button"
              onClick={() => handleRoleSwitch('admin')}
              className={[
                'px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer',
                role === 'admin'
                  ? 'bg-[#253D32] text-white'
                  : 'text-[#59615B] hover:text-[#202522]',
              ].join(' ')}
            >
              Admin
            </button>
            <button
              type="button"
              onClick={() => handleRoleSwitch('member')}
              className={[
                'px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer',
                role === 'member'
                  ? 'bg-[#253D32] text-white'
                  : 'text-[#59615B] hover:text-[#202522]',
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
          <Bell className="h-4 w-4 text-[#59615B]" />
          {unreadNotificationsCount > 0 && (
            <span
              data-testid="header-unread-badge"
              className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#253D32] text-white text-[10px] font-semibold flex items-center justify-center"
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
          <RefreshCw className={`h-4 w-4 text-[#59615B] ${loading ? 'animate-spin' : ''}`} />
        </Button>

        {user && (
          <div className="flex items-center gap-2 pl-1">
            <Avatar name={user.display_name} size="sm" tone="accent" />
            <span className="hidden sm:inline text-xs font-medium text-[#202522]">
              {user.display_name}
            </span>
          </div>
        )}

        <Button
          variant="ghost"
          size="icon"
          onClick={handleLogout}
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="h-4 w-4 text-[#59615B]" />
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
