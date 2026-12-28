import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/FormControls';
import { formatRelativeDate } from '../../utils/format';
import { Search, UserX, UserCheck, Shield, Key } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  role: 'super_admin' | 'member';
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt: string;
}

export const AdminUsersPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [resetPasswordUserId, setResetPasswordUserId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        setLoading(true);
        const userList = await apiClient.adminListUsers();
        setUsers(userList.map((u: any) => ({
          ...u,
          status: String(u.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
        })));
      } catch {
        // User list load failure is surfaced by the empty state below.
      } finally {
        setLoading(false);
      }
    };
    fetchUsers();
  }, []);

  const filteredUsers = users.filter(
    (u) =>
      u.name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
  );

  const handleSuspend = async (userId: string) => {
    if (userId === user?.id) return;
    setActionLoading(userId);
    try {
      await apiClient.adminSuspendUser(userId);
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, status: 'inactive' } : u))
      );
      showToast({ variant: 'success', title: 'User suspended' });
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to suspend user' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleActivate = async (userId: string) => {
    setActionLoading(userId);
    try {
      await apiClient.adminActivateUser(userId);
      showToast({ variant: 'success', title: 'User activated' });
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, status: 'active' } : u))
      );
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to activate user' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleResetPassword = async (userId: string, password: string) => {
    setResetLoading(true);
    try {
      await apiClient.adminResetPassword(userId, password);
      setResetPasswordUserId(null);
      setResetPassword('');
      showToast({ variant: 'success', title: 'Password reset successful' });
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to reset password' });
    } finally {
      setResetLoading(false);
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
        title="User Management"
        subtitle={`Manage all ${users.length} users`}
        actions={
          <div className="flex items-center gap-gutter-sm">
            <span className="text-body-sm text-on-surface-variant">
              {users.filter(u => u.status === 'active').length} active • {users.filter(u => u.status === 'inactive').length} suspended
            </span>
          </div>
        }
      />

      {/* Search */}
      <Card>
        <CardContent className="p-gutter-md">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
            <input
              type="text"
              placeholder="Search users..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-10 pr-gutter-md rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>
        </CardContent>
      </Card>

      {filteredUsers.length > 0 ? (
        <Card>
          <CardContent className="p-0">
            <div className="space-y-0">
              {filteredUsers.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-col gap-gutter-sm p-gutter-md border-b border-outline-variant/50 last:border-0 hover:bg-surface-container-lowest transition-colors sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-gutter-md min-w-0 w-full sm:w-auto">
                    <Avatar name={u.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <p className="text-body-md font-medium text-on-surface break-words">{u.name}</p>
                        {u.id === user?.id && (
                          <span className="inline-flex items-center px-gutter-xs py-0.5 rounded-full text-label-sm font-label bg-accent-tint text-on-accent-tint whitespace-nowrap">
                            You
                          </span>
                        )}
                        {u.role === 'super_admin' && (
                          <span className="inline-flex items-center px-gutter-xs py-0.5 rounded-full text-label-sm font-label bg-warning-container/20 text-warning whitespace-nowrap">
                            <Shield className="h-3 w-3 mr-1" />
                            Super Admin
                          </span>
                        )}
                      </div>
                      <p className="text-body-sm text-on-surface-variant break-all sm:truncate">{u.email}</p>
                      <p className="text-body-xs text-on-surface-variant">
                        Joined {formatRelativeDate(u.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm shrink-0 sm:justify-end">
                    <span
                      className={`inline-flex items-center px-gutter-sm py-1 rounded-full text-label-sm font-label ${
                        u.status === 'active'
                          ? 'bg-success-container/20 text-success'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {u.status === 'active' ? 'Active' : 'Suspended'}
                    </span>
                    <div className="flex items-center gap-gutter-xs">
                      {u.id !== user?.id && u.role !== 'super_admin' && (
                        <>
                          {u.status === 'active' ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              leftIcon={<UserX className="h-4 w-4" />}
                              onClick={() => handleSuspend(u.id)}
                              disabled={actionLoading === u.id}
                              aria-label="Suspend user"
                            />
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon"
                              leftIcon={<UserCheck className="h-4 w-4" />}
                              onClick={() => handleActivate(u.id)}
                              disabled={actionLoading === u.id}
                              aria-label="Activate user"
                            />
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            leftIcon={<Key className="h-4 w-4" />}
                            onClick={() => {
                              setResetPasswordUserId(u.id);
                              setResetPassword('');
                            }}
                            disabled={resetLoading}
                            aria-label="Reset password"
                          />
                        </>
                      )}
                    </div>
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
              icon={<Search className="h-5 w-5 text-on-surface-variant" />}
              title="No users found"
              description={search ? 'Try adjusting your search' : 'No users in the system yet'}
            />
          </CardContent>
        </Card>
      )}

      {/* Super Admin Note */}
      <Card variant="outlined">
        <CardContent className="p-gutter-md">
          <div className="flex items-start gap-gutter-md">
            <Shield className="h-5 w-5 text-warning shrink-0 mt-0.5" />
            <div>
              <p className="text-label-md font-label text-on-surface">Super Admin Protection</p>
              <p className="text-body-sm text-on-surface-variant mt-1">
                The Super Admin account (the application owner) cannot be suspended, deleted, or have its role changed.
                This ensures there is always one permanent administrator with full control.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Reset Password Modal */}
      <Modal
        open={resetPasswordUserId !== null}
        onClose={() => {
          setResetPasswordUserId(null);
          setResetPassword('');
        }}
        title="Reset Password"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => {
              setResetPasswordUserId(null);
              setResetPassword('');
            }} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button
              type="submit"
              form="reset-password-form"
              loading={resetLoading}
              disabled={!resetPassword || resetPassword.length < 8}
              className="w-full sm:w-auto"
            >
              Reset Password
            </Button>
          </>
        }
      >
        <form id="reset-password-form" onSubmit={(e) => {
          e.preventDefault();
          if (resetPasswordUserId && resetPassword) {
            handleResetPassword(resetPasswordUserId, resetPassword);
          }
        }} className="space-y-gutter-md">
          <Input
            label="New Password"
            type="password"
            placeholder="Enter new password (min 8 characters)"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            required
            autoFocus
          />
          <p className="text-body-xs text-on-surface-variant">
            The user will need to log in again with the new password.
          </p>
        </form>
      </Modal>
    </div>
  );
};