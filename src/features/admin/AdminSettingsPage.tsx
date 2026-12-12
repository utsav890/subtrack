import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Download, QrCode, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  apiClient,
  ApiError,
  type ApiGroup,
  type ApiGroupMember,
  type ApiUpiSettings,
} from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea, Toggle } from '../../components/ui/FormControls';
import { Avatar } from '../../components/ui/Avatar';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';

const UpiSettingsForm: React.FC<{
  groupId: string;
  initial: ApiUpiSettings | null;
  onSaved: (next: ApiUpiSettings) => void;
}> = ({ groupId, initial, onSaved }) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [payeeName, setPayeeName] = useState(initial?.payee_name || '');
  const [upiId, setUpiId] = useState(initial?.upi_id || '');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(
    initial?.qr_code_data_url || null
  );
  const [autoQrUrl, setAutoQrUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const cleanedUpi = upiId.trim().toLowerCase();
    if (!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/.test(cleanedUpi)) {
      setAutoQrUrl(null);
      return;
    }
    let ignore = false;
    const link = `upi://pay?pa=${encodeURIComponent(cleanedUpi)}&pn=${encodeURIComponent(
      payeeName.trim() || 'Payee'
    )}&cu=INR`;
    QRCode.toDataURL(link, {
      width: 180,
      margin: 1,
      color: { dark: '#202522', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!ignore) setAutoQrUrl(url);
      })
      .catch(() => {
        if (!ignore) setAutoQrUrl(null);
      });
    return () => {
      ignore = true;
    };
  }, [upiId, payeeName]);

  const handleQrFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type)) {
      setError('Please upload a PNG, JPG, or WebP QR code image.');
      return;
    }
    if (file.size > 500 * 1024) {
      setError('QR code image must be smaller than 500 KB.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQrCodeDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const activeQrUrl = qrCodeDataUrl || autoQrUrl;

  const handleDownloadQr = () => {
    if (!activeQrUrl) return;
    const a = document.createElement('a');
    a.href = activeQrUrl;
    a.download = `${(payeeName.trim() || 'subtrack').toLowerCase().replace(/\s+/g, '-')}-upi-qr.png`;
    a.click();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const updated = await apiClient.updateUpiSettings(groupId, {
        payee_name: payeeName.trim(),
        upi_id: upiId.trim(),
        qr_code_data_url: qrCodeDataUrl,
      });
      onSaved(updated);
      showToast({
        variant: 'success',
        title: 'UPI payment details saved',
        description: `Members will pay ${updated.payee_name} (${updated.upi_id}).`,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save UPI settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <StateBanner variant="error" title="Could not save" description={error} />}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Payee display name"
          required
          placeholder="e.g. Sacha"
          value={payeeName}
          onChange={(e) => setPayeeName(e.target.value)}
        />
        <Input
          label="UPI ID (VPA)"
          required
          placeholder="e.g. sacha@okicici"
          value={upiId}
          onChange={(e) => setUpiId(e.target.value)}
          hint="Shown to group members for manual UPI transfers."
        />
      </div>

      <div className="rounded-xl border border-[#E8EBE7] bg-[#F6F7F5] p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="bg-white p-2 rounded-lg border border-[#E8EBE7] shrink-0 flex items-center justify-center h-28 w-28">
          {activeQrUrl ? (
            <img
              src={activeQrUrl}
              alt="Group payment QR code"
              className="h-24 w-24 object-contain"
            />
          ) : (
            <QrCode className="h-8 w-8 text-[#777F79]" />
          )}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <div>
            <p className="text-sm font-medium text-[#202522]">
              {qrCodeDataUrl ? 'Custom payment QR code' : 'Auto-generated UPI QR code'}
            </p>
            <p className="text-xs text-[#59615B] mt-0.5">
              {qrCodeDataUrl
                ? 'Members will see your uploaded QR image when paying obligations.'
                : 'Generated automatically from your UPI ID, or upload your own GPay/PhonePe/Paytm QR image (PNG/JPG/WebP, max 500 KB).'}
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleQrFileChange}
            aria-label="Upload custom payment QR code"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Upload className="h-3.5 w-3.5" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {qrCodeDataUrl ? 'Replace QR image' : 'Upload custom QR'}
            </Button>
            {qrCodeDataUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                onClick={() => setQrCodeDataUrl(null)}
              >
                Use auto-generated QR
              </Button>
            )}
            {activeQrUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Download className="h-3.5 w-3.5" />}
                onClick={handleDownloadQr}
              >
                Download QR
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Save UPI details
        </Button>
      </div>
    </form>
  );
};

const ROLE_CAPABILITIES: Array<{
  role: string;
  label: string;
  summary: string;
}> = [
  {
    role: 'super_admin',
    label: 'Super Admin',
    summary:
      'Full group administration, role management, billing cycles, manual-UPI verification, reminders, audit logs, and CSV exports.',
  },
  {
    role: 'group_admin',
    label: 'Group Admin',
    summary:
      'Operational management: subscriptions, billing generation, manual-UPI approvals/rejections, reminders, audit logs, and CSV exports.',
  },
  {
    role: 'member',
    label: 'Member',
    summary:
      'Read-only access to own assigned subscriptions, own billing obligations, own manual-UPI submissions/receipts, and own in-app notifications.',
  },
  {
    role: 'viewer',
    label: 'Viewer',
    summary:
      'Read-only group subscription summaries only. No access to individual member obligations, payment details, reminders, audit logs, or exports.',
  },
];

const GroupGeneralForm: React.FC<{
  group: ApiGroup;
  onUpdated: () => Promise<void>;
  onLeave: () => void;
  onDelete: () => void;
}> = ({ group, onUpdated, onLeave, onDelete }) => {
  const { showToast } = useToast();
  const [name, setName] = useState(group.name);
  const [currency, setCurrency] = useState(group.currency || 'INR');
  const [description, setDescription] = useState(group.description || '');
  const [allowMemberExpenses, setAllowMemberExpenses] = useState(
    group.allow_member_expenses ?? true
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiClient.updateGroup(group.id, {
        name: name.trim(),
        currency,
        description: description.trim() || null,
        allow_member_expenses: allowMemberExpenses,
      });
      await onUpdated();
      showToast({ variant: 'success', title: 'Group settings updated' });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update group.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {error && <StateBanner variant="error" title="Update failed" description={error} />}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="sm:col-span-2">
          <Input
            label="Group name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Select
          label="Currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          options={[
            { value: 'INR', label: 'INR (₹)' },
            { value: 'USD', label: 'USD ($)' },
            { value: 'EUR', label: 'EUR (€)' },
          ]}
        />
      </div>
      <Textarea
        label="Description (optional)"
        rows={2}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <Toggle
        checked={allowMemberExpenses}
        onChange={setAllowMemberExpenses}
        label="Allow members to log one-time expenses"
        description="Active group members can add one-time shared expenses from Member Home."
      />
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8EBE7]">
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onLeave}>
            Leave group
          </Button>
          <Button type="button" variant="destructive" size="sm" onClick={onDelete}>
            Delete group
          </Button>
        </div>
        <Button type="submit" loading={saving}>
          Save group settings
        </Button>
      </div>
    </form>
  );
};

