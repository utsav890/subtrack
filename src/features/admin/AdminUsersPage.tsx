import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  HandCoins,
  Key,
  Receipt,
  Search,
  Shield,
  Users as UsersIcon,
  UserCheck,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiClient, type AdminUserDetail } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Card, CardContent } from '../../components/ui/Card';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { StateBanner } from '../../components/ui/StateBanner';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/FormControls';
import { SelectMenu } from '../../components/ui/SelectMenu';
import { PageWrap, listItemVariants, StaggerGroup } from '../../components/ui/Motion';
import { formatRelativeDate, formatShortDate } from '../../utils/format';

interface User {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  avatarUrl?: string | null;
  role: string;
  status: 'active' | 'inactive';
  createdAt: string;
  updatedAt?: string;
}

type FilterKey = 'all' | 'active' | 'suspended' | 'super_admins';
type SortKey = 'newest' | 'oldest' | 'name';

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All users' },
  { key: 'active', label: 'Active users' },
  { key: 'suspended', label: 'Suspended users' },
  { key: 'super_admins', label: 'Super Admins' },
];

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: 'newest', label: 'Newest joined' },
  { value: 'oldest', label: 'Oldest joined' },
  { value: 'name', label: 'Alphabetical' },
];

function joinedTime(user: User): number {
  const time = new Date(user.createdAt || '').getTime();
  return Number.isFinite(time) ? time : 0;
}

function matchesFilter(user: User, filter: FilterKey): boolean {
  switch (filter) {
    case 'active':
      return user.status === 'active';
    case 'suspended':
      return user.status === 'inactive';
    case 'super_admins':
      return user.role === 'super_admin';
    case 'all':
    default:
      return true;
  }
}

