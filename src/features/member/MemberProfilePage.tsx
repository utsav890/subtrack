import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../../context/AuthContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Avatar, AVATAR_PRESETS } from '../../components/ui/Avatar';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Input } from '../../components/ui/FormControls';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { APP_VERSION, APP_NAME } from '../../lib/appVersion';
import { Settings, LogOut, Bell, Shield, Sun, Download, QrCode, Trash2, Upload } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';
import {
  getPwaInstallState,
  promptPwaInstall,
  subscribeToPwaInstall,
} from '../../services/pwaInstall';

interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatar?: string;
  role: string;
  createdAt: string;
  updatedAt: string;
}

export const MemberProfilePage: React.FC = () => {
  const { user, logout, updateThemePreference, updateCurrentUser } = useAuth();
  const { showToast } = useToast();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [themeError, setThemeError] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [installMessage, setInstallMessage] = useState<string | null>(null);
  const [paymentProfile, setPaymentProfile] = useState({ upiHandle: '', qrCodeUrl: '' });
  const [loadingPaymentProfile, setLoadingPaymentProfile] = useState(true);
  const [savingPaymentProfile, setSavingPaymentProfile] = useState(false);
  const [uploadingQrCode, setUploadingQrCode] = useState(false);
  const [paymentProfileError, setPaymentProfileError] = useState<string | null>(null);
  const [paymentProfileSuccess, setPaymentProfileSuccess] = useState<string | null>(null);
  const installState = useSyncExternalStore(
    subscribeToPwaInstall,
    getPwaInstallState,
    getPwaInstallState,
  );

  const [formData, setFormData] = useState({
    name: '',
    email: '',
  });

  useEffect(() => {
    if (user) {
      setProfile(user);
      setFormData({
        name: user.name,
        email: user.email,
      });
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    apiClient.getMyPaymentProfile()
      .then(({ profile: payment }) => {
        if (active) {
          setPaymentProfile({
            upiHandle: payment.upiHandle || '',
            qrCodeUrl: payment.qrCodeUrl || '',
          });
        }
      })
      .catch((err) => {
        if (active) setPaymentProfileError(err instanceof Error ? err.message : 'Failed to load payment details.');
      })
      .finally(() => {
        if (active) setLoadingPaymentProfile(false);
      });
    return () => { active = false; };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const name = formData.name.trim();
      if (!name) {
        setError('Display name is required.');
        return;
      }
      const result = await apiClient.updateProfile({ name });
      setProfile(result.user);
      updateCurrentUser(result.user);
      setFormData({ name: result.user.name, email: result.user.email });
      setSuccess('Profile updated successfully');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePaymentProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPaymentProfile(true);
    setPaymentProfileError(null);
    setPaymentProfileSuccess(null);
    try {
      const { profile: savedProfile } = await apiClient.updateMyPaymentProfile(
        paymentProfile.upiHandle.trim() || null,
      );
      setPaymentProfile((current) => ({ ...current, upiHandle: savedProfile.upiHandle || '' }));
      setPaymentProfileSuccess('Payment details saved.');
    } catch (err) {
      setPaymentProfileError(err instanceof Error ? err.message : 'Failed to save payment details.');
    } finally {
      setSavingPaymentProfile(false);
    }
  };

  const handleQrCodeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingQrCode(true);
    setPaymentProfileError(null);
    setPaymentProfileSuccess(null);
    try {
      await apiClient.uploadMyQrCode(file);
      const { profile: savedProfile } = await apiClient.getMyPaymentProfile();
      setPaymentProfile((current) => ({ ...current, qrCodeUrl: savedProfile.qrCodeUrl || '' }));
      setPaymentProfileSuccess('Payment QR code uploaded.');
    } catch (err) {
      setPaymentProfileError(err instanceof Error ? err.message : 'Failed to upload QR code.');
    } finally {
      setUploadingQrCode(false);
      e.target.value = '';
    }
  };

  const handleDeleteQrCode = async () => {
    setPaymentProfileError(null);
    setPaymentProfileSuccess(null);
    try {
      await apiClient.deleteMyQrCode();
      setPaymentProfile((current) => ({ ...current, qrCodeUrl: '' }));
      setPaymentProfileSuccess('Payment QR code removed.');
    } catch (err) {
      setPaymentProfileError(err instanceof Error ? err.message : 'Failed to remove QR code.');
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || savingAvatar) return;
    setSavingAvatar(true);
    setError(null);
    try {
      const { avatarUrl } = await apiClient.uploadMyAvatar(file);
      setProfile((current) => (current ? { ...current, avatar: avatarUrl } : current));
      if (user) {
        updateCurrentUser({ ...user, avatar: avatarUrl });
      }
      showToast({ variant: 'success', title: 'Profile photo uploaded' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Failed to upload photo',
      });
    } finally {
      setSavingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSelectAvatar = async (avatarId: string | null) => {
    if (savingAvatar) return;
    setSavingAvatar(true);
    setError(null);
    try {
      const result = await apiClient.updateProfile({ avatarUrl: avatarId });
      setProfile(result.user);
      updateCurrentUser(result.user);
      showToast({ variant: 'success', title: 'Avatar updated' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Failed to update avatar',
      });
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleThemeChange = async (preference: 'light' | 'dark') => {
    setSavingTheme(true);
    setThemeError(null);
    try {
      await updateThemePreference(preference);
    } catch (err) {
      setThemeError(err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSavingTheme(false);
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
      setInstallMessage(err instanceof Error ? err.message : 'SubTrack could not be installed. Please try again.');
    } finally {
      setInstalling(false);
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
    <div className="max-w-2xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Profile"
        subtitle="Manage your account settings"
      />

      {/* Profile Header */}
      <Card>
        <CardContent className="p-gutter-lg space-y-gutter-lg">
          <div className="flex min-w-0 items-center gap-gutter-md sm:gap-gutter-lg">
            <Avatar
              name={profile?.name || 'User'}
              src={profile?.avatar}
              size="lg"
              className="h-16 w-16 text-base"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words text-headline-md font-headline text-on-surface">{profile?.name}</h2>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-label-sm font-label ${
                    profile?.role === 'super_admin'
                      ? 'bg-accent-tint text-on-accent-tint'
                      : 'bg-surface-container-high text-on-surface'
                  }`}
                >
                  {profile?.role === 'super_admin' ? 'Super Admin' : 'Member'}
                </span>
              </div>
              <p className="break-all text-body-sm text-on-surface-variant mt-0.5">{profile?.email}</p>
              <p className="text-body-xs text-on-surface-variant mt-1.5">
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

          <div className="pt-gutter-md border-t border-outline-variant space-y-gutter-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-label-md font-label text-on-surface">
                Choose an avatar
              </p>
              <label className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container px-3 py-1.5 text-label-sm font-label text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer shrink-0">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{savingAvatar ? 'Uploading…' : 'Upload photo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={savingAvatar}
                  onChange={handleAvatarUpload}
                  className="sr-only"
                />
              </label>
            </div>
            <div className="grid grid-cols-5 sm:grid-cols-9 gap-2.5 justify-items-center pt-1" role="group" aria-label="Choose profile avatar">
              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => handleSelectAvatar(null)}
                aria-label="Use initials avatar"
                aria-pressed={!profile?.avatar}
                title="Initials"
                className={[
                  'rounded-full p-0.5 transition-all cursor-pointer disabled:opacity-60',
                  !profile?.avatar
                    ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-container-lowest'
                    : 'opacity-80 hover:opacity-100',
                ].join(' ')}
              >
                <Avatar name={profile?.name || 'User'} size="md" />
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
                      'rounded-full p-0.5 transition-all cursor-pointer disabled:opacity-60',
                      selected
                        ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface-container-lowest'
                        : 'opacity-80 hover:opacity-100',
                    ].join(' ')}
                  >
                    <Avatar name={profile?.name || 'User'} src={preset.id} size="md" />
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Account Settings */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <Settings className="h-5 w-5 text-on-surface-variant" />
            <span className="text-title-md font-title text-on-surface">Account Settings</span>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-gutter-md">
            {error && (
              <div className="p-gutter-md bg-danger-container/20 rounded-lg text-danger text-body-sm">
                {error}
              </div>
            )}
            {success && (
              <div className="p-gutter-md bg-success-container/20 rounded-lg text-success text-body-sm">
                {success}
              </div>
            )}

            <Input
              label="Display Name"
              value={formData.name}
              onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
              required
            />

            <Input
              label="Email"
              type="email"
              value={formData.email}
              readOnly
              hint="Email cannot be changed here."
            />

            <Button type="submit" loading={saving} className="w-full">
              Save Changes
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <QrCode className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
            <span className="text-title-md font-title text-on-surface">Payment Details</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          {paymentProfileError && (
            <StateBanner variant="error" title="Payment details not saved" description={paymentProfileError} />
          )}
          {paymentProfileSuccess && (
            <StateBanner variant="success" title={paymentProfileSuccess} />
          )}
          {loadingPaymentProfile ? (
            <LoadingSkeleton variant="overview" />
          ) : (
            <>
              <form onSubmit={handleSavePaymentProfile} className="space-y-gutter-md">
                <Input
                  label="UPI ID"
                  placeholder="e.g. name@okicici"
                  value={paymentProfile.upiHandle}
                  onChange={(e) => setPaymentProfile((current) => ({ ...current, upiHandle: e.target.value }))}
                  hint="Shown to group members who need to pay you."
                  autoComplete="off"
                />
                <Button type="submit" loading={savingPaymentProfile} className="w-full sm:w-auto">
                  Save Payment Details
                </Button>
              </form>

              <div className="space-y-gutter-sm border-t border-outline-variant pt-gutter-md">
                <p className="text-body-sm font-medium text-on-surface">UPI QR code</p>
                <p className="text-body-sm text-on-surface-variant">
                  Upload a PNG, JPG, or WebP QR code (maximum 5 MB).
                </p>
                {paymentProfile.qrCodeUrl && (
                  <div className="flex flex-col items-start gap-gutter-sm">
                    <img
                      src={paymentProfile.qrCodeUrl}
                      alt="Your payment QR code"
                      className="h-48 w-48 rounded-lg border border-outline-variant bg-white object-contain p-gutter-sm"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={handleDeleteQrCode}
                      leftIcon={<Trash2 className="h-4 w-4" />}
                    >
                      Remove QR code
                    </Button>
                  </div>
                )}
                <Input
                  label={paymentProfile.qrCodeUrl ? 'Replace QR code' : 'Upload QR code'}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleQrCodeUpload}
                  disabled={uploadingQrCode}
                  hint={uploadingQrCode ? 'Uploading…' : undefined}
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <Sun className="h-5 w-5 text-on-surface-variant" />
            <span className="text-title-md font-title text-on-surface">Appearance</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <fieldset disabled={savingTheme} aria-describedby={themeError ? 'theme-preference-error' : undefined}>
            <legend className="text-body-sm text-on-surface-variant mb-gutter-sm">
              Choose your theme
            </legend>
            <div className="flex flex-col gap-gutter-sm sm:flex-row">
              {(['light', 'dark'] as const).map((preference) => (
                <label
                  key={preference}
                  className="flex flex-1 items-center gap-gutter-sm rounded-lg border border-outline-variant p-gutter-md cursor-pointer"
                >
                  <input
                    type="radio"
                    name="themePreference"
                    value={preference}
                    checked={user?.themePreference === preference}
                    onChange={() => handleThemeChange(preference)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span className="text-body-md text-on-surface capitalize">{preference}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {themeError && (
            <div id="theme-preference-error">
              <StateBanner variant="error" title="Theme preference not saved" description={themeError} />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <Download className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />
            <span className="text-title-md font-title text-on-surface">Install SubTrack</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          {installState === 'installable' ? (
            <>
              <p className="text-body-sm text-on-surface-variant">
                Add SubTrack to your home screen for quick access.
              </p>
              <Button
                type="button"
                onClick={handleInstall}
                loading={installing}
                className="w-full sm:w-auto"
              >
                Install SubTrack
              </Button>
            </>
          ) : installState === 'ios-instructions' ? (
            <p className="text-body-sm text-on-surface-variant">
              In Safari, tap Share, then choose Add to Home Screen.
            </p>
          ) : installState === 'installed' ? (
            <p className="text-body-sm text-on-surface-variant">SubTrack is installed on this device.</p>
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

      {/* Preferences */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <Bell className="h-5 w-5 text-on-surface-variant" />
            <span className="text-title-md font-title text-on-surface">Notifications</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-body-md text-on-surface">Push notifications</p>
              <p className="text-body-sm text-on-surface-variant">Get notified about new expenses and settlements</p>
            </div>
            <input type="checkbox" defaultChecked className="w-4 h-4 rounded border-outline-variant text-accent focus:ring-accent" />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-body-md text-on-surface">Email summaries</p>
              <p className="text-body-sm text-on-surface-variant">Weekly summary of your balances</p>
            </div>
            <input type="checkbox" className="w-4 h-4 rounded border-outline-variant text-accent focus:ring-accent" />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-body-md text-on-surface">Settlement reminders</p>
              <p className="text-body-sm text-on-surface-variant">Remind me when someone owes me money</p>
            </div>
            <input type="checkbox" defaultChecked className="w-4 h-4 rounded border-outline-variant text-accent focus:ring-accent" />
          </label>
        </CardContent>
      </Card>

      {/* Danger Zone */}
      <Card variant="outlined">
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <Shield className="h-5 w-5 text-text-danger" />
            <span className="text-title-md font-title text-text-danger">Danger Zone</span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-start gap-gutter-md p-gutter-md bg-danger-container/10 rounded-lg sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-body-md font-medium text-text-danger">Delete Account</p>
              <p className="text-body-sm text-on-surface-variant">
                Permanently delete your account and all data. This cannot be undone.
              </p>
            </div>
            <Button
              variant="destructive"
              className="w-full sm:w-auto"
              onClick={() =>
                showToast({
                  variant: 'info',
                  title: 'Account deletion is not available yet',
                  description: 'Contact the app owner if you need your account removed.',
                })
              }
            >
              Delete Account
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Sign Out */}
      <Card>
        <CardContent className="p-gutter-md">
          <Button
            variant="ghost"
            leftIcon={<LogOut className="h-4 w-4" />}
            onClick={handleLogout}
            className="w-full justify-start text-danger"
          >
            Sign Out
          </Button>
        </CardContent>
      </Card>

      {/* App Info */}
      <div className="text-center text-body-sm text-on-surface-variant">
        <p>{`${APP_NAME} v${APP_VERSION}`}</p>
        <p>Private group expenses, simply split.</p>
      </div>
    </div>
  );
};