import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion, type Variants } from 'framer-motion';
import { ChevronDown, ChevronRight, Clock, Plus, Search, SearchX, UsersRound, X } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { Avatar } from '../../components/ui/Avatar';
import { formatCurrency, formatRelativeDate, pluralize } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import { HoverCard } from '../../components/ui/Motion';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/FormControls';

interface MemberPreview {
  id?: string;
  name: string;
  avatarUrl?: string | null;
}

interface GroupSummary {
  group: {
    id: string;
    name: string;
    description?: string;
    updatedAt?: string;
    createdAt?: string;
    [key: string]: any;
  };
  memberCount: number;
  totalExpenses: number;
  myBalance: number;
  recentExpenses: any[];
  membersPreview?: MemberPreview[];
}

type SortKey = 'recent' | 'expenses' | 'members';

const ease = [0.22, 1, 0.36, 1] as const;

const containerVariants: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.055, delayChildren: 0.03 } },
};

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.32, ease } },
};

function lastActivityTime(summary: GroupSummary): number {
  let latest = 0;
  for (const expense of summary.recentExpenses || []) {
    const time = new Date(expense?.date ?? expense?.createdAt ?? '').getTime();
    if (Number.isFinite(time) && time > latest) latest = time;
  }
  return latest;
}

function payerNameOf(expense: any): string | null {
  const name =
    expense?.paidByName ??
    (expense?.paidBy && typeof expense.paidBy === 'object' ? expense.paidBy.name : null);
  return typeof name === 'string' && name.trim() ? name.trim() : null;
}

/**
 * Prefer the authoritative member preview from the server. If it is missing,
 * reuse names that are already present in the recent expense payload.
 */
function resolveMemberPreview(summary: GroupSummary): MemberPreview[] {
  if (Array.isArray(summary.membersPreview) && summary.membersPreview.length > 0) {
    return summary.membersPreview.filter((member) => member?.name?.trim());
  }
  const seen = new Set<string>();
  const list: MemberPreview[] = [];
  for (const expense of summary.recentExpenses || []) {
    for (const share of Array.isArray(expense?.shares) ? expense.shares : []) {
      const name = share?.member?.name;
      if (typeof name === 'string' && name.trim() && !seen.has(name)) {
        seen.add(name);
        list.push({ name: name.trim() });
      }
    }
    const payer = payerNameOf(expense);
    if (payer && !seen.has(payer)) {
      seen.add(payer);
      list.push({ name: payer });
    }
  }
  return list.slice(0, 5);
}

function balanceState(balance: number) {
  if (balance > 0) {
    return {
      label: 'You are owed',
      amountPrefix: '+',
      badgeClass: 'bg-success-container/70 text-success',
      valueClass: 'text-success',
    };
  }
  if (balance < 0) {
    return {
      label: 'You owe',
      amountPrefix: '',
      badgeClass: 'bg-danger-container/70 text-danger',
      valueClass: 'text-danger',
    };
  }
  return {
    label: 'Settled',
    amountPrefix: '',
    badgeClass: 'bg-surface-container-high text-on-surface-variant',
    valueClass: 'text-on-surface',
  };
}

/**
 * Balance value from the authoritative server calculation. It animates only
 * when the value actually changes after the first render.
 */
