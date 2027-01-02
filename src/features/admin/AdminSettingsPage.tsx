import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { PageWrap } from '../../components/ui/Motion';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Modal } from '../../components/ui/Modal';
import { StateBanner } from '../../components/ui/StateBanner';
import { Input, Select, Toggle } from '../../components/ui/FormControls';
import { Shield, Bell, Database, Globe, Info, Sparkles, Upload, Trash2, Plus } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import { APP_VERSION, APP_BUILD_ID, APP_NAME } from '../../lib/appVersion';
import { CategoryIcon } from '../../components/ui/CategoryIcon';
import {
  addCustomExpenseIcon,
  getCustomExpenseIcons,
  removeCustomExpenseIcon,
  resizeIconFileToDataUrl,
  type CustomExpenseIcon,
} from '../../utils/customExpenseIcons';

const CURRENCY_CODES = [
  { value: 'INR', label: 'INR - Indian Rupee' },
  { value: 'USD', label: 'USD - US Dollar' },
  { value: 'EUR', label: 'EUR - Euro' },
  { value: 'GBP', label: 'GBP - British Pound' },
  { value: 'JPY', label: 'JPY - Japanese Yen' },
  { value: 'CAD', label: 'CAD - Canadian Dollar' },
  { value: 'AUD', label: 'AUD - Australian Dollar' },
  { value: 'SGD', label: 'SGD - Singapore Dollar' },
  { value: 'CHF', label: 'CHF - Swiss Franc' },
  { value: 'CNY', label: 'CNY - Chinese Yuan' },
];

const ADMIN_SETTINGS_STORAGE_KEY = 'subtrack_admin_settings';

type AdminSettingsState = {
  appName: string;
  appDescription: string;
  defaultCurrency: string;
  allowRegistration: boolean;
  requireEmailVerification: boolean;
  maxGroupsPerUser: number;
  maxMembersPerGroup: number;
  enableNotifications: boolean;
  enableEmailSummaries: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  sessionTimeout: number;
};

const DEFAULT_SETTINGS: AdminSettingsState = {
  appName: 'SubTrack',
  appDescription: 'Private group expenses, simply split.',
  defaultCurrency: 'INR',
  allowRegistration: true,
  requireEmailVerification: false,
  maxGroupsPerUser: 10,
  maxMembersPerGroup: 20,
  enableNotifications: true,
  enableEmailSummaries: false,
  maintenanceMode: false,
  maintenanceMessage: 'SubTrack is currently undergoing scheduled maintenance. Please check back shortly.',
  sessionTimeout: 30, // days
};

