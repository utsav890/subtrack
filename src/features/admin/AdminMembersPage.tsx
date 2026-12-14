import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { UserPlus, Search, Copy, Check, Trash2, Ban, CheckCircle2, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  apiClient,
  ApiError,
  type ApiGroupMember,
  type ApiInvitationSummary,
  type BackendGroupRole,
} from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/FormControls';
import { Avatar } from '../../components/ui/Avatar';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { Modal } from '../../components/ui/Modal';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatShortDate } from '../../utils/format';

function formatRoleLabel(role: BackendGroupRole): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'group_admin':
      return 'Admin';
    case 'viewer':
      return 'Viewer';
    default:
      return 'Member';
  }
}

export const AdminMembersPage: React.FC = () => {
  const { user, selectedGroup, groups } = useAuth();
  const { showToast } = useToast();

  const [members, setMembers] = useState<ApiGroupMember[]>([]);
  const [pendingInvites, setPendingInvites] = useState<ApiInvitationSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<BackendGroupRole>('member');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [inviteUrlsById, setInviteUrlsById] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);

  const [addDirectOpen, setAddDirectOpen] = useState(false);
  const [addDirectEmail, setAddDirectEmail] = useState('');
  const [addDirectRole, setAddDirectRole] = useState<BackendGroupRole>('member');
  const [addingDirect, setAddingDirect] = useState(false);
  const [addDirectError, setAddDirectError] = useState<string | null>(null);

  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const fetchMembers = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setMembers([]);
      setPendingInvites([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [memberList, invitesList] = await Promise.all([
        apiClient.listGroupMembers(selectedGroup.id),
        apiClient.listPendingInvitations(selectedGroup.id),
      ]);
      setMembers(memberList);
      setPendingInvites(invitesList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load group members.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, canManage]);

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  const handleRoleChange = async (member: ApiGroupMember, nextRole: BackendGroupRole) => {
    if (!selectedGroup || nextRole === member.role) return;
    setBusyId(member.membership_id);
    try {
      const updated = await apiClient.updateGroupMember(selectedGroup.id, member.membership_id, {
        role: nextRole,
      });
      setMembers((prev) =>
        prev.map((m) => (m.membership_id === updated.membership_id ? updated : m))
      );
      showToast({
        variant: 'success',
        title: `Updated ${member.display_name} to ${formatRoleLabel(nextRole)}`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof ApiError ? err.message : 'Unable to update member role.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = async (member: ApiGroupMember) => {
    if (!selectedGroup) return;
    const nextStatus = member.status === 'active' ? 'suspended' : 'active';
    setBusyId(member.membership_id);
    try {
      const updated = await apiClient.updateGroupMember(selectedGroup.id, member.membership_id, {
        status: nextStatus,
      });
      setMembers((prev) =>
        prev.map((m) => (m.membership_id === updated.membership_id ? updated : m))
      );
      showToast({
        variant: 'success',
        title:
          nextStatus === 'suspended'
            ? `${member.display_name} deactivated`
            : `${member.display_name} reactivated`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof ApiError ? err.message : 'Unable to update member status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (member: ApiGroupMember) => {
    if (!selectedGroup) return;
    setBusyId(member.membership_id);
    try {
      await apiClient.removeGroupMember(selectedGroup.id, member.membership_id);
      setMembers((prev) => prev.filter((m) => m.membership_id !== member.membership_id));
      showToast({ variant: 'success', title: `Removed ${member.display_name} from group` });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof ApiError ? err.message : 'Unable to remove member.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeInvite = async (inv: ApiInvitationSummary) => {
    if (!selectedGroup) return;
    setBusyId(inv.id);
    try {
      await apiClient.revokeInvitation(selectedGroup.id, inv.id);
      setPendingInvites((prev) => prev.filter((i) => i.id !== inv.id));
      showToast({ variant: 'success', title: `Revoked invitation for ${inv.email}` });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof ApiError ? err.message : 'Unable to revoke invitation.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleResendInvite = async (inv: ApiInvitationSummary) => {
    if (!selectedGroup) return;
    setBusyId(inv.id);
    try {
      const fresh = await apiClient.resendInvitation(selectedGroup.id, inv.id);
      const url = `${window.location.origin}/invitations/accept?token=${fresh.invite_token}`;
      setInviteUrlsById((prev) => ({ ...prev, [inv.id]: url }));
      setPendingInvites((prev) =>
        prev.map((i) => (i.id === inv.id ? { ...i, expires_at: fresh.expires_at } : i))
      );
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url).catch(() => undefined);
      }
      showToast({
        variant: 'success',
        title: `New invite link generated for ${inv.email}`,
        description: 'Copied to clipboard.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof ApiError ? err.message : 'Unable to resend invitation.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const filtered = useMemo(() => {
    if (!query.trim()) return members;
    const q = query.toLowerCase();
    return members.filter(
      (m) =>
        m.display_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
    );
  }, [members, query]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup) return;
    setInviteError(null);
    setInviting(true);
    try {
      const inv = await apiClient.createInvitation(selectedGroup.id, {
        email: inviteEmail.trim(),
        intended_role: inviteRole,
      });
      const url = `${window.location.origin}/invitations/accept?token=${inv.invite_token}`;
      setGeneratedUrl(url);
      setInviteUrlsById((prev) => ({ ...prev, [inv.id]: url }));
      showToast({
        variant: 'success',
        title: `Invitation created for ${inv.email}`,
        description: 'Share the one-time link so they can join the group.',
      });
      setInviteEmail('');
      await fetchMembers();
    } catch (err) {
      setInviteError(err instanceof ApiError ? err.message : 'Failed to create invitation.');
    } finally {
      setInviting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeading title="Members" />
        <LoadingSkeleton variant="table" rows={5} />
      </div>
    );
  }

  const now = Date.now();

  return (
    <div className="space-y-6">
      <PageHeading
        title="Members"
        description={
          selectedGroup
            ? `Group members and invitations for ${selectedGroup.name}.`
            : 'Select or create a group to manage members.'
        }
        actions={
          canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                leftIcon={<UserPlus className="h-4 w-4" />}
                onClick={() => {
                  setAddDirectError(null);
                  setAddDirectEmail('');
                  setAddDirectRole('member');
                  setAddDirectOpen(true);
                }}
              >
                Add registered user
              </Button>
              <Button
                leftIcon={<UserPlus className="h-4 w-4" />}
                onClick={() => {
                  setGeneratedUrl(null);
                  setInviteError(null);
                  setInviteOpen(true);
                }}
              >
                Invite member
              </Button>
            </div>
          )
        }
      />

      {selectedGroup && !canManage && (
        <StateBanner
          variant="warning"
          title="Administrator access required"
          description={`Your role in ${selectedGroup.name} is "${formatRoleLabel(
            selectedGroup.my_role
          )}". Only group admins can view member emails or manage group memberships.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load members"
          description={error}
          actionLabel="Retry"
          onAction={fetchMembers}
        />
      )}

      {groups.length === 0 ? (
        <EmptyState
          title="No groups yet"
          description="You are not a member of any group yet. Accept an invitation or create a group."
        />
      ) : canManage ? (
        <>
          <div className="max-w-xs relative">
            <Search className="h-4 w-4 text-[#59615B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Search name, email, role..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="No members match"
              description={
                query
                  ? `No members found for "${query}".`
                  : 'Invite your friends to join this group.'
              }
              action={
                query ? (
                  <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
                    Clear search
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ContentSection noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E8EBE7] bg-[#F6F7F5] text-xs font-medium text-[#59615B]">
                      <th className="py-2.5 px-2.5">Member</th>
                      <th className="py-2.5 px-2.5 hidden sm:table-cell">Email</th>
                      <th className="py-2.5 px-2.5">Role</th>
                      <th className="py-2.5 px-2.5">Status</th>
                      <th className="py-2.5 px-2.5 hidden xl:table-cell">Joined</th>
                      <th className="py-2.5 px-2.5 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EBE7] text-sm">
                    {filtered.map((m) => {
                      const isSelf = m.user_id === user?.id;
                      const isBusy = busyId === m.membership_id;
                      return (
                        <tr key={m.membership_id} className="hover:bg-[#F6F7F5]/60 transition-colors">
                          <td className="py-2.5 px-2.5">
                            <div className="flex items-center gap-2">
                              <Avatar
                                name={m.display_name}
                                size="sm"
                                tone={
                                  m.role === 'group_admin' || m.role === 'super_admin'
                                    ? 'accent'
                                    : 'default'
                                }
                              />
                              <div className="min-w-0">
                                <p className="font-medium text-[#202522] truncate">{m.display_name}</p>
                                <p className="text-xs text-[#59615B] sm:hidden truncate">{m.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 hidden sm:table-cell text-[#59615B] max-w-[170px] truncate" title={m.email}>
                            {m.email}
                          </td>
                          <td className="py-2.5 px-2.5 whitespace-nowrap">
                            {isSelf || m.role === 'super_admin' ? (
                              <span className="text-xs font-medium px-2 py-0.5 rounded bg-[#F6F7F5] border border-[#E8EBE7] text-[#202522]">
                                {formatRoleLabel(m.role)}
                              </span>
                            ) : (
                              <select
                                aria-label={`Role for ${m.display_name}`}
                                value={m.role}
                                disabled={isBusy}
                                onChange={(e) =>
                                  void handleRoleChange(m, e.target.value as BackendGroupRole)
                                }
                                className="h-7 rounded-md border border-[#E8EBE7] bg-white px-2 text-xs font-medium text-[#202522] focus:border-[#253D32] focus:outline-none"
                              >
                                <option value="group_admin">Admin</option>
                                <option value="member">Member</option>
                                <option value="viewer">Viewer</option>
                              </select>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5">
                            <StatusBadge
                              status={m.status === 'active' ? 'active' : 'inactive'}
                            />
                          </td>
                          <td className="py-2.5 px-2.5 hidden xl:table-cell text-xs text-[#59615B] whitespace-nowrap">
                            {formatShortDate(m.joined_at)}
                          </td>
                          <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                            {!isSelf && (
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="px-2"
                                  disabled={isBusy}
                                  onClick={() => void handleToggleStatus(m)}
                                  title={
                                    m.status === 'active' ? 'Deactivate member' : 'Reactivate member'
                                  }
                                >
                                  {m.status === 'active' ? (
                                    <>
                                      <Ban className="h-3.5 w-3.5" />
                                      Deactivate
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Activate
                                    </>
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  disabled={isBusy}
                                  aria-label={`Remove ${m.display_name}`}
                                  title={`Remove ${m.display_name}`}
                                  onClick={() => void handleRemoveMember(m)}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-[#D75C54]" />
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </ContentSection>
          )}

          {pendingInvites.length > 0 && (
            <ContentSection
              title="Pending invitations"
              description="Open invitation links for this group."
              noPadding
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E8EBE7] bg-[#F6F7F5] text-xs font-medium text-[#59615B]">
                      <th className="py-2.5 px-3">Email</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3 hidden sm:table-cell">Expires</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EBE7] text-sm">
                    {pendingInvites.map((inv) => {
                      const expired = new Date(inv.expires_at).getTime() <= now;
                      const sessionUrl = inviteUrlsById[inv.id];
                      return (
                        <tr key={inv.id} className="hover:bg-[#F6F7F5]/60">
                          <td className="py-2.5 px-3 font-medium text-[#202522]">{inv.email}</td>
                          <td className="py-2.5 px-3 text-xs text-[#202522] whitespace-nowrap">
                            {formatRoleLabel(inv.intended_role)}
                          </td>
                          <td className="py-2.5 px-3 hidden sm:table-cell text-xs text-[#59615B] whitespace-nowrap">
                            {formatShortDate(inv.expires_at)}
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge status={expired ? 'overdue' : 'pending'} />
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {sessionUrl && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="px-2"
                                  onClick={async () => {
                                    await navigator.clipboard?.writeText(sessionUrl);
                                    showToast({ variant: 'success', title: 'Invite link copied' });
                                  }}
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                  Copy link
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                className="px-2"
                                disabled={busyId === inv.id}
                                onClick={() => void handleResendInvite(inv)}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                Resend
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="px-2"
                                disabled={busyId === inv.id}
                                onClick={() => void handleRevokeInvite(inv)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-[#D75C54]" />
                                Revoke
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </ContentSection>
          )}
        </>
      ) : null}

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite member"
        description={`Create a one-time invitation link for ${selectedGroup?.name || 'this group'}.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Close
            </Button>
            <Button type="submit" form="invite-member-form" loading={inviting}>
              Create invitation
            </Button>
          </>
        }
      >
        <form id="invite-member-form" onSubmit={handleInvite} className="space-y-4">
          {inviteError && (
            <StateBanner variant="error" title="Invitation failed" description={inviteError} />
          )}

          <Input
            label="Invitee email"
            type="email"
            required
            placeholder="friend@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
          />

          <Select
            label="Role"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as BackendGroupRole)}
            options={[
              { value: 'member', label: 'Member' },
              { value: 'group_admin', label: 'Group admin' },
              { value: 'viewer', label: 'Viewer' },
            ]}
          />

          {generatedUrl && (
            <div className="rounded-lg border border-[#C8E2D0] bg-[#E6F1E9]/60 p-3 space-y-2">
              <p className="text-xs font-medium text-[#253D32]">
                One-time invitation link (email delivery deferred to a later phase):
              </p>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={generatedUrl}
                  className="flex-1 h-8 rounded border border-[#E8EBE7] bg-white px-2 text-xs text-[#202522]"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  leftIcon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  onClick={() => {
                    navigator.clipboard?.writeText(generatedUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>
          )}
        </form>
      </Modal>

      <Modal
        open={addDirectOpen}
        onClose={() => setAddDirectOpen(false)}
        title="Add registered user"
        description={`Add someone who already has a SubTrack account directly to ${selectedGroup?.name || 'this group'}.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddDirectOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-direct-member-form" loading={addingDirect}>
              Add to group
            </Button>
          </>
        }
      >
        <form
          id="add-direct-member-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedGroup) return;
            setAddDirectError(null);
            setAddingDirect(true);
            try {
              const added = await apiClient.addGroupMember(selectedGroup.id, {
                email: addDirectEmail.trim(),
                role: addDirectRole,
              });
              setMembers((prev) => [...prev.filter((m) => m.membership_id !== added.membership_id), added]);
              setAddDirectOpen(false);
              setAddDirectEmail('');
              showToast({
                variant: 'success',
                title: `${added.display_name} added to ${selectedGroup.name}`,
                description: 'The group is now visible in their SubTrack account.',
              });
            } catch (err) {
              setAddDirectError(
                err instanceof ApiError ? err.message : 'Unable to add user to group.'
              );
            } finally {
              setAddingDirect(false);
            }
          }}
          className="space-y-4"
        >
          {addDirectError && (
            <StateBanner
              variant="error"
              title="Could not add user"
              description={addDirectError}
              actionLabel="Create invite link instead"
              onAction={() => {
                setAddDirectOpen(false);
                setInviteEmail(addDirectEmail);
                setInviteRole(addDirectRole);
                setGeneratedUrl(null);
                setInviteError(null);
                setInviteOpen(true);
              }}
            />
          )}
          <Input
            label="User email"
            type="email"
            required
            placeholder="friend@example.com"
            value={addDirectEmail}
            onChange={(e) => setAddDirectEmail(e.target.value)}
            hint="They will immediately see this group after signing in or refreshing."
          />
          <Select
            label="Role"
            value={addDirectRole}
            onChange={(e) => setAddDirectRole(e.target.value as BackendGroupRole)}
            options={[
              { value: 'member', label: 'Member' },
              { value: 'group_admin', label: 'Group admin' },
              { value: 'viewer', label: 'Viewer' },
            ]}
          />
        </form>
      </Modal>
    </div>
  );
};
