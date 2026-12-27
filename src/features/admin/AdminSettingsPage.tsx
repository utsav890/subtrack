import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Input, Select, Toggle } from '../../components/ui/FormControls';
import { Shield, Bell, Database, Globe, Info } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { APP_VERSION, APP_NAME } from '../../lib/appVersion';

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

export const AdminSettingsPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [settings, setSettings] = useState({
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
    sessionTimeout: 30, // days
  });
  const [initialSettings, setInitialSettings] = useState(settings);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showMaintenanceConfirm, setShowMaintenanceConfirm] = useState(false);
  const [unloadListenerAdded, setUnloadListenerAdded] = useState(false);

  const originalSettingsRef = useRef(settings);

  // Detect environment
  const isProduction = import.meta.env.PROD;
  const environment = isProduction ? 'Production' : 'Development';

  // Dirty state: any difference from initial
  const isDirty = useMemo(() => {
    return JSON.stringify(settings) !== JSON.stringify(initialSettings);
  }, [settings, initialSettings]);

  useEffect(() => {
    setInitialSettings(settings);
    originalSettingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    if (isDirty && !unloadListenerAdded) {
      window.addEventListener('beforeunload', handleBeforeUnload);
      setUnloadListenerAdded(true);
    } else if (!isDirty && unloadListenerAdded) {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      setUnloadListenerAdded(false);
    }
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty, unloadListenerAdded]);

  // Validate session timeout
  useEffect(() => {
    const newErrors: Record<string, string> = {};
    if (settings.sessionTimeout < 1) {
      newErrors.sessionTimeout = 'Session timeout must be at least 1 day';
    } else if (settings.sessionTimeout > 365) {
      newErrors.sessionTimeout = 'Session timeout cannot exceed 365 days';
    }
    setErrors(newErrors);
  }, [settings.sessionTimeout]);

  const handleInputChange = useCallback(
    (key: string, value: string | number | boolean) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
      setErrors((prev) => ({ ...prev, [key]: '' }));
    },
    [],
  );

  const handleSave = useCallback(
    (section: string) => {
      // Validate before saving
      if (section === 'General' && errors.sessionTimeout) {
        showToast({ variant: 'error', title: 'Please fix session timeout before saving' });
        return;
      }
      setInitialSettings(settings);
      showToast({ variant: 'success', title: `${section} settings saved` });
    },
    [settings, errors, showToast],
  );

  const handleMaintenanceToggle = () => {
    if (settings.maintenanceMode) {
      // Turning off — just do it
      setSettings((prev) => ({ ...prev, maintenanceMode: false }));
      setShowMaintenanceConfirm(false);
    } else {
      // Turning on — require confirmation
      setShowMaintenanceConfirm(true);
    }
  };

  const confirmMaintenance = () => {
    setSettings((prev) => ({ ...prev, maintenanceMode: true }));
    setShowMaintenanceConfirm(false);
    showToast({ variant: 'warning', title: 'Maintenance mode enabled' });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-gutter-lg">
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
            <Globe className="h-5 w-5 text-on-surface-variant" />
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
              error={errors.sessionTimeout ? errors.sessionTimeout : undefined}
            />
            {errors.sessionTimeout && (
              <p className="text-xs text-danger" role="alert">
                {errors.sessionTimeout}
              </p>
            )}
          </div>
          <Button
            disabled={!isDirty}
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
            <Shield className="h-5 w-5 text-on-surface-variant" />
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
            />
          </div>
          <Button
            disabled={!isDirty}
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
            <Bell className="h-5 w-5 text-on-surface-variant" />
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
            disabled={!isDirty}
            onClick={() => handleSave('Notifications')}
            className="w-full sm:w-auto"
          >
            Save Notification Settings
          </Button>
        </CardContent>
      </Card>

      {/* Maintenance */}
      <Card variant="outlined">
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <Database className="h-5 w-5 text-warning" />
            <span className="text-title-md font-title text-warning">Maintenance</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-gutter-md">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-body-sm font-medium text-on-surface">
                Maintenance mode
              </p>
              <p className="text-body-sm text-on-surface-variant">
                {settings.maintenanceMode
                  ? 'App is in maintenance mode. Only Super Admin can access.'
                  : 'App is operational for all users.'}
              </p>
            </div>
            <Button
              variant={
                settings.maintenanceMode ? 'destructive' : 'secondary'
              }
              onClick={handleMaintenanceToggle}
              className="w-auto"
            >
              {settings.maintenanceMode ? 'Disable' : 'Enable'}
            </Button>
          </div>
          <div className="p-gutter-md bg-warning-container/10 rounded-lg border border-warning/30 mt-gutter-md">
            <p className="text-label-sm font-label text-warning">⚠️ Warning</p>
            <p className="text-body-sm text-on-surface-variant mt-1">
              Enabling maintenance mode will prevent all members from accessing the application.
              Only the Super Admin will be able to log in.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Maintenance confirmation modal */}
      {showMaintenanceConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setShowMaintenanceConfirm(false)}
            aria-hidden="true"
          />
          <div
            className="relative bg-surface-container-lowest rounded-xl border border-outline-variant p-gutter-lg shadow-xl w-full max-w-md"
          >
            <h3 className="text-title-md font-title text-on-surface mb-gutter-md">
              Enable Maintenance Mode?
            </h3>
            <p className="text-body-sm text-on-surface-variant mb-gutter-lg">
              This will prevent all members from accessing the app. Only Super Admin can log in.
            </p>
            <div className="flex items-center gap-gutter-sm">
              <Button
                variant="secondary"
                onClick={() => setShowMaintenanceConfirm(false)}
                className="w-auto"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={confirmMaintenance}
                className="w-auto"
              >
                Enable Maintenance Mode
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* About */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-gutter-sm">
            <Info className="h-5 w-5 text-on-surface-variant" />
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
              <p className="text-on-surface font-medium">
                {import.meta.env.VITE_BUILD_DATE || '—'}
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
    </div>
  );
};