export const AdminSettingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { selectedGroup, refreshGroups } = useAuth();
  const { showToast } = useToast();

  const [upi, setUpi] = useState<ApiUpiSettings | null>(null);
  const [members, setMembers] = useState<ApiGroupMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [groupMutating, setGroupMutating] = useState(false);

  const canManage =
    selectedGroup?.my_role === 'group_admin' || selectedGroup?.my_role === 'super_admin';

  const loadSettings = useCallback(async () => {
    if (!selectedGroup || !canManage) {
      setUpi(null);
      setMembers([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [upiData, memberData] = await Promise.all([
        apiClient.getUpiSettings(selectedGroup.id),
        apiClient.listGroupMembers(selectedGroup.id),
      ]);
      setUpi(upiData);
      setMembers(memberData);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load settings.');
    } finally {
      setLoading(false);
    }
  }, [selectedGroup, canManage]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  if (loading && !upi) {
    return (
      <div className="space-y-6">
        <PageHeading title="Settings" />
        <LoadingSkeleton variant="list" rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeading
        title="Settings"
        description={
          selectedGroup
            ? `Manual UPI collection details, role permissions, and member access for ${selectedGroup.name}.`
            : 'Configure group payment preferences and view role permissions.'
        }
      />

      {!canManage && selectedGroup && (
        <StateBanner
          variant="warning"
          title="Administrator access required"
          description={`Your role (${selectedGroup.my_role}) cannot configure group UPI payment settings or manage members.`}
        />
      )}

      {error && (
        <StateBanner
          variant="error"
          title="Could not load settings"
          description={error}
          actionLabel="Retry"
          onAction={() => void loadSettings()}
        />
      )}

      {canManage && selectedGroup && (
        <>
          <ContentSection
            title="Group settings"
            description="Rename your group, configure member expense permissions, or leave/delete the group."
          >
            <GroupGeneralForm
              key={`${selectedGroup.id}-${selectedGroup.updated_at}`}
              group={selectedGroup}
              onUpdated={async () => {
                await refreshGroups();
              }}
              onLeave={() => setLeaveOpen(true)}
              onDelete={() => setDeleteOpen(true)}
            />
          </ContentSection>

          <ContentSection
            title="Manual UPI payment details"
            description="Members see this payee name, UPI ID, and a generated QR code when settling obligations."
          >
            <UpiSettingsForm
              key={`${selectedGroup.id}-${upi?.updated_at || 'empty'}`}
              groupId={selectedGroup.id}
              initial={upi}
              onSaved={setUpi}
            />
          </ContentSection>
        </>
      )}

      <ContentSection
        title="Roles & permission matrix"
        description="Server-enforced capabilities across all group endpoints."
      >
        <div className="divide-y divide-[#E8EBE7]">
          {ROLE_CAPABILITIES.map((item) => (
            <div key={item.role} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#253D32]" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#202522]">{item.label}</span>
                </div>
                <p className="mt-0.5 text-xs text-[#59615B]">{item.summary}</p>
              </div>
            </div>
          ))}
        </div>
      </ContentSection>

      {canManage && selectedGroup && (
        <ContentSection
          title="Group members & roles"
          description="Active memberships and assigned roles in this group."
        >
          <div className="divide-y divide-[#E8EBE7]">
            {members.map((m) => (
              <div
                key={m.user_id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={m.display_name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#202522]">
                      {m.display_name}
                    </p>
                    <p className="truncate text-xs text-[#59615B]">{m.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="rounded bg-[#E6F1E9] px-2 py-0.5 text-xs font-medium text-[#253D32] whitespace-nowrap">
                    {m.role === 'super_admin'
                      ? 'Super Admin'
                      : m.role === 'group_admin'
                      ? 'Admin'
                      : m.role === 'viewer'
                      ? 'Viewer'
                      : 'Member'}
                  </span>
                  <StatusBadge status={m.status === 'suspended' ? 'inactive' : 'active'} />
                </div>
              </div>
            ))}
          </div>
        </ContentSection>
      )}

      <ConfirmDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title={`Leave ${selectedGroup?.name}?`}
        description="You will lose access to this group until invited again."
        confirmLabel="Leave group"
        loading={groupMutating}
        onConfirm={async () => {
          if (!selectedGroup) return;
          setGroupMutating(true);
          try {
            await apiClient.leaveGroup(selectedGroup.id);
            await refreshGroups();
            setLeaveOpen(false);
            showToast({ variant: 'info', title: `Left ${selectedGroup.name}` });
            navigate('/member/home');
          } catch (err) {
            showToast({
              variant: 'error',
              title: 'Cannot leave group',
              description: err instanceof ApiError ? err.message : 'Unable to leave group.',
            });
          } finally {
            setGroupMutating(false);
          }
        }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Delete ${selectedGroup?.name}?`}
        description="This permanently deletes the group, all subscriptions, billing history, and memberships. This cannot be undone."
        confirmLabel="Delete group"
        destructive
        loading={groupMutating}
        onConfirm={async () => {
          if (!selectedGroup) return;
          setGroupMutating(true);
          try {
            await apiClient.deleteGroup(selectedGroup.id);
            await refreshGroups();
            setDeleteOpen(false);
            showToast({ variant: 'success', title: `Deleted ${selectedGroup.name}` });
            navigate('/admin/overview');
          } catch (err) {
            showToast({
              variant: 'error',
              title: 'Delete failed',
              description: err instanceof ApiError ? err.message : 'Unable to delete group.',
            });
          } finally {
            setGroupMutating(false);
          }
        }}
      />
    </div>
  );
};