const AnimatedBalance: React.FC<{ value: number; className?: string }> = ({ value, className }) => {
  const prefersReducedMotion = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;
  const [display, setDisplay] = useState(safeValue);
  const previousRef = useRef(safeValue);

  useEffect(() => {
    const from = previousRef.current;
    previousRef.current = safeValue;
    if (from === safeValue) return;
    if (prefersReducedMotion) {
      setDisplay(safeValue);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const duration = 450;
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(from + (safeValue - from) * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        setDisplay(safeValue);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [safeValue, prefersReducedMotion]);

  return (
    <span className={className}>{formatCurrency(Math.abs(Math.round(display * 100) / 100))}</span>
  );
};

export const MemberGroupsPage: React.FC = () => {
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();
  const reducedMotion = Boolean(prefersReducedMotion);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');

  useEffect(() => {
    const fetchGroups = async () => {
      try {
        setLoading(true);
        const dashboard = await apiClient.getDashboardData();
        setGroups(dashboard.groups as GroupSummary[]);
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
    if (creating || !newGroupName.trim()) return;
    setCreating(true);
    try {
      await apiClient.createGroup({ name: newGroupName.trim(), description: newGroupDesc.trim() });
      setShowCreateDialog(false);
      setNewGroupName('');
      setNewGroupDesc('');
      const dashboard = await apiClient.getDashboardData();
      setGroups(dashboard.groups as GroupSummary[]);
    } catch (err) {
      showToast({ variant: 'error', title: 'Failed to create group' });
    } finally {
      setCreating(false);
    }
  };

  const visibleGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = query
      ? groups.filter((summary) => summary.group.name.toLowerCase().includes(query))
      : groups;

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sort === 'expenses') {
        return (
          Number(b.totalExpenses ?? 0) - Number(a.totalExpenses ?? 0) ||
          a.group.name.localeCompare(b.group.name)
        );
      }
      if (sort === 'members') {
        return (
          Number(b.memberCount ?? 0) - Number(a.memberCount ?? 0) ||
          a.group.name.localeCompare(b.group.name)
        );
      }
      return (
        lastActivityTime(b) - lastActivityTime(a) ||
        a.group.name.localeCompare(b.group.name)
      );
    });
    return sorted;
  }, [groups, search, sort]);

  const isSearching = search.trim().length > 0;

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto">
        <LoadingSkeleton variant="overview" />
      </div>
    );
  }

  return (
    <div className="space-y-gutter-lg min-w-0">
      <PageHeading
        title="Groups"
        subtitle="All your expense groups"
        actions={
          <Button
            className="w-full sm:w-auto"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => setShowCreateDialog(true)}
          >
            Create Group
          </Button>
        }
      />

      {groups.length > 0 ? (
        <>
          {/* Search and sort controls */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search groups by name"
                placeholder="Search groups"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full min-h-11 sm:min-h-0 sm:h-9 pl-9 pr-10 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface placeholder:text-on-surface-variant/70 outline-none transition-[border-color,box-shadow] duration-200 focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search text"
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 rounded-md text-on-surface-variant transition-colors hover:text-on-surface"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="relative shrink-0">
              <select
                aria-label="Sort groups"
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                className="w-full sm:w-44 min-h-11 sm:min-h-0 sm:h-9 appearance-none rounded-lg border border-outline-variant bg-surface-container-lowest pl-3 pr-8 text-sm text-on-surface outline-none transition-[border-color,box-shadow] duration-200 focus:border-primary focus:ring-2 focus:ring-primary/15 cursor-pointer"
              >
                <option value="recent">Sort: Recent activity</option>
                <option value="expenses">Sort: Total expenses</option>
                <option value="members">Sort: Member count</option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant"
                aria-hidden="true"
              />
            </div>
          </div>

          {isSearching && (
            <p className="text-body-xs text-on-surface-variant" role="status" aria-live="polite">
              {visibleGroups.length} of {groups.length} {pluralize(groups.length, 'group')}
            </p>
          )}

          {visibleGroups.length > 0 ? (
            <motion.div
              variants={containerVariants}
              initial={reducedMotion ? false : 'hidden'}
              animate="visible"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md"
            >
              <AnimatePresence>
                {visibleGroups.map((summary) => {
                  const { group, memberCount, totalExpenses, myBalance, recentExpenses } = summary;
                  const balance = balanceState(Number(myBalance ?? 0));
                  const preview = resolveMemberPreview(summary);
                  const shownAvatars = preview.slice(0, 4);
                  const extraMembers = Math.max(0, Number(memberCount ?? 0) - shownAvatars.length);
                  return (
                    <motion.div
                      key={group.id}
                      layout={!reducedMotion}
                      variants={cardVariants}
                      exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}
                      transition={reducedMotion ? undefined : { layout: { duration: 0.28, ease } }}
                      className="h-full min-w-0"
                    >
                      <HoverCard className="h-full">
                        <Link
                          to={`/member/groups/${group.id}`}
                          aria-label={`Open ${group.name} group details`}
                          className="block h-full min-w-0"
                        >
                          <Card interactive className="h-full min-w-0">
                            <CardContent className="p-gutter-md sm:p-gutter-lg h-full flex flex-col gap-gutter-sm min-w-0">
                              {/* Group name and balance status */}
                              <div className="flex items-start justify-between gap-2 min-w-0">
                                <div className="min-w-0 flex-1">
                                  <h3 className="text-title-md font-title text-on-surface truncate">
                                    {group.name}
                                  </h3>
                                  {group.description && (
                                    <p className="text-body-sm text-on-surface-variant mt-0.5 truncate">
                                      {group.description}
                                    </p>
                                  )}
                                </div>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-label shrink-0 ${balance.badgeClass}`}
                                >
                                  {balance.label}
                                </span>
                              </div>

                              {/* Members */}
                              <div className="flex items-center justify-between gap-3 min-w-0">
                                <div className="flex items-center gap-2 min-w-0">
                                  {shownAvatars.length > 0 && (
                                    <div className="flex -space-x-1.5 shrink-0">
                                      {shownAvatars.map((member, index) => (
                                        <Avatar
                                          key={member.id ?? `${member.name}-${index}`}
                                          name={member.name}
                                          src={member.avatarUrl}
                                          size="sm"
                                          className="ring-2 ring-surface-container-lowest"
                                        />
                                      ))}
                                      {extraMembers > 0 && (
                                        <span
                                          className="h-7 w-7 rounded-full inline-flex items-center justify-center text-[11px] font-medium bg-surface-container-high text-on-surface-variant border border-outline-variant ring-2 ring-surface-container-lowest"
                                          aria-label={`${extraMembers} more ${pluralize(extraMembers, 'member')}`}
                                        >
                                          +{extraMembers}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  <span className="text-body-sm text-on-surface-variant whitespace-nowrap">
                                    {memberCount} {pluralize(memberCount, 'member')}
                                  </span>
                                </div>
                                <ChevronRight
                                  className="h-4 w-4 text-on-surface-variant shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                                  aria-hidden="true"
                                />
                              </div>

                              {/* Totals and authoritative balance */}
                              <div className="grid grid-cols-2 gap-2 rounded-lg bg-surface-container-low/60 p-2.5 min-w-0">
                                <div className="min-w-0">
                                  <p className="text-label-sm font-label text-on-surface-variant">
                                    Total expenses
                                  </p>
                                  <p className="text-body-md font-medium text-on-surface money tabular-nums truncate">
                                    {formatCurrency(Number(totalExpenses ?? 0))}
                                  </p>
                                </div>
                                <div className="min-w-0 text-right">
                                  <p className="text-label-sm font-label text-on-surface-variant">
                                    Your balance
                                  </p>
                                  <p
                                    className={`text-body-md font-medium money tabular-nums truncate ${balance.valueClass}`}
                                  >
                                    {balance.amountPrefix}
                                    <AnimatedBalance value={Number(myBalance ?? 0)} />
                                  </p>
                                </div>
                              </div>

                              {/* Recent activity preview */}
                              <div className="pt-gutter-sm border-t border-outline-variant min-w-0">
                                <p className="text-label-sm font-label text-on-surface-variant mb-1.5">
                                  Recent activity
                                </p>
                                {recentExpenses && recentExpenses.length > 0 ? (
                                  <ul className="space-y-1.5">
                                    {recentExpenses.slice(0, 2).map((expense, index) => {
                                      const payer = payerNameOf(expense);
                                      const dateLabel = expense?.date
                                        ? formatRelativeDate(expense.date)
                                        : null;
                                      const meta = [payer ? `Paid by ${payer}` : null, dateLabel]
                                        .filter(Boolean)
                                        .join(' • ');
                                      return (
                                        <li
                                          key={expense.id ?? `${group.id}-expense-${index}`}
                                          className="flex items-start justify-between gap-2 text-body-sm min-w-0"
                                        >
                                          <span className="min-w-0">
                                            <span className="block text-on-surface truncate">
                                              {expense.title || 'Expense'}
                                            </span>
                                            {meta && (
                                              <span className="block text-body-xs text-on-surface-variant truncate">
                                                {meta}
                                              </span>
                                            )}
                                          </span>
                                          <span className="font-medium text-on-surface money tabular-nums shrink-0">
                                            {formatCurrency(Number(expense.amount ?? 0))}
                                          </span>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                ) : (
                                  <p className="inline-flex items-center gap-1.5 text-body-xs text-on-surface-variant">
                                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    No recent activity yet.
                                  </p>
                                )}
                              </div>
                            </CardContent>
                          </Card>
                        </Link>
                      </HoverCard>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          ) : (
            <Card>
              <CardContent className="py-gutter-xl">
                <EmptyState
                  icon={<SearchX className="h-5 w-5 text-on-surface-variant" />}
                  title="No groups found"
                  description={`No groups match "${search.trim()}". Try a different name.`}
                  action={
                    <Button variant="tertiary" size="sm" onClick={() => setSearch('')}>
                      Clear search
                    </Button>
                  }
                />
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        <Card>
          <CardContent className="py-gutter-xl text-center">
            <EmptyState
              icon={<UsersRound className="h-5 w-5 text-on-surface-variant" />}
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

      {/* Create Group Dialog (existing workflow and validation preserved) */}
      <Modal
        open={showCreateDialog}
        onClose={() => setShowCreateDialog(false)}
        title="Create Group"
        description="Give your group a name. You can add members after you create it."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateDialog(false)} className="w-full sm:w-auto">
              Cancel
            </Button>
            <Button type="submit" form="create-group-form" loading={creating} className="w-full sm:w-auto">
              Create Group
            </Button>
          </>
        }
      >
        <form id="create-group-form" onSubmit={handleCreateGroup} className="space-y-gutter-md">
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
