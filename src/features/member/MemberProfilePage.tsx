import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { PageWrap } from '../../components/ui/Motion';
import { Button } from '../../components/ui/Button';
import { Avatar, AVATAR_PRESETS } from '../../components/ui/Avatar';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Input, Checkbox } from '../../components/ui/FormControls';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { Modal } from '../../components/ui/Modal';
import { APP_VERSION, APP_NAME } from '../../lib/appVersion';
import {
  Settings,
  LogOut,
  Bell,
  Shield,
  Sun,
  Download,
  QrCode,
  Trash2,
  Upload,
  Copy,
  Check,
  Smartphone,
  Moon,
  Monitor,
  AlertTriangle,
} from 'lucide-react';
import { apiClient, type NotificationPreferences } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import {
  getPwaInstallState,
  promptPwaInstall,
  subscribeToPwaInstall,
} from '../../services/pwaInstall';
import { AvatarCropDialog } from './profile/AvatarCropDialog';
import { loadImageFromFile, validateImageFile } from './profile/avatarCrop';

interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

type ThemeChoice = 'light' | 'dark' | 'system';
type BrowserPermission = 'granted' | 'denied' | 'default' | 'unsupported';
type PreferenceKey = keyof NotificationPreferences;

const UPI_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export function validateUpiId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/\s/.test(trimmed)) return 'UPI ID cannot contain spaces.';
  if (!UPI_PATTERN.test(trimmed)) return 'Enter a UPI ID like name@okicici.';
  return null;
}

function getBrowserNotificationPermission(): BrowserPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  const permission = window.Notification.permission;
  if (permission === 'granted' || permission === 'denied') return permission;
  return 'default';
}

const PERMISSION_LABEL: Record<BrowserPermission, string> = {
  granted: 'Allowed',
  denied: 'Blocked in browser settings',
  default: 'Not enabled yet',
  unsupported: 'Not supported in this browser',
};

const THEME_OPTIONS: Array<{
  value: ThemeChoice;
  label: string;
  description: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { value: 'light', label: 'Light', description: 'Bright neutral interface', Icon: Sun },
  { value: 'dark', label: 'Dark', description: 'Low-light neutral interface', Icon: Moon },
  { value: 'system', label: 'System', description: 'Follows your device setting', Icon: Monitor },
];

const PREFERENCE_ROWS: Array<{
  key: PreferenceKey;
  label: string;
  description: string;
}> = [
  {
    key: 'pushNotifications',
    label: 'Push notifications',
    description: 'Get notified about new expenses and settlements',
  },
  {
    key: 'weeklyEmailSummaries',
    label: 'Weekly email summaries',
    description: 'Weekly summary of your balances',
  },
  {
    key: 'settlementReminders',
    label: 'Settlement reminders',
    description: 'Remind me when someone owes me money',
  },
];

