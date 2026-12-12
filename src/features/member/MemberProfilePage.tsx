import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Download, QrCode, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiClient, ApiError, type ApiUser } from '../../services/apiClient';
import { PageHeading } from '../../components/layout/PageHeading';
import { ContentSection } from '../../components/layout/ContentSection';
import { Avatar } from '../../components/ui/Avatar';
import { Input, Toggle } from '../../components/ui/FormControls';
import { Button } from '../../components/ui/Button';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';

const ProfileForm: React.FC<{
  user: ApiUser;
  onUpdated: (next: ApiUser) => void;
}> = ({ user, onUpdated }) => {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [displayName, setDisplayName] = useState(user.display_name);
  const [phone, setPhone] = useState(user.phone || '');
  const [upiId, setUpiId] = useState(user.upi_id || '');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(
    user.upi_qr_code_data_url || null
  );
  const [autoQrUrl, setAutoQrUrl] = useState<string | null>(null);
  const [inAppReminders, setInAppReminders] = useState(
    user.in_app_reminders_enabled ?? true
  );
  const [paymentUpdates, setPaymentUpdates] = useState(
    user.payment_updates_enabled ?? true
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const cleanedUpi = upiId.trim().toLowerCase();
    if (!/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/.test(cleanedUpi)) {
      setAutoQrUrl(null);
      return;
    }
    let ignore = false;
    const link = `upi://pay?pa=${encodeURIComponent(cleanedUpi)}&pn=${encodeURIComponent(
      displayName.trim() || 'Member'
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
  }, [upiId, displayName]);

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
    a.download = `${(displayName.trim() || 'member').toLowerCase().replace(/\s+/g, '-')}-upi-qr.png`;
    a.click();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const updated = await apiClient.updateProfile({
        display_name: displayName.trim(),
        phone: phone.trim() || null,
        upi_id: upiId.trim() || null,
        upi_qr_code_data_url: qrCodeDataUrl,
        in_app_reminders_enabled: inAppReminders,
        payment_updates_enabled: paymentUpdates,
      });
      onUpdated(updated);
      showToast({
        variant: 'success',
        title: 'Preferences saved',
        description: 'Your profile and notification settings have been updated.',
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to save profile preferences.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="pt-5 space-y-4">
      {error && (
        <StateBanner variant="error" title="Could not save profile" description={error} />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Name"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <Input
          label="Phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+91 98765 43210"
        />
      </div>
      <Input
        label="Preferred UPI ID"
        value={upiId}
        onChange={(e) => setUpiId(e.target.value)}
        placeholder="name@okicici"
        hint="Used when group members pay you back for shared expenses you paid upfront."
      />

      <div className="rounded-xl border border-[#E8EBE7] bg-[#F6F7F5] p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="bg-white p-2 rounded-lg border border-[#E8EBE7] shrink-0 flex items-center justify-center h-28 w-28">
          {activeQrUrl ? (
            <img
              src={activeQrUrl}
              alt="Personal payment QR code"
              className="h-24 w-24 object-contain"
            />
          ) : (
            <QrCode className="h-8 w-8 text-[#777F79]" />
          )}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <div>
            <p className="text-sm font-medium text-[#202522]">
              {qrCodeDataUrl ? 'Custom payment QR code' : 'Personal UPI QR code'}
            </p>
            <p className="text-xs text-[#59615B] mt-0.5">
              {qrCodeDataUrl
                ? 'Members paying your shared expenses will see your uploaded QR image.'
                : 'Enter a UPI ID above for an auto-generated QR, or upload your own GPay/PhonePe/Paytm QR (PNG/JPG/WebP, max 500 KB).'}
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleQrFileChange}
            aria-label="Upload personal payment QR code"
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

      <div className="pt-3 border-t border-[#E8EBE7] space-y-3">
        <Toggle
          checked={inAppReminders}
          onChange={setInAppReminders}
          label="In-app due reminders"
          description="Show upcoming payment alerts inside SubTrack."
        />
        <Toggle
          checked={paymentUpdates}
          onChange={setPaymentUpdates}
          label="Payment verification alerts"
          description="Show in-app updates when an admin approves or rejects a payment."
        />
      </div>

      <div className="pt-2 flex justify-end">
        <Button type="submit" loading={saving}>
          Save preferences
        </Button>
      </div>
    </form>
  );
};

const ChangePasswordForm: React.FC = () => {
  const { showToast } = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast({ variant: 'success', title: 'Password updated successfully' });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <StateBanner variant="error" title="Password update failed" description={error} />
      )}
      <Input
        label="Current password"
        type="password"
        autoComplete="current-password"
        required
        placeholder="••••••••"
        value={currentPassword}
        onChange={(e) => setCurrentPassword(e.target.value)}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          hint="At least 8 characters."
          placeholder="••••••••"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
        <Input
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          required
          placeholder="••••••••"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" loading={saving}>
          Update password
        </Button>
      </div>
    </form>
  );
};

export const MemberProfilePage: React.FC = () => {
  const { user, isInitializing, updateCurrentUser } = useAuth();

  if (isInitializing || !user) {
    return (
      <div className="space-y-6">
        <PageHeading title="Profile" />
        <LoadingSkeleton variant="list" rows={3} />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <PageHeading
        title="Profile"
        description="Your contact details, reminder preferences, and account security."
      />

      <ContentSection>
        <div className="flex items-center gap-4 pb-5 border-b border-[#E8EBE7]">
          <Avatar name={user.display_name} size="lg" tone="accent" />
          <div>
            <h2 className="text-base font-semibold text-[#202522] font-display">
              {user.display_name}
            </h2>
            <p className="text-xs text-[#59615B]">{user.email}</p>
          </div>
        </div>

        <ProfileForm
          key={`${user.id}-${user.display_name}-${user.phone || ''}-${user.upi_id || ''}`}
          user={user}
          onUpdated={updateCurrentUser}
        />
      </ContentSection>

      <ContentSection
        title="Change password"
        description="Update your account password without signing out."
      >
        <ChangePasswordForm />
      </ContentSection>
    </div>
  );
};