function StatusPill({ status }: { status: 'active' | 'inactive' }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-label-sm font-label whitespace-nowrap ${
        status === 'active'
          ? 'border-success/30 bg-success-container text-on-success-container'
          : 'border-outline-variant bg-surface-container-high text-on-surface-variant'
      }`}
    >
      {status === 'active' ? 'Active' : 'Suspended'}
    </span>
  );
}

export const AdminUsersPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();
  const reducedMotion = Boolean(prefersReducedMotion);

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [protectionOpen, setProtectionOpen] = useState(true);

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [resetPasswordUserId, setResetPasswordUserId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const [detailsUser, setDetailsUser] = useState<User | null>(null);
  const [details, setDetails] = useState<AdminUserDetail | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const detailsRequestId = useRef(0);

  const fetchUsers = useCallback(async () => {
    setLoadError(null);
    setLoading(true);
    try {
      const userList = await apiClient.adminListUsers();
      setUsers(
        userList.map((u: any) => ({
          ...u,
          avatar: u.avatar ?? u.avatarUrl ?? undefined,
          role: String(u.role || 'member').toLowerCase() === 'super_admin' ? 'super_admin' : String(u.role || 'member').toLowerCase(),
          status: String(u.status || 'active').toLowerCase() === 'inactive' ? 'inactive' : 'active',
        })),
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const isProtected = (u: User) => u.role === 'super_admin' || u.id === user?.id;

  const counts = useMemo(() => {
    const active = users.filter((u) => u.status === 'active').length;
    const suspended = users.filter((u) => u.status === 'inactive').length;
    const superAdmins = users.filter((u) => u.role === 'super_admin').length;
    return {
      all: users.length,
      active,
      suspended,
      super_admins: superAdmins,
    } as Record<FilterKey, number>;
  }, [users]);

  const hasActiveFilters = search.trim().length > 0 || filter !== 'all';

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = users.filter((u) => {
      const matchesSearch =
        !query ||
        u.name.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query);
      return matchesSearch && matchesFilter(u, filter);
    });

    const byNewest = (a: User, b: User) => joinedTime(b) - joinedTime(a);
    switch (sortBy) {
      case 'oldest':
        list.sort((a, b) => joinedTime(a) - joinedTime(b));
        break;
      case 'name':
        list.sort(
          (a, b) =>
            a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || byNewest(a, b),
        );
        break;
      case 'newest':
      default:
        list.sort(byNewest);
        break;
    }
    return list;
  }, [users, search, filter, sortBy]);

  const clearFilters = () => {
    setSearch('');
    setFilter('all');
  };

  const handleSuspend = async (target: User) => {
    if (isProtected(target) || actionLoading) return;
    if (
      !confirm(
        `Suspend ${target.name}? They will lose access to their groups until you activate the account again.`,
      )
    ) {
      return;
    }
    setActionLoading(target.id);
    try {
      await apiClient.adminSuspendUser(target.id);
      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, status: 'inactive' } : u)),
      );
      setDetails((current) =>
        current && current.user.id === target.id
          ? { ...current, user: { ...current.user, status: 'inactive' } }
          : current,
      );
      showToast({ variant: 'success', title: 'User suspended' });
    } catch {
      showToast({ variant: 'error', title: 'Failed to suspend user' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleActivate = async (target: User) => {
    if (isProtected(target) || actionLoading) return;
    setActionLoading(target.id);
    try {
      await apiClient.adminActivateUser(target.id);
      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, status: 'active' } : u)),
      );
      setDetails((current) =>
        current && current.user.id === target.id
          ? { ...current, user: { ...current.user, status: 'active' } }
          : current,
      );
      showToast({ variant: 'success', title: 'User activated' });
    } catch {
      showToast({ variant: 'error', title: 'Failed to activate user' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleResetPassword = async (userId: string, password: string) => {
    if (resetLoading) return;
    setResetLoading(true);
    try {
      await apiClient.adminResetPassword(userId, password);
      setResetPasswordUserId(null);
      setResetPassword('');
      showToast({ variant: 'success', title: 'Password reset successful' });
    } catch {
      showToast({ variant: 'error', title: 'Failed to reset password' });
    } finally {
      setResetLoading(false);
    }
  };

  const closeResetModal = () => {
    if (resetLoading) return;
    setResetPasswordUserId(null);
    setResetPassword('');
  };

  const loadDetails = useCallback(async (userId: string) => {
    const requestId = detailsRequestId.current + 1;
    detailsRequestId.current = requestId;
    setDetailsLoading(true);
    setDetailsError(null);
    try {
      const result = await apiClient.adminGetUserDetail(userId);
      if (detailsRequestId.current !== requestId) return;
      setDetails(result);
    } catch (err) {
      if (detailsRequestId.current !== requestId) return;
      setDetails(null);
      setDetailsError(err instanceof Error ? err.message : 'Failed to load user details.');
    } finally {
      if (detailsRequestId.current === requestId) {
        setDetailsLoading(false);
      }
    }
  }, []);

  const openDetails = (target: User) => {
    setDetailsUser(target);
    setDetails(null);
    setDetailsError(null);
    loadDetails(target.id);
  };

  const closeDetails = () => {
    detailsRequestId.current += 1;
    setDetailsUser(null);
    setDetails(null);
    setDetailsError(null);
    setDetailsLoading(false);
  };

  const resetPasswordTarget = resetPasswordUserId
    ? users.find((u) => u.id === resetPasswordUserId) ?? null
    : null;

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
          title="Could not load users"
          description={loadError}
          actionLabel="Retry"
          onAction={fetchUsers}
        />
      )}

      <PageHeading
        title="User Management"
        subtitle={`Manage all ${users.length} users. ${counts.active} active, ${counts.suspended} suspended.`}
      />

      {/* Search, filters and sorting */}
      <Card interactive={false}>
        <CardContent className="p-3 sm:p-gutter-md space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search users"
                placeholder="Search by name or email…"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-11 sm:h-10 pl-10 pr-gutter-md rounded-xl border border-outline-variant bg-surface-container-lowest text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
            </div>
            <SelectMenu
              label="Sort users"
              sheetTitle="Sort users"
              value={sortBy}
              options={SORT_OPTIONS}
              onChange={(value) => setSortBy(value as SortKey)}
              className="sm:w-48"
            />
          </div>

          <div
            className="flex flex-nowrap items-center gap-1.5 overflow-x-auto hide-scrollbar -mx-3 px-3 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
            role="group"
            aria-label="Filter users"
          >
            {FILTERS.map((item) => {
              const active = filter === item.key;
              return (
                <motion.button
                  key={item.key}
                  type="button"
                  aria-pressed={active}
                  whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                  onClick={() => setFilter(item.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 min-h-11 sm:min-h-9 px-3 rounded-full text-label-md sm:text-label-sm font-label border transition-colors cursor-pointer ${
                    active
                      ? 'bg-mint text-on-mint border-transparent'
                      : 'bg-surface-container-lowest text-on-surface-variant border-outline-variant hover:text-on-surface hover:bg-surface-container-low'
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`inline-flex items-center justify-center min-w-4 px-1 rounded-full text-[10px] tabular-nums ${
                      active ? 'bg-white/45 text-on-mint' : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    {counts[item.key]}
                  </span>
                </motion.button>
              );
            })}
            <AnimatePresence initial={false}>
              {hasActiveFilters && (
                <motion.button
                  key="clear-filters"
                  type="button"
                  onClick={clearFilters}
                  initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                  transition={reducedMotion ? { duration: 0 } : { duration: 0.14, ease: 'easeOut' }}
                  className="inline-flex shrink-0 items-center gap-1 min-h-11 sm:min-h-9 px-2 rounded-full text-label-md sm:text-label-sm font-label text-on-surface-variant underline decoration-outline hover:text-on-surface cursor-pointer"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  Clear filters
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <p className="text-body-xs text-on-surface-variant" aria-live="polite">
            Showing {filteredUsers.length} of {users.length}{' '}
            {users.length === 1 ? 'user' : 'users'}
          </p>
        </CardContent>
      </Card>

      {filteredUsers.length > 0 ? (
        <Card interactive={false}>
          <CardContent className="p-0">
            <StaggerGroup
              respectReducedMotion
              className="divide-y divide-outline-variant/60"
            >
              {filteredUsers.map((u) => {
                const protectedAccount = isProtected(u);
                const isSuperAdmin = u.role === 'super_admin';
                const isBusy = actionLoading === u.id;
                return (
                  <motion.div
                    key={u.id}
                    layout={reducedMotion ? false : 'position'}
                    variants={listItemVariants}
                    transition={reducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                  >
                    <div className="flex flex-col gap-2.5 px-3 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-4 sm:py-3 min-w-0 hover:bg-surface-container-low/60 transition-colors">
                      <div className="flex items-start gap-3 min-w-0 flex-1 sm:items-center">
                        <Avatar name={u.name} src={u.avatar || u.avatarUrl} size="md" />
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p
                              className="text-body-md font-medium text-on-surface leading-snug break-words [overflow-wrap:anywhere] min-w-0"
                              title={u.name}
                            >
                              {u.name}
                            </p>
                            {u.id === user?.id && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-label-xs font-label bg-mint text-on-mint whitespace-nowrap">
                                You
                              </span>
                            )}
                            {isSuperAdmin && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full border border-warning/30 text-label-xs font-label bg-warning-container text-on-warning-container whitespace-nowrap">
                                <Shield className="h-3 w-3 mr-1" aria-hidden="true" />
                                Super Admin
                              </span>
                            )}
                          </div>
                          <p
                            className="text-body-xs text-on-surface-variant leading-snug break-all [overflow-wrap:anywhere] mt-0.5"
                            title={u.email}
                          >
                            {u.email}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5">
                            <StatusPill status={u.status} />
                            <span
                              className="text-body-xs text-on-surface-variant"
                              title={formatShortDate(u.createdAt)}
                            >
                              Joined {formatRelativeDate(u.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end sm:shrink-0">
                        <Button
                          variant="tertiary"
                          size="sm"
                          leftIcon={<Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => openDetails(u)}
                          aria-label={`View details for ${u.name}`}
                          title={`View details for ${u.name}`}
                        >
                          View details
                        </Button>
                        {protectedAccount ? (
                          <span className="inline-flex items-center gap-1 text-body-xs text-on-surface-variant">
                            <Shield className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                            Protected account
                          </span>
                        ) : (
                          <>
                            {u.status === 'active' ? (
                              <Button
                                variant="tertiary"
                                size="sm"
                                loading={isBusy}
                                disabled={isBusy || actionLoading !== null}
                                leftIcon={<UserX className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => handleSuspend(u)}
                                aria-label={`Suspend ${u.name}`}
                                title={`Suspend ${u.name}`}
                                className="max-sm:w-11 max-sm:px-0"
                              >
                                <span className="hidden sm:inline">Suspend</span>
                              </Button>
                            ) : (
                              <Button
                                variant="tertiary"
                                size="sm"
                                loading={isBusy}
                                disabled={isBusy || actionLoading !== null}
                                leftIcon={<UserCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                                onClick={() => handleActivate(u)}
                                aria-label={`Activate ${u.name}`}
                                title={`Activate ${u.name}`}
                                className="max-sm:w-11 max-sm:px-0"
                              >
                                <span className="hidden sm:inline">Activate</span>
                              </Button>
                            )}
                            <Button
                              variant="tertiary"
                              size="sm"
                              leftIcon={<Key className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() => {
                                setResetPasswordUserId(u.id);
                                setResetPassword('');
                              }}
                              disabled={resetLoading}
                              aria-label={`Reset password for ${u.name}`}
                              title={`Reset password for ${u.name}`}
                              className="max-sm:w-11 max-sm:px-0"
                            >
                              <span className="hidden sm:inline">Reset password</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </StaggerGroup>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            <EmptyState
              icon={<Search className="h-5 w-5 text-on-surface-variant" />}
              title="No users found"
              description={
                hasActiveFilters
                  ? 'Try adjusting your search or filters'
                  : 'No users in the system yet'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="tertiary" size="sm" onClick={clearFilters}>
                    Clear all filters
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      )}

      {/* Super Admin Protection (collapsible) */}
      <Card variant="outlined" interactive={false}>
        <CardContent className="p-0">
          <button
            type="button"
            onClick={() => setProtectionOpen((open) => !open)}
            aria-expanded={protectionOpen}
            aria-controls="super-admin-protection"
            className="w-full min-h-11 sm:min-h-0 flex items-center justify-between gap-3 px-3 sm:px-4 py-2.5 text-left cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Shield className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
              <span className="text-label-md font-label text-on-surface">
                Super Admin Protection
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 text-on-surface-variant shrink-0 transition-transform ${
                protectionOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
          <AnimatePresence initial={false}>
            {protectionOpen && (
              <motion.div
                key="protection-body"
                id="super-admin-protection"
                initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                transition={reducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
                className="overflow-hidden"
              >
                <p className="px-3 sm:px-4 pb-3 pl-9 text-body-sm text-on-surface-variant">
                  The Super Admin account (the application owner) cannot be suspended, deleted, or
                  have its role changed. This ensures there is always one permanent administrator
                  with full control.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </CardContent>
      </Card>

      {/* User Details Drawer */}
      <Modal
        open={detailsUser !== null}
        onClose={closeDetails}
        title="User Details"
        description="Account and activity overview"
        variant="drawer"
        footer={
          <Button variant="tertiary" size="sm" onClick={closeDetails} className="w-full sm:w-auto">
            Close
          </Button>
        }
      >
        {detailsUser && (
          <div className="space-y-5">
            <PastelPanel tone="mint" className="relative overflow-hidden p-4">
              <PastelDecoration tone="mint" />
              <div className="relative flex items-center gap-3.5 min-w-0">
              <Avatar
                name={detailsUser.name}
                src={detailsUser.avatar || detailsUser.avatarUrl}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-title-md font-title text-on-mint break-words [overflow-wrap:anywhere] min-w-0">
                    {detailsUser.name}
                  </p>
                  {detailsUser.id === user?.id && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-label-sm font-label bg-white/50 text-on-mint">
                      You
                    </span>
                  )}
                  {detailsUser.role === 'super_admin' && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-label-sm font-label bg-warning-container text-on-warning-container">
                      <Shield className="h-3 w-3 mr-1" aria-hidden="true" />
                      Super Admin
                    </span>
                  )}
                </div>
                <p className="text-body-sm text-on-mint/80 break-all [overflow-wrap:anywhere] mt-0.5">
                  {detailsUser.email}
                </p>
              </div>
              </div>
            </PastelPanel>

            {detailsError ? (
              <StateBanner
                variant="error"
                title="Could not load user details"
                description={detailsError}
                actionLabel="Retry"
                onAction={() => loadDetails(detailsUser.id)}
              />
            ) : detailsLoading || !details ? (
              <div className="space-y-2" aria-label="Loading user details">
                {[0, 1, 2, 3].map((row) => (
                  <div
                    key={row}
                    className="h-10 rounded-lg bg-surface-container-high/60 animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <>
                <div className="overflow-hidden rounded-xl border border-outline-variant/70 bg-surface-container-lowest">
                  <dl className="divide-y divide-outline-variant/60">
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="text-body-sm text-on-surface-variant">Account status</dt>
                      <dd>
                        <StatusPill status={details.user.status} />
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="text-body-sm text-on-surface-variant">Role</dt>
                      <dd className="text-body-sm font-medium text-on-surface">
                        {details.user.role === 'super_admin'
                          ? 'Super Admin'
                          : details.user.role === 'admin'
                            ? 'Admin'
                            : 'Member'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <dt className="inline-flex items-center gap-2 text-body-sm text-on-surface-variant">
                        <Calendar className="h-4 w-4" aria-hidden="true" />
                        Registered
                      </dt>
                      <dd className="text-body-sm text-on-surface tabular-nums">
                        {formatShortDate(details.user.createdAt)}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex items-start gap-3 rounded-xl border border-outline-variant/70 bg-surface-container-low p-3.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky text-on-sky">
                    <Clock className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-label-sm font-label text-on-surface-variant">Last activity</p>
                    {details.activity.lastActivity ? (
                      <>
                        <p className="mt-0.5 text-body-sm text-on-surface break-words [overflow-wrap:anywhere]">
                          {details.activity.lastActivity.action}
                          {details.activity.lastActivity.target
                            ? ` — ${details.activity.lastActivity.target}`
                            : ''}
                        </p>
                        <p className="mt-0.5 text-body-xs text-on-surface-variant">
                          {formatRelativeDate(details.activity.lastActivity.timestamp)}
                        </p>
                      </>
                    ) : (
                      <p className="mt-0.5 text-body-sm text-on-surface-variant">No recorded activity</p>
                    )}
                  </div>
                </div>

                <section aria-label="Groups joined">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="inline-flex items-center gap-1.5 text-label-md font-label text-on-surface">
                      <UsersIcon className="h-4 w-4 text-on-surface-variant" aria-hidden="true" />
                      Groups joined
                    </h3>
                    <span className="text-body-xs text-on-surface-variant tabular-nums">
                      {details.user.groupMembers.length}
                    </span>
                  </div>
                  {details.user.groupMembers.length > 0 ? (
                    <ul className="divide-y divide-outline-variant/60 overflow-hidden rounded-xl border border-outline-variant/70 bg-surface-container-lowest">
                      {details.user.groupMembers.map((member) => {
                        const isGroupAdmin = String(member.role).toLowerCase() === 'admin';
                        return (
                          <li
                            key={`${member.group.id}-${member.role}`}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 min-w-0"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky text-label-sm font-label text-on-sky"
                                aria-hidden="true"
                              >
                                {String(member.group.name || '?').trim().slice(0, 2).toUpperCase()}
                              </span>
                              <span className="text-body-sm font-medium text-on-surface truncate">
                                {member.group.name}
                              </span>
                            </span>
                            <span
                              className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-label-sm font-label ${
                                isGroupAdmin
                                  ? 'bg-sky text-on-sky'
                                  : 'bg-surface-container-high text-on-surface-variant'
                              }`}
                            >
                              {isGroupAdmin ? 'Group Admin' : 'Member'}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="rounded-xl border border-dashed border-outline-variant bg-surface-container-low px-3.5 py-3 text-body-sm text-on-surface-variant">
                      No active groups
                    </p>
                  )}
                </section>

                <section aria-label="Activity summary">
                  <h3 className="mb-2 text-label-md font-label text-on-surface">Activity</h3>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-outline-variant/70 bg-surface-container-lowest p-3 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-peach text-on-peach">
                          <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <p className="text-body-xs text-on-surface-variant min-w-0">Expenses created</p>
                      </div>
                      <p className="mt-2 text-title-lg font-title text-on-surface tabular-nums">
                        {details.activity.expensesCreated}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-variant/70 bg-surface-container-lowest p-3 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-mint text-on-mint">
                          <HandCoins className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <p className="text-body-xs text-on-surface-variant min-w-0">Expenses paid</p>
                      </div>
                      <p className="mt-2 text-title-lg font-title text-on-surface tabular-nums">
                        {details.activity.expensesPaid}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-variant/70 bg-surface-container-lowest p-3 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-warning-container text-on-warning-container">
                          <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <p className="text-body-xs text-on-surface-variant min-w-0">Settlements</p>
                      </div>
                      <p className="mt-2 text-title-lg font-title text-on-surface tabular-nums">
                        {details.activity.settlementsTotal}
                      </p>
                    </div>
                    <div className="rounded-xl border border-outline-variant/70 bg-surface-container-lowest p-3 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-success-container text-on-success-container">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <p className="text-body-xs text-on-surface-variant min-w-0">Completed</p>
                      </div>
                      <p className="mt-2 text-title-lg font-title text-on-surface tabular-nums">
                        {details.activity.settlementsCompleted}
                      </p>
                    </div>
                  </div>
                </section>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={resetPasswordUserId !== null}
        onClose={closeResetModal}
        title="Reset Password"
        description={
          resetPasswordTarget ? `Set a new password for ${resetPasswordTarget.name}` : undefined
        }
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={closeResetModal}
              disabled={resetLoading}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="reset-password-form"
              loading={resetLoading}
              disabled={resetLoading || !resetPassword || resetPassword.length < 8}
              className="w-full sm:w-auto"
            >
              Reset Password
            </Button>
          </>
        }
      >
        <form
          id="reset-password-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (resetPasswordUserId && resetPassword && !resetLoading) {
              handleResetPassword(resetPasswordUserId, resetPassword);
            }
          }}
          className="space-y-gutter-md"
        >
          <Input
            label="New Password"
            type="password"
            placeholder="Enter new password (min 8 characters)"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            hint={
              resetPassword.length > 0 && resetPassword.length < 8
                ? 'Use at least 8 characters.'
                : undefined
            }
            required
            autoFocus
            disabled={resetLoading}
          />
          <p className="text-body-xs text-on-surface-variant">
            The user will need to log in again with the new password.
          </p>
        </form>
      </Modal>
    </PageWrap>
  );
};