export const MemberProfilePage: React.FC = () => {
  const { user, logout, updateThemePreference, updateCurrentUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // Account settings
  const [formData, setFormData] = useState({ name: '', email: '' });
  const [nameTouched, setNameTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountSuccess, setAccountSuccess] = useState<string | null>(null);

  // Avatar
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarProgress, setAvatarProgress] = useState<number | null>(null);
  const [cropImage, setCropImage] = useState<HTMLImageElement | null>(null);

  // Theme
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);

  // Install
  const [installing, setInstalling] = useState(false);
  const [installMessage, setInstallMessage] = useState<string | null>(null);
  const installState = useSyncExternalStore(
    subscribeToPwaInstall,
    getPwaInstallState,
    getPwaInstallState,
  );

  // Payment details
  const [paymentProfile, setPaymentProfile] = useState({ upiHandle: '', qrCodeUrl: '' });
  const [savedUpiHandle, setSavedUpiHandle] = useState('');
  const [loadingPaymentProfile, setLoadingPaymentProfile] = useState(true);
  const [savingPaymentProfile, setSavingPaymentProfile] = useState(false);
  const [upiTouched, setUpiTouched] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [uploadingQrCode, setUploadingQrCode] = useState(false);
  const [qrProgress, setQrProgress] = useState<number | null>(null);
  const [removingQrCode, setRemovingQrCode] = useState(false);
  const [paymentProfileError, setPaymentProfileError] = useState<string | null>(null);
  const [paymentProfileSuccess, setPaymentProfileSuccess] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);

  // Notifications
  const [preferences, setPreferences] = useState<NotificationPreferences>({
    pushNotifications: true,
    weeklyEmailSummaries: false,
    settlementReminders: true,
  });
  const [loadingPreferences, setLoadingPreferences] = useState(true);
  const [savingPreference, setSavingPreference] = useState<PreferenceKey | null>(null);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [notificationSaved, setNotificationSaved] = useState(false);
  const [pushPermission, setPushPermission] = useState<BrowserPermission>('unsupported');

  // Dialogs
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (user) {
      setProfile(user);
      setFormData({ name: user.name, email: user.email });
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    apiClient
      .getMyPaymentProfile()
      .then(({ profile: payment }) => {
        if (!active) return;
        setPaymentProfile({
          upiHandle: payment.upiHandle || '',
          qrCodeUrl: payment.qrCodeUrl || '',
        });
        setSavedUpiHandle(payment.upiHandle || '');
      })
      .catch((err) => {
        if (active) {
          setPaymentProfileError(
            err instanceof Error ? err.message : 'Failed to load payment details.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingPaymentProfile(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setPushPermission(getBrowserNotificationPermission());
    apiClient
      .getMyNotificationPreferences()
      .then(({ preferences: loaded }) => {
        if (active && loaded) setPreferences((prev) => ({ ...prev, ...loaded }));
      })
      .catch((err) => {
        if (active) {
          setNotificationError(
            err instanceof Error ? err.message : 'Failed to load notification preferences.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingPreferences(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );

  // Account settings derived state
  const savedName = profile?.name ?? '';
  const trimmedName = formData.name.trim();
  const nameValidation = !trimmedName
    ? 'Display name is required.'
    : trimmedName.length > 100
      ? 'Display name must be 100 characters or fewer.'
      : null;
  const nameDirty = trimmedName !== savedName;
  const showNameError = nameTouched && Boolean(nameValidation);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameTouched(true);
    if (saving || !nameDirty || nameValidation) return;
    setSaving(true);
    setAccountError(null);
    setAccountSuccess(null);
    try {
      const result = await apiClient.updateProfile({ name: trimmedName });
      setProfile((current) => (current ? { ...current, ...result.user } : current));
      updateCurrentUser({ ...(user as any), ...result.user });
      setFormData({ name: result.user.name, email: result.user.email });
      setAccountSuccess('Profile updated successfully.');
      showToast({ variant: 'success', title: 'Profile updated' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update profile';
      setAccountError(message);
      showToast({ variant: 'error', title: 'Failed to update profile', description: message });
    } finally {
      setSaving(false);
    }
  };

  // Payment profile derived state
  const upiValidation = validateUpiId(paymentProfile.upiHandle);
  const showUpiError = upiTouched && Boolean(upiValidation);
  const upiDirty = paymentProfile.upiHandle.trim() !== savedUpiHandle.trim();
  const canCopyUpi = Boolean(paymentProfile.upiHandle.trim()) && !upiValidation;

  const handleSavePaymentProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpiTouched(true);
    if (savingPaymentProfile || !upiDirty || upiValidation) return;
    setSavingPaymentProfile(true);
    setPaymentProfileError(null);
    setPaymentProfileSuccess(null);
    try {
      const value = paymentProfile.upiHandle.trim() || null;
      const { profile: savedProfile } = await apiClient.updateMyPaymentProfile(value);
      const saved = savedProfile.upiHandle || '';
      setPaymentProfile((current) => ({ ...current, upiHandle: saved }));
      setSavedUpiHandle(saved);
      setUpiTouched(false);
      setPaymentProfileSuccess('Payment details saved.');
      showToast({ variant: 'success', title: 'Payment details saved' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save payment details.';
      setPaymentProfileError(message);
      showToast({ variant: 'error', title: 'Failed to save payment details', description: message });
    } finally {
      setSavingPaymentProfile(false);
    }
  };

  const handleCopyUpi = async () => {
    const value = paymentProfile.upiHandle.trim();
    if (!value || upiValidation) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard is not available.');
      await navigator.clipboard.writeText(value);
      setCopiedUpi(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopiedUpi(false), 2000);
      showToast({ variant: 'success', title: 'UPI ID copied' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not copy UPI ID',
        description: err instanceof Error ? err.message : 'Copy it manually from the field.',
      });
    }
  };

  const handleQrCodeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || uploadingQrCode) return;
    setQrError(null);
    setPaymentProfileError(null);
    setPaymentProfileSuccess(null);
    const validationError = validateImageFile(file);
    if (validationError) {
      setQrError(validationError);
      showToast({ variant: 'error', title: 'QR code not uploaded', description: validationError });
      e.target.value = '';
      return;
    }
    setUploadingQrCode(true);
    setQrProgress(0);
    try {
      await apiClient.uploadMyQrCode(file, setQrProgress);
      const { profile: savedProfile } = await apiClient.getMyPaymentProfile();
      setPaymentProfile((current) => ({ ...current, qrCodeUrl: savedProfile.qrCodeUrl || '' }));
      setPaymentProfileSuccess('Payment QR code uploaded.');
      showToast({ variant: 'success', title: 'Payment QR code uploaded' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to upload QR code.';
      setQrError(message);
      setPaymentProfileError(message);
      showToast({ variant: 'error', title: 'Failed to upload QR code', description: message });
    } finally {
      setUploadingQrCode(false);
      setQrProgress(null);
      e.target.value = '';
    }
  };

  const handleDeleteQrCode = async () => {
    if (removingQrCode || uploadingQrCode) return;
    if (!confirm('Remove your payment QR code? Group members will no longer see it.')) return;
    setRemovingQrCode(true);
    setPaymentProfileError(null);
    setPaymentProfileSuccess(null);
    setQrError(null);
    try {
      await apiClient.deleteMyQrCode();
      setPaymentProfile((current) => ({ ...current, qrCodeUrl: '' }));
      setPaymentProfileSuccess('Payment QR code removed.');
      showToast({ variant: 'success', title: 'Payment QR code removed' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to remove QR code.';
      setPaymentProfileError(message);
      showToast({ variant: 'error', title: 'Failed to remove QR code', description: message });
    } finally {
      setRemovingQrCode(false);
    }
  };

  // Avatar handlers
  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || savingAvatar) return;
    setAvatarError(null);
    const validationError = validateImageFile(file);
    if (validationError) {
      setAvatarError(validationError);
      showToast({ variant: 'error', title: 'Photo not selected', description: validationError });
      e.target.value = '';
      return;
    }
    try {
      const image = await loadImageFromFile(file);
      setCropImage(image);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not read this image.';
      setAvatarError(message);
      showToast({ variant: 'error', title: 'Photo not selected', description: message });
    } finally {
      e.target.value = '';
    }
  };

  const handleCropConfirm = async (blob: Blob) => {
    if (savingAvatar) return;
    setSavingAvatar(true);
    setAvatarError(null);
    setAvatarProgress(0);
    try {
      const { avatarUrl } = await apiClient.uploadMyAvatar(blob, setAvatarProgress);
      setProfile((current) => (current ? { ...current, avatar: avatarUrl } : current));
      if (user) updateCurrentUser({ ...user, avatar: avatarUrl });
      setCropImage(null);
      showToast({ variant: 'success', title: 'Profile photo uploaded' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to upload photo';
      setAvatarError(message);
      showToast({ variant: 'error', title: 'Failed to upload photo', description: message });
    } finally {
      setSavingAvatar(false);
      setAvatarProgress(null);
    }
  };

  const handleSelectAvatar = async (avatarId: string | null) => {
    if (savingAvatar) return;
    setSavingAvatar(true);
    setAvatarError(null);
    try {
      const result = await apiClient.updateProfile({ avatarUrl: avatarId });
      setProfile((current) => (current ? { ...current, ...result.user } : current));
      updateCurrentUser({ ...(user as any), ...result.user });
      showToast({
        variant: 'success',
        title: avatarId ? 'Avatar updated' : 'Avatar reset to initials',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update avatar';
      setAvatarError(message);
      showToast({ variant: 'error', title: 'Failed to update avatar', description: message });
    } finally {
      setSavingAvatar(false);
    }
  };

  // Theme
  const handleThemeChange = async (preference: ThemeChoice) => {
    if (savingTheme || user?.themePreference === preference) return;
    setSavingTheme(true);
    setThemeError(null);
    try {
      await updateThemePreference(preference);
      const label = THEME_OPTIONS.find((option) => option.value === preference)?.label ?? preference;
      showToast({ variant: 'success', title: `${label} theme applied` });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Please try again.';
      setThemeError(message);
      showToast({ variant: 'error', title: 'Theme preference not saved', description: message });
    } finally {
      setSavingTheme(false);
    }
  };

  // Notifications
  const handleTogglePreference = async (key: PreferenceKey, nextValue: boolean) => {
    if (savingPreference) return;
    setNotificationError(null);
    setNotificationSaved(false);

    if (key === 'pushNotifications' && nextValue) {
      const permission = getBrowserNotificationPermission();
      if (permission === 'denied') {
        setNotificationError(
          'Browser notifications are blocked. Allow notifications in your browser settings to turn this on.',
        );
        setPushPermission('denied');
        return;
      }
      if (permission === 'default') {
        try {
          const result = await window.Notification.requestPermission();
          setPushPermission(getBrowserNotificationPermission());
          if (result !== 'granted') {
            setNotificationError(
              'Browser notification permission was not granted. The preference was not changed.',
            );
            return;
          }
        } catch {
          setNotificationError('Could not ask the browser for notification permission.');
          return;
        }
      }
    }

    const next: NotificationPreferences = { ...preferences, [key]: nextValue };
    setSavingPreference(key);
    try {
      const result = await apiClient.updateMyNotificationPreferences(next);
      setPreferences(result.preferences);
      setNotificationSaved(true);
    } catch (err) {
      setNotificationError(
        err instanceof Error ? err.message : 'Failed to save notification preferences.',
      );
    } finally {
      setSavingPreference(null);
    }
  };

  const handleInstall = async () => {
    setInstalling(true);
    setInstallMessage(null);
    try {
      const outcome = await promptPwaInstall();
      if (outcome === 'dismissed') {
        setInstallMessage('Install was dismissed. You can try again from your browser menu.');
      }
    } catch (err) {
      setInstallMessage(
        err instanceof Error ? err.message : 'SubTrack could not be installed. Please try again.',
      );
    } finally {
      setInstalling(false);
    }
  };

  // Sign out
  const handleLogout = async () => {
    setSigningOut(true);
    await logout();
    navigate('/login', { replace: true });
    setSigningOut(false);
  };

  // Account deletion
  const openDeleteDialog = () => {
    setDeletePassword('');
    setDeleteConfirmation('');
    setDeleteError(null);
    setDeleteOpen(true);
  };

  const closeDeleteDialog = () => {
    if (deleting) return;
    setDeleteOpen(false);
    setDeletePassword('');
    setDeleteConfirmation('');
    setDeleteError(null);
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleting) return;
    if (deleteConfirmation !== 'DELETE' || !deletePassword) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiClient.deleteMyAccount({ password: deletePassword, confirmation: 'DELETE' });
      setDeleteOpen(false);
      showToast({ variant: 'success', title: 'Account deleted' });
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete account.';
      setDeleteError(message);
    } finally {
      setDeleting(false);
    }
  };

  const isSuperAdmin = profile?.role === 'super_admin';
  const hasAvatar = Boolean(profile?.avatar);
  const selectedTheme: ThemeChoice = (user?.themePreference as ThemeChoice) || 'light';

  if (loading) {
    return (
      <PageWrap className="max-w-2xl mx-auto space-y-gutter-lg" aria-busy="true">
        <div className="h-8 w-40 rounded-lg bg-surface-container-high shimmer" aria-hidden="true" />
        <LoadingSkeleton variant="overview" />
      </PageWrap>
    );
  }

  return (
    <PageWrap className="max-w-2xl mx-auto space-y-4 sm:space-y-gutter-lg min-w-0">
      <PageHeading title="Profile" subtitle="Manage your account settings" />

      {/* Profile Header + Avatar */}
      <Card>
        <CardContent className="p-4 sm:p-gutter-lg space-y-4">
          <PastelPanel tone="mint" className="relative overflow-hidden p-gutter-md sm:p-gutter-lg">
            <PastelDecoration tone="mint" />
            <div className="relative flex min-w-0 items-center gap-3 sm:gap-gutter-md">
              <Avatar
                name={profile?.name || 'User'}
                src={profile?.avatar}
                size="lg"
                className="h-16 w-16 text-base ring-2 ring-white/60"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="break-words [overflow-wrap:anywhere] text-headline-md font-headline text-on-mint">
                    {profile?.name}
                  </h2>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-label-sm font-label ${
                      isSuperAdmin
                        ? 'bg-white/60 text-on-mint'
                        : 'bg-white/40 text-on-mint/85'
                    }`}
                  >
                    {isSuperAdmin ? 'Super Admin' : 'Member'}
                  </span>
                </div>
                <p className="break-all text-body-sm text-on-mint/80 mt-0.5">
                  {profile?.email}
                </p>
                <p className="text-body-xs text-on-mint/75 mt-1">
                  Member since{' '}
                  {profile?.createdAt
                    ? new Date(profile.createdAt).toLocaleDateString('en-IN', {
                        month: 'long',
                        year: 'numeric',
                      })
                    : '—'}
                </p>
              </div>
            </div>
          </PastelPanel>

          <div className="pt-3 border-t border-outline-variant space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-label-md font-label text-on-surface">Profile photo</p>
                <p className="text-[11px] sm:text-body-xs text-on-surface-variant">
                  PNG, JPG or WebP, up to 5 MB. Crop before upload.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  id="avatar-upload-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={savingAvatar}
                  onChange={handleAvatarFileSelected}
                  aria-label="Upload profile photo file"
                  className="sr-only"
                />
                <label
                  htmlFor="avatar-upload-input"
                  className={`inline-flex items-center gap-1.5 min-h-11 sm:min-h-0 sm:h-8 rounded-md border border-outline-variant bg-surface-container-lowest px-3 text-label-sm font-label text-on-surface hover:bg-surface-container transition-colors cursor-pointer ${
                    savingAvatar ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingAvatar ? 'Uploading…' : hasAvatar ? 'Replace photo' : 'Upload photo'}
                </label>
                {hasAvatar && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={savingAvatar}
                    onClick={() => handleSelectAvatar(null)}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Reset to initials
                  </Button>
                )}
              </div>
            </div>

            {avatarError && (
              <p className="text-body-xs text-danger" role="alert">
                {avatarError}
              </p>
            )}
            {savingAvatar && avatarProgress !== null && (
              <div>
                <div className="flex items-center justify-between text-[11px] text-on-surface-variant mb-1">
                  <span>Uploading photo</span>
                  <span className="tabular-nums">{avatarProgress}%</span>
                </div>
                <div
                  className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden"
                  role="progressbar"
                  aria-label="Profile photo upload progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={avatarProgress}
                >
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-150"
                    style={{ width: `${avatarProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low/70 dark:bg-surface-container/40 p-gutter-sm sm:p-gutter-md">
              <p className="text-label-md font-label text-on-surface mb-2.5">Choose an avatar</p>
              <div
                className="grid grid-cols-5 sm:grid-cols-9 gap-2.5 justify-items-center"
                role="group"
                aria-label="Choose profile avatar"
              >
                <button
                  type="button"
                  disabled={savingAvatar}
                  onClick={() => handleSelectAvatar(null)}
                  aria-label="Use initials avatar"
                  aria-pressed={!profile?.avatar}
                  title="Initials"
                  className={[
                    'relative rounded-full p-0.5 transition-transform hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-60',
                    !profile?.avatar
                      ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-container-lowest'
                      : 'opacity-85 hover:opacity-100',
                  ].join(' ')}
                >
                  <Avatar name={profile?.name || 'User'} size="md" />
                  {!profile?.avatar && (
                    <span className="absolute -bottom-0.5 -right-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary text-on-primary border border-surface-container-lowest">
                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                    </span>
                  )}
                </button>
                {AVATAR_PRESETS.map((preset) => {
                  const selected = profile?.avatar === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={savingAvatar}
                      onClick={() => handleSelectAvatar(preset.id)}
                      aria-label={`Choose ${preset.label} avatar`}
                      aria-pressed={selected}
                      title={preset.label}
                      className={[
                        'relative rounded-full p-0.5 transition-transform hover:scale-105 active:scale-95 cursor-pointer disabled:opacity-60',
                        selected
                          ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-container-lowest'
                          : 'opacity-85 hover:opacity-100',
                      ].join(' ')}
                    >
                      <Avatar name={profile?.name || 'User'} src={preset.id} size="md" />
                      {selected && (
                        <span className="absolute -bottom-0.5 -right-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-primary text-on-primary border border-surface-container-lowest">
                          <Check className="h-2.5 w-2.5" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Account Settings */}
      <Card>
        <CardHeader className="px-4 py-3 sm:px-gutter-lg sm:py-gutter-md">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
            <h2 className="text-title-md font-title text-on-surface">Account Settings</h2>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-gutter-lg space-y-3">
          <form onSubmit={handleSave} className="space-y-3" noValidate>
            {accountError && (
              <StateBanner variant="error" title="Profile not saved" description={accountError} />
            )}
            {accountSuccess && <StateBanner variant="success" title={accountSuccess} />}
            <Input
              label="Display Name"
              value={formData.name}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, name: e.target.value }));
                setAccountSuccess(null);
              }}
              onBlur={() => setNameTouched(true)}
              error={showNameError ? nameValidation ?? undefined : undefined}
              hint={!showNameError ? 'This name appears to group members.' : undefined}
              required
              disabled={saving}
              maxLength={120}
            />
            <Input
              label="Email"
              type="email"
              value={formData.email}
              readOnly
              hint="Email cannot be changed here."
            />
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <Button
                type="submit"
                loading={saving}
                disabled={!nameDirty || Boolean(nameValidation) || saving}
                className="w-full sm:w-auto min-h-11"
              >
                Save Changes
              </Button>
              {nameDirty && !saving && (
                <span className="text-body-xs text-on-surface-variant">Unsaved changes</span>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Payment Details */}
      <Card>
        <CardHeader className="px-4 py-3 sm:px-gutter-lg sm:py-gutter-md">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
            <h2 className="text-title-md font-title text-on-surface">Payment Details</h2>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-gutter-lg space-y-4">
          {loadingPaymentProfile ? (
            <LoadingSkeleton variant="list" rows={2} />
          ) : (
            <>
              {paymentProfileError && (
                <StateBanner
                  variant="error"
                  title="Payment details error"
                  description={paymentProfileError}
                />
              )}
              {paymentProfileSuccess && <StateBanner variant="success" title={paymentProfileSuccess} />}

              <form onSubmit={handleSavePaymentProfile} className="space-y-3" noValidate>
                <div className="flex flex-col gap-1.5">
                  <Input
                    label="UPI ID"
                    placeholder="e.g. name@okicici"
                    value={paymentProfile.upiHandle}
                    onChange={(e) => {
                      setPaymentProfile((current) => ({ ...current, upiHandle: e.target.value }));
                      setCopiedUpi(false);
                      setPaymentProfileSuccess(null);
                    }}
                    onBlur={() => setUpiTouched(true)}
                    error={showUpiError ? upiValidation ?? undefined : undefined}
                    hint="Shown only to group members who share a group with you."
                    autoComplete="off"
                    disabled={savingPaymentProfile}
                  />
                  <p className="text-[11px] text-on-surface-variant">
                    Format is checked on this device only. SubTrack does not verify that the UPI ID
                    exists.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="submit"
                    loading={savingPaymentProfile}
                    disabled={!upiDirty || Boolean(upiValidation) || savingPaymentProfile}
                    className="w-full sm:w-auto min-h-11"
                  >
                    Save Payment Details
                  </Button>
                  <Button
                    type="button"
                    variant="tertiary"
                    onClick={handleCopyUpi}
                    disabled={!canCopyUpi}
                    leftIcon={
                      copiedUpi ? (
                        <Check className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )
                    }
                    className="w-full sm:w-auto min-h-11"
                  >
                    {copiedUpi ? 'Copied' : 'Copy UPI ID'}
                  </Button>
                </div>
                {upiDirty && !savingPaymentProfile && (
                  <p className="text-[11px] text-on-surface-variant">Unsaved changes</p>
                )}
              </form>

              <div className="space-y-3 border-t border-outline-variant pt-4">
                <div>
                  <p className="text-body-sm font-medium text-on-surface">UPI QR code</p>
                  <p className="text-body-xs text-on-surface-variant">
                    Upload a PNG, JPG or WebP QR code (maximum 5 MB). SubTrack does not scan or
                    verify the QR code content.
                  </p>
                </div>

                {qrError && (
                  <p className="text-body-xs text-text-danger" role="alert">
                    {qrError}
                  </p>
                )}

                {paymentProfile.qrCodeUrl ? (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-xl border border-outline-variant/70 bg-surface-container-low/70 dark:bg-surface-container/40 p-gutter-md">
                    <div className="rounded-xl border border-outline-variant bg-white p-3 shadow-xs shrink-0 self-start">
                      <img
                        src={paymentProfile.qrCodeUrl}
                        alt="Your payment QR code preview"
                        className="h-40 w-40 max-w-full rounded-md object-contain"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <input
                        id="qr-upload-input"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleQrCodeUpload}
                        disabled={uploadingQrCode || removingQrCode}
                        aria-label="Replace QR code file"
                        className="sr-only"
                      />
                      <label
                        htmlFor="qr-upload-input"
                        className={`inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 min-h-11 sm:min-h-0 sm:h-8 rounded-md border border-outline-variant bg-surface-container-lowest px-3 text-label-sm font-label text-on-surface hover:bg-surface-container transition-colors cursor-pointer ${
                          uploadingQrCode ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        {uploadingQrCode ? 'Uploading…' : 'Replace QR code'}
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        loading={removingQrCode}
                        disabled={uploadingQrCode || removingQrCode}
                        onClick={handleDeleteQrCode}
                        leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        className="min-h-11 sm:min-h-0"
                      >
                        Remove QR code
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-start gap-2">
                    <input
                      id="qr-upload-input"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleQrCodeUpload}
                      disabled={uploadingQrCode}
                      aria-label="Upload QR code file"
                      className="sr-only"
                    />
                    <label
                      htmlFor="qr-upload-input"
                      className={`inline-flex w-full sm:w-auto items-center justify-center gap-1.5 min-h-11 sm:min-h-0 sm:h-8 rounded-md border border-outline-variant bg-surface-container-lowest px-3 text-label-sm font-label text-on-surface hover:bg-surface-container transition-colors cursor-pointer ${
                        uploadingQrCode ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      {uploadingQrCode ? 'Uploading…' : 'Upload QR code'}
                    </label>
                  </div>
                )}

                {uploadingQrCode && qrProgress !== null && (
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-on-surface-variant mb-1">
                      <span>Uploading QR code</span>
                      <span className="tabular-nums">{qrProgress}%</span>
                    </div>
                    <div
                      className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden"
                      role="progressbar"
                      aria-label="QR code upload progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={qrProgress}
                    >
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-150"
                        style={{ width: `${qrProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Appearance */}
      <Card>
        <CardHeader className="px-4 py-3 sm:px-gutter-lg sm:py-gutter-md">
          <div className="flex items-center gap-2">
            <Sun className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
            <h2 className="text-title-md font-title text-on-surface">Appearance</h2>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-gutter-lg space-y-3">
          <fieldset
            disabled={savingTheme}
            aria-describedby={themeError ? 'theme-preference-error' : undefined}
          >
            <legend className="text-body-sm text-on-surface-variant mb-2">
              Choose your theme
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {THEME_OPTIONS.map(({ value, label, description, Icon }) => {
                const selected = selectedTheme === value;
                return (
                  <label
                    key={value}
                    className={`flex items-center gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors ${
                      selected
                        ? 'border-primary bg-accent-tint/30'
                        : 'border-outline-variant hover:bg-surface-container-lowest'
                    } ${savingTheme ? 'opacity-70 cursor-not-allowed' : ''}`}
                  >
                    <input
                      type="radio"
                      name="themePreference"
                      value={value}
                      checked={selected}
                      onChange={() => handleThemeChange(value)}
                      className="sr-only"
                    />
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        selected
                          ? 'bg-accent text-on-accent'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-sm font-medium text-on-surface">{label}</span>
                      <span className="block text-[11px] text-on-surface-variant">{description}</span>
                    </span>
                    {selected && (
                      <Check className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                    )}
                  </label>
                );
              })}
            </div>
          </fieldset>
          {savingTheme && (
            <p className="text-body-xs text-on-surface-variant" role="status">
              Saving theme…
            </p>
          )}
          {themeError && (
            <div id="theme-preference-error">
              <StateBanner
                variant="error"
                title="Theme preference not saved"
                description={themeError}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Notifications */}
      <Card>
        <CardHeader className="px-4 py-3 sm:px-gutter-lg sm:py-gutter-md">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
            <h2 className="text-title-md font-title text-on-surface">Notifications</h2>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-gutter-lg space-y-3">
          {loadingPreferences ? (
            <LoadingSkeleton variant="list" rows={3} />
          ) : (
            <>
              {PREFERENCE_ROWS.map((row) => (
                <div key={row.key} className="flex items-start justify-between gap-3">
                  <Checkbox
                    checked={preferences[row.key]}
                    onChange={(checked) => handleTogglePreference(row.key, checked)}
                    label={row.label}
                    description={row.description}
                    disabled={savingPreference !== null}
                  />
                  {savingPreference === row.key && (
                    <span className="text-[11px] text-on-surface-variant shrink-0 mt-0.5">
                      Saving…
                    </span>
                  )}
                </div>
              ))}

              <div className="flex items-center gap-1.5 text-[11px] text-on-surface-variant">
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Browser notification permission: <span className="text-on-surface">{PERMISSION_LABEL[pushPermission]}</span>
                </span>
              </div>

              {notificationError && (
                <StateBanner
                  variant="error"
                  title="Notification preferences"
                  description={notificationError}
                />
              )}
              <p role="status" aria-live="polite" className="text-body-xs text-success min-h-4">
                {notificationSaved && savingPreference === null ? 'Notification preferences saved.' : ''}
              </p>
            </>
          )}
        </CardContent>
      </Card>

      {/* Install SubTrack */}
      <Card>
        <CardHeader className="px-4 py-3 sm:px-gutter-lg sm:py-gutter-md">
          <div className="flex items-center gap-2">
            <Download className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
            <h2 className="text-title-md font-title text-on-surface">Install SubTrack</h2>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-gutter-lg space-y-3">
          {installState === 'installable' ? (
            <>
              <p className="text-body-sm text-on-surface-variant">
                Add SubTrack to your home screen for quick access.
              </p>
              <Button
                type="button"
                onClick={handleInstall}
                loading={installing}
                className="w-full sm:w-auto min-h-11"
              >
                Install SubTrack
              </Button>
            </>
          ) : installState === 'ios-instructions' ? (
            <p className="text-body-sm text-on-surface-variant">
              In Safari, tap Share, then choose Add to Home Screen.
            </p>
          ) : installState === 'installed' ? (
            <p className="text-body-sm text-on-surface-variant">
              SubTrack is installed on this device.
            </p>
          ) : (
            <p className="text-body-sm text-on-surface-variant">
              Install is not available in this browser. You can still use SubTrack here.
            </p>
          )}
          <p role="status" aria-live="polite" className="text-body-sm text-on-surface-variant">
            {installMessage}
          </p>
        </CardContent>
      </Card>

      {/* Danger Zone */}
      <Card variant="outlined">
        <CardHeader className="px-4 py-3 sm:px-gutter-lg sm:py-gutter-md">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-text-danger" aria-hidden="true" />
            <h2 className="text-title-md font-title text-text-danger">Danger Zone</h2>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-gutter-lg">
          {isSuperAdmin ? (
            <div className="flex items-start gap-3 p-3 bg-surface-container-low rounded-lg border border-outline-variant">
              <Shield className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-body-md font-medium text-on-surface">Protected account</p>
                <p className="text-body-sm text-on-surface-variant">
                  The permanent Super Admin account cannot be deleted. This is enforced on the
                  server.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-start gap-3 p-3 bg-danger-container/10 rounded-lg sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-body-md font-medium text-text-danger">Delete Account</p>
                <p className="text-body-sm text-on-surface-variant">
                  Permanently delete your account and personal data. This cannot be undone.
                </p>
              </div>
              <Button
                variant="destructive"
                className="w-full sm:w-auto min-h-11 shrink-0"
                onClick={openDeleteDialog}
              >
                Delete Account
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Sign Out */}
      <Card>
        <CardContent className="p-3 sm:p-gutter-md">
          <Button
            variant="ghost"
            leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
            onClick={() => setSignOutOpen(true)}
            className="w-full justify-start text-danger min-h-11"
          >
            Sign Out
          </Button>
        </CardContent>
      </Card>

      {/* App Info */}
      <div className="text-center text-body-sm text-on-surface-variant pb-2">
        <p>{`${APP_NAME} v${APP_VERSION}`}</p>
        <p>Private group expenses, simply split.</p>
      </div>

      {/* Avatar crop dialog */}
      <AvatarCropDialog
        open={cropImage !== null}
        image={cropImage}
        onCancel={() => {
          if (!savingAvatar) setCropImage(null);
        }}
        onConfirm={handleCropConfirm}
        saving={savingAvatar}
      />

      {/* Sign out confirmation */}
      <Modal
        open={signOutOpen}
        onClose={() => {
          if (!signingOut) setSignOutOpen(false);
        }}
        title="Sign out?"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setSignOutOpen(false)}
              disabled={signingOut}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleLogout}
              loading={signingOut}
              className="w-full sm:w-auto"
            >
              Sign Out
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-on-surface-variant">
          You will be signed out on this device. Pending requests will be cancelled and you will
          return to the login page.
        </p>
      </Modal>

      {/* Account deletion dialog */}
      <Modal
        open={deleteOpen}
        onClose={closeDeleteDialog}
        title="Delete Account"
        description="This action is permanent and cannot be undone."
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={closeDeleteDialog}
              disabled={deleting}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              type="submit"
              form="delete-account-form"
              loading={deleting}
              disabled={
                deleting || deleteConfirmation !== 'DELETE' || deletePassword.length === 0
              }
              className="w-full sm:w-auto"
            >
              Delete My Account
            </Button>
          </>
        }
      >
        <form id="delete-account-form" onSubmit={handleDeleteAccount} className="space-y-4">
          <div className="rounded-lg border border-danger/30 bg-danger-container/10 p-3">
            <p className="flex items-center gap-1.5 text-body-sm font-medium text-text-danger">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              What happens when you delete your account
            </p>
            <ul className="mt-2 list-disc pl-5 space-y-1 text-body-xs text-on-surface-variant">
              <li>Your profile, avatar, payment details, QR code, notifications and personal expenses are removed.</li>
              <li>You are removed from groups. Group expenses and settlement history are kept for other members.</li>
              <li>Accounts that own groups, have outstanding settlements, or are part of group financial history cannot be deleted. The server will block the request and explain why.</li>
              <li>The permanent Super Admin account can never be deleted.</li>
            </ul>
          </div>

          {deleteError && (
            <p className="text-body-sm text-danger" role="alert">
              {deleteError}
            </p>
          )}

          <Input
            label="Current password"
            type="password"
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
            hint="Required to confirm it is you."
            autoComplete="current-password"
            disabled={deleting}
            required
          />

          <Input
            label="Type DELETE to confirm"
            value={deleteConfirmation}
            onChange={(e) => setDeleteConfirmation(e.target.value)}
            placeholder="DELETE"
            autoComplete="off"
            disabled={deleting}
            required
          />
        </form>
      </Modal>
    </PageWrap>
  );
};