function loadSavedSettings(): AdminSettingsState {
  try {
    const raw = localStorage.getItem(ADMIN_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AdminSettingsState>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const AdminSettingsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [initialSettings, setInitialSettings] = useState<AdminSettingsState>(loadSavedSettings);
  const [settings, setSettings] = useState<AdminSettingsState>(initialSettings);
  const [showMaintenanceConfirm, setShowMaintenanceConfirm] = useState(false);

  // Environment is injected by Vite at build time (production, development, etc.)
  const mode = import.meta.env.MODE;
  const environment = mode.charAt(0).toUpperCase() + mode.slice(1);

  const isGeneralDirty = useMemo(
    () =>
      settings.appName !== initialSettings.appName ||
      settings.appDescription !== initialSettings.appDescription ||
      settings.defaultCurrency !== initialSettings.defaultCurrency ||
      settings.sessionTimeout !== initialSettings.sessionTimeout,
    [settings, initialSettings],
  );

  const isUserManagementDirty = useMemo(
    () =>
      settings.allowRegistration !== initialSettings.allowRegistration ||
      settings.requireEmailVerification !== initialSettings.requireEmailVerification ||
      settings.maxGroupsPerUser !== initialSettings.maxGroupsPerUser ||
      settings.maxMembersPerGroup !== initialSettings.maxMembersPerGroup,
    [settings, initialSettings],
  );

  const isNotificationsDirty = useMemo(
    () =>
      settings.enableNotifications !== initialSettings.enableNotifications ||
      settings.enableEmailSummaries !== initialSettings.enableEmailSummaries,
    [settings, initialSettings],
  );

  // Dirty state: any difference from saved settings
  const isDirty = useMemo(
    () => JSON.stringify(settings) !== JSON.stringify(initialSettings),
    [settings, initialSettings],
  );

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty]);

  const errors = useMemo(() => {
    const newErrors: Record<string, string> = {};
    if (settings.sessionTimeout < 1) {
      newErrors.sessionTimeout = 'Session timeout must be at least 1 day';
    } else if (settings.sessionTimeout > 365) {
      newErrors.sessionTimeout = 'Session timeout cannot exceed 365 days';
    }
    if (settings.maxGroupsPerUser < 1 || settings.maxGroupsPerUser > 100) {
      newErrors.maxGroupsPerUser = 'Max groups must be between 1 and 100';
    }
    if (settings.maxMembersPerGroup < 2 || settings.maxMembersPerGroup > 100) {
      newErrors.maxMembersPerGroup = 'Max members must be between 2 and 100';
    }
    return newErrors;
  }, [settings.sessionTimeout, settings.maxGroupsPerUser, settings.maxMembersPerGroup]);

  const handleInputChange = useCallback(
    <K extends keyof AdminSettingsState>(key: K, value: AdminSettingsState[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const persistSettings = useCallback((next: AdminSettingsState) => {
    try {
      localStorage.setItem(ADMIN_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleSave = useCallback(
    (section: 'All' | 'General' | 'User Management' | 'Notifications') => {
      if ((section === 'General' || section === 'All') && errors.sessionTimeout) {
        showToast({ variant: 'error', title: 'Please fix session timeout before saving' });
        return;
      }
      if (
        (section === 'User Management' || section === 'All') &&
        (errors.maxGroupsPerUser || errors.maxMembersPerGroup)
      ) {
        showToast({ variant: 'error', title: 'Please fix user limits before saving' });
        return;
      }

      let nextSaved: AdminSettingsState;
      if (section === 'General') {
        nextSaved = {
          ...initialSettings,
          appName: settings.appName,
          appDescription: settings.appDescription,
          defaultCurrency: settings.defaultCurrency,
          sessionTimeout: settings.sessionTimeout,
        };
      } else if (section === 'User Management') {
        nextSaved = {
          ...initialSettings,
          allowRegistration: settings.allowRegistration,
          requireEmailVerification: settings.requireEmailVerification,
          maxGroupsPerUser: settings.maxGroupsPerUser,
          maxMembersPerGroup: settings.maxMembersPerGroup,
        };
      } else if (section === 'Notifications') {
        nextSaved = {
          ...initialSettings,
          enableNotifications: settings.enableNotifications,
          enableEmailSummaries: settings.enableEmailSummaries,
        };
      } else {
        nextSaved = settings;
      }

      setInitialSettings(nextSaved);
      persistSettings(nextSaved);
      showToast({
        variant: 'success',
        title: section === 'All' ? 'All settings saved' : `${section} settings saved`,
      });
    },
    [settings, initialSettings, errors, persistSettings, showToast],
  );

  const [savingMaintenance, setSavingMaintenance] = useState(false);

  useEffect(() => {
    if (typeof apiClient?.getMaintenanceStatus !== 'function') return;
    let active = true;
    apiClient
      .getMaintenanceStatus()
      .then((res) => {
        if (!active || !res) return;
        setSettings((prev) => ({
          ...prev,
          maintenanceMode: Boolean(res.maintenanceMode),
          maintenanceMessage: res.message || prev.maintenanceMessage,
        }));
        setInitialSettings((prev) => ({
          ...prev,
          maintenanceMode: Boolean(res.maintenanceMode),
          maintenanceMessage: res.message || prev.maintenanceMessage,
        }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const applyMaintenanceChange = async (enabled: boolean, message: string) => {
    setSavingMaintenance(true);
    try {
      let resolved = { maintenanceMode: enabled, message };
      if (typeof apiClient?.setMaintenanceStatus === 'function') {
        resolved = await apiClient.setMaintenanceStatus(enabled, message);
      }
      setSettings((prev) => ({
        ...prev,
        maintenanceMode: resolved.maintenanceMode,
        maintenanceMessage: resolved.message || prev.maintenanceMessage,
      }));
      setInitialSettings((saved) => {
        const updatedSaved = {
          ...saved,
          maintenanceMode: resolved.maintenanceMode,
          maintenanceMessage: resolved.message || saved.maintenanceMessage,
        };
        persistSettings(updatedSaved);
        return updatedSaved;
      });
      window.dispatchEvent(
        new CustomEvent('subtrack:maintenance-updated', { detail: resolved }),
      );
      setShowMaintenanceConfirm(false);
      showToast({
        variant: resolved.maintenanceMode ? 'warning' : 'success',
        title: resolved.maintenanceMode ? 'Maintenance mode enabled' : 'Maintenance mode disabled',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Failed to update maintenance mode',
      });
    } finally {
      setSavingMaintenance(false);
    }
  };

  const handleMaintenanceToggle = () => {
    if (savingMaintenance) return;
    if (settings.maintenanceMode) {
      void applyMaintenanceChange(false, settings.maintenanceMessage);
    } else {
      // Turning on — require confirmation
      setShowMaintenanceConfirm(true);
    }
  };

  const [customIcons, setCustomIcons] = useState<CustomExpenseIcon[]>(() => getCustomExpenseIcons());
  const [iconLabel, setIconLabel] = useState('');
  const [iconKeywords, setIconKeywords] = useState('');
  const [iconImageUrl, setIconImageUrl] = useState('');
  const [iconUploading, setIconUploading] = useState(false);

  const handleUploadIconFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIconUploading(true);
    try {
      const dataUrl = await resizeIconFileToDataUrl(file);
      setIconImageUrl(dataUrl);
      if (!iconLabel.trim()) {
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        if (baseName) setIconLabel(baseName.charAt(0).toUpperCase() + baseName.slice(1));
      }
      showToast({ variant: 'success', title: 'Icon loaded — click Add Icon to save' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not load icon file',
      });
    } finally {
      setIconUploading(false);
    }
  };

  const handleAddCustomIcon = (e: React.FormEvent) => {
    e.preventDefault();
    const label = iconLabel.trim();
    const imageUrl = iconImageUrl.trim();
    if (!label) {
      showToast({ variant: 'error', title: 'Enter a store or brand name' });
      return;
    }
    if (!imageUrl) {
      showToast({ variant: 'error', title: 'Upload a downloaded icon or paste an image URL' });
      return;
    }
    try {
      const keywords = iconKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      const created = addCustomExpenseIcon({ label, keywords, imageUrl });
      setCustomIcons((prev) => [created, ...prev]);
      setIconLabel('');
      setIconKeywords('');
      setIconImageUrl('');
      showToast({ variant: 'success', title: `${created.label} icon added` });
    } catch (err) {
      showToast({
        variant: 'error',
        title: err instanceof Error ? err.message : 'Could not save custom icon',
      });
    }
  };

  const handleRemoveCustomIcon = (id: string, label: string) => {
    const next = removeCustomExpenseIcon(id);
    setCustomIcons(next);
    showToast({ variant: 'info', title: `${label} icon removed` });
  };

  const confirmMaintenance = () => {
    void applyMaintenanceChange(true, settings.maintenanceMessage);
  };

  return (
    <PageWrap className="max-w-3xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Settings"
        subtitle="Configure application settings"
        actions={
          <Button
            variant="secondary"
            disabled={!isDirty}
            onClick={() => handleSave('All')}
            className="w-auto"
          >
            Save All
          </Button>
        }
      />

      {/* General Settings */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <span className="w-8 h-8 rounded-lg bg-mint text-on-mint flex items-center justify-center shrink-0" aria-hidden="true">
              <Globe className="h-4 w-4" />
            </span>
            <span className="text-title-md font-title text-on-surface">General</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <Input
            label="Application Name"
            value={settings.appName}
            onChange={(e) =>
              handleInputChange('appName', e.target.value)
            }
          />
          <Input
            label="Description"
            value={settings.appDescription}
            onChange={(e) =>
              handleInputChange('appDescription', e.target.value)
            }
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <Select
              label="Default Currency"
              options={CURRENCY_CODES.map((c) => ({ value: c.value, label: c.label }))}
              value={settings.defaultCurrency}
              onChange={(e) =>
                handleInputChange('defaultCurrency', e.target.value)
              }
            />
            <Input
              label="Session Timeout (days)"
              type="number"
              min="1"
              max="365"
              value={String(settings.sessionTimeout)}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                handleInputChange('sessionTimeout', isNaN(v) ? 30 : v);
              }}
              error={errors.sessionTimeout}
            />
          </div>
          <Button
            disabled={!isGeneralDirty || Boolean(errors.sessionTimeout)}
            onClick={() => handleSave('General')}
            className="w-full sm:w-auto"
          >
            Save General Settings
          </Button>
        </CardContent>
      </Card>

      {/* User Management Settings */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <span className="w-8 h-8 rounded-lg bg-sky text-on-sky flex items-center justify-center shrink-0" aria-hidden="true">
              <Shield className="h-4 w-4" />
            </span>
            <span className="text-title-md font-title text-on-surface">User Management</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <Toggle
            checked={settings.allowRegistration}
            onChange={(checked) =>
              handleInputChange('allowRegistration', checked)
            }
            label="Allow new user registration"
            description="Enable public registration for new members"
          />
          <Toggle
            checked={settings.requireEmailVerification}
            onChange={(checked) =>
              handleInputChange('requireEmailVerification', checked)
            }
            label="Require email verification"
            description="New users must verify their email before accessing the app"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <Input
              label="Max Groups Per User"
              type="number"
              min="1"
              max="100"
              value={String(settings.maxGroupsPerUser)}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                handleInputChange('maxGroupsPerUser', isNaN(v) ? 10 : v);
              }}
              error={errors.maxGroupsPerUser}
            />
            <Input
              label="Max Members Per Group"
              type="number"
              min="2"
              max="100"
              value={String(settings.maxMembersPerGroup)}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                handleInputChange('maxMembersPerGroup', isNaN(v) ? 20 : v);
              }}
              error={errors.maxMembersPerGroup}
            />
          </div>
          <Button
            disabled={!isUserManagementDirty || Boolean(errors.maxGroupsPerUser || errors.maxMembersPerGroup)}
            onClick={() => handleSave('User Management')}
            className="w-full sm:w-auto"
          >
            Save User Settings
          </Button>
        </CardContent>
      </Card>

      {/* Notifications */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <span className="w-8 h-8 rounded-lg bg-lavender text-on-lavender flex items-center justify-center shrink-0" aria-hidden="true">
              <Bell className="h-4 w-4" />
            </span>
            <span className="text-title-md font-title text-on-surface">Notifications</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <Toggle
            checked={settings.enableNotifications}
            onChange={(checked) =>
              handleInputChange('enableNotifications', checked)
            }
            label="Enable push notifications"
            description="Send in-app notifications for expenses and settlements"
          />
          <Toggle
            checked={settings.enableEmailSummaries}
            onChange={(checked) =>
              handleInputChange('enableEmailSummaries', checked)
            }
            label="Enable email summaries"
            description="Send weekly email summaries of balances and activity"
          />
          <Button
            disabled={!isNotificationsDirty}
            onClick={() => handleSave('Notifications')}
            className="w-full sm:w-auto"
          >
            Save Notification Settings
          </Button>
        </CardContent>
      </Card>

      {/* Custom Expense Icons */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <span className="w-8 h-8 rounded-lg bg-mint text-on-mint flex items-center justify-center shrink-0" aria-hidden="true">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <span className="text-title-md font-title text-on-surface block">Expense Brand Icons</span>
                <p className="text-body-xs text-on-surface-variant">
                  Upload downloaded icons so matching expense titles automatically display them.
                </p>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <div>
            <p className="text-label-sm font-label text-on-surface-variant mb-2">Built-in stores</p>
            <div className="flex flex-wrap gap-2">
              {['Flipkart', 'Zepto', 'Instamart', 'Blinkit', 'BigBasket'].map((store) => (
                <span
                  key={store}
                  className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-2.5 py-1 text-label-sm font-label text-on-surface"
                >
                  <CategoryIcon title={store} className="h-4 w-4 shrink-0" />
                  {store}
                </span>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddCustomIcon} className="space-y-3 rounded-xl border border-outline-variant/70 bg-surface-container-low/60 dark:bg-surface-container/40 p-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              <Input
                label="Store / Brand Name"
                placeholder="e.g. Amazon, Zomato, Swiggy"
                value={iconLabel}
                onChange={(e) => setIconLabel(e.target.value)}
              />
              <Input
                label="Match Keywords (comma-separated)"
                placeholder="e.g. amazon, amzn (defaults to name)"
                value={iconKeywords}
                onChange={(e) => setIconKeywords(e.target.value)}
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-gutter-sm">
              <div className="flex-1 min-w-0">
                <Input
                  label="Icon Image URL (or upload a downloaded file)"
                  placeholder="https://... or upload PNG / JPG / WebP / SVG"
                  value={iconImageUrl.startsWith('data:') ? 'Uploaded image ready' : iconImageUrl}
                  onChange={(e) => setIconImageUrl(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  id="admin-custom-icon-upload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleUploadIconFile}
                  disabled={iconUploading}
                  className="sr-only"
                />
                <label
                  htmlFor="admin-custom-icon-upload"
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container-lowest px-3.5 text-label-md font-label text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {iconUploading ? 'Loading…' : 'Upload Icon'}
                </label>
                {iconImageUrl && (
                  <img
                    src={iconImageUrl}
                    alt="Preview"
                    className="h-11 w-11 rounded-xl border border-outline-variant bg-white object-cover shrink-0"
                  />
                )}
                <Button type="submit" leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />} className="min-h-11">
                  Add Icon
                </Button>
              </div>
            </div>
          </form>

          {customIcons.length > 0 && (
            <div className="space-y-2">
              <p className="text-label-sm font-label text-on-surface-variant">
                Custom icons ({customIcons.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {customIcons.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-outline-variant/70 bg-surface-container-lowest p-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={item.imageUrl}
                        alt={item.label}
                        className="h-9 w-9 rounded-lg border border-outline-variant/60 object-cover shrink-0 bg-white"
                      />
                      <div className="min-w-0">
                        <p className="text-body-sm font-medium text-on-surface truncate">{item.label}</p>
                        <p className="text-body-xs text-on-surface-variant truncate">
                          Matches: {item.keywords.join(', ')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveCustomIcon(item.id, item.label)}
                      aria-label={`Remove ${item.label} icon`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-text-danger transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Maintenance */}
      <Card variant="outlined">
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <span className="w-8 h-8 rounded-lg bg-peach text-on-peach flex items-center justify-center shrink-0" aria-hidden="true">
              <Database className="h-4 w-4" />
            </span>
            <span className="text-title-md font-title text-on-surface">Maintenance</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <Toggle
            checked={settings.maintenanceMode}
            onChange={handleMaintenanceToggle}
            label="Maintenance mode"
            description={
              settings.maintenanceMode
                ? 'App is in maintenance mode. Only Super Admin can access.'
                : 'App is operational for all users.'
            }
          />
          <Input
            label="Maintenance notice message"
            placeholder="SubTrack is currently undergoing scheduled maintenance. Please check back shortly."
            value={settings.maintenanceMessage}
            onChange={(e) =>
              setSettings((prev) => ({ ...prev, maintenanceMessage: e.target.value }))
            }
            disabled={savingMaintenance}
          />
          {settings.maintenanceMode && (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={savingMaintenance}
                onClick={() => void applyMaintenanceChange(true, settings.maintenanceMessage)}
              >
                Update notice message
              </Button>
            </div>
          )}
          <StateBanner
            variant="warning"
            title="Warning"
            description="Enabling maintenance mode will prevent all members from accessing the application. Only the Super Admin will be able to log in."
            className="mt-gutter-md"
          />
        </CardContent>
      </Card>

      {/* Maintenance confirmation modal */}
      <Modal
        open={showMaintenanceConfirm}
        onClose={() => setShowMaintenanceConfirm(false)}
        title="Enable Maintenance Mode?"
        description="This will prevent all members from accessing the app. Only Super Admin can log in."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setShowMaintenanceConfirm(false)}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmMaintenance}
              className="w-full sm:w-auto"
            >
              Enable Maintenance Mode
            </Button>
          </>
        }
      >
        <p className="text-body-sm text-on-surface-variant">
          Members will see a maintenance notice until you turn maintenance mode off.
        </p>
      </Modal>

      {/* About */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <span className="w-8 h-8 rounded-lg bg-cream text-on-cream flex items-center justify-center shrink-0" aria-hidden="true">
              <Info className="h-4 w-4" />
            </span>
            <span className="text-title-md font-title text-on-surface">About</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md text-sm">
            <div>
              <p className="text-on-surface-variant">Version</p>
              <p className="text-on-surface font-medium">{APP_VERSION}</p>
            </div>
            <div>
              <p className="text-on-surface-variant">Build</p>
              <p className="text-on-surface font-medium break-all">
                {__BUILD_DATE__} · {APP_BUILD_ID.slice(0, 12)}
              </p>
            </div>
            <div>
              <p className="text-on-surface-variant">Environment</p>
              <p className="text-on-surface font-medium">{environment}</p>
            </div>
            <div>
              <p className="text-on-surface-variant">Super Admin</p>
              <p className="text-on-surface font-medium">{user?.email || 'owner@subtrack.app'}</p>
            </div>
          </div>
          <div className="pt-gutter-md border-t border-outline-variant">
            <p className="text-body-sm text-on-surface-variant">
              {APP_NAME} is a private group expense sharing application designed for simplicity and privacy.
              Built with React, TypeScript, and Vanilla CSS.
            </p>
          </div>
        </CardContent>
      </Card>
    </PageWrap>
  );
};
