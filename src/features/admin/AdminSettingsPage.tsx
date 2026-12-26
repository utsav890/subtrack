import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Input, Toggle } from '../../components/ui/FormControls';
import { Shield, Bell, Database, Globe, Info } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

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

  const handleSave = (section: string) => {
    // In real app, save to backend
    showToast({ variant: 'success', title: `${section} settings saved` });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Settings"
        subtitle="Configure application settings"
        actions={
          <Button variant="secondary" onClick={() => handleSave('All')}>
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
            onChange={(e) => setSettings((prev) => ({ ...prev, appName: e.target.value }))}
          />
          <Input
            label="Description"
            value={settings.appDescription}
            onChange={(e) => setSettings((prev) => ({ ...prev, appDescription: e.target.value }))}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <Input
              label="Default Currency"
              value={settings.defaultCurrency}
              onChange={(e) => setSettings((prev) => ({ ...prev, defaultCurrency: e.target.value }))}
            />
            <Input
              label="Session Timeout (days)"
              type="number"
              min="1"
              max="365"
              value={settings.sessionTimeout.toString()}
              onChange={(e) => setSettings((prev) => ({ ...prev, sessionTimeout: parseInt(e.target.value) || 30 }))}
            />
          </div>
          <Button onClick={() => handleSave('General')}>Save General Settings</Button>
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
            onChange={(checked) => setSettings((prev) => ({ ...prev, allowRegistration: checked }))}
            label="Allow new user registration"
            description="Enable public registration for new members"
          />
          <Toggle
            checked={settings.requireEmailVerification}
            onChange={(checked) => setSettings((prev) => ({ ...prev, requireEmailVerification: checked }))}
            label="Require email verification"
            description="New users must verify their email before accessing the app"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <Input
              label="Max Groups Per User"
              type="number"
              min="1"
              max="100"
              value={settings.maxGroupsPerUser.toString()}
              onChange={(e) => setSettings((prev) => ({ ...prev, maxGroupsPerUser: parseInt(e.target.value) || 10 }))}
            />
            <Input
              label="Max Members Per Group"
              type="number"
              min="2"
              max="100"
              value={settings.maxMembersPerGroup.toString()}
              onChange={(e) => setSettings((prev) => ({ ...prev, maxMembersPerGroup: parseInt(e.target.value) || 20 }))}
            />
          </div>
          <Button onClick={() => handleSave('User Management')}>Save User Settings</Button>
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
            onChange={(checked) => setSettings((prev) => ({ ...prev, enableNotifications: checked }))}
            label="Enable push notifications"
            description="Send in-app notifications for expenses and settlements"
          />
          <Toggle
            checked={settings.enableEmailSummaries}
            onChange={(checked) => setSettings((prev) => ({ ...prev, enableEmailSummaries: checked }))}
            label="Enable email summaries"
            description="Send weekly email summaries of balances and activity"
          />
          <Button onClick={() => handleSave('Notifications')}>Save Notification Settings</Button>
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
          <Toggle
            checked={settings.maintenanceMode}
            onChange={(checked) => setSettings((prev) => ({ ...prev, maintenanceMode: checked }))}
            label="Maintenance mode"
            description="Put the app in maintenance mode. Only Super Admin can access."
          />
          <div className="p-gutter-md bg-warning-container/10 rounded-lg border border-warning/30">
            <p className="text-label-md font-label text-warning">⚠️ Warning</p>
            <p className="text-body-sm text-on-surface-variant mt-1">
              Enabling maintenance mode will prevent all members from accessing the application.
              Only the Super Admin will be able to log in.
            </p>
          </div>
          <Button variant="destructive" onClick={() => handleSave('Maintenance')}>
            {settings.maintenanceMode ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
          </Button>
        </CardContent>
      </Card>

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
              <p className="text-on-surface font-medium">1.0.0</p>
            </div>
            <div>
              <p className="text-on-surface-variant">Build</p>
              <p className="text-on-surface font-medium">2026.12.14</p>
            </div>
            <div>
              <p className="text-on-surface-variant">Environment</p>
              <p className="text-on-surface font-medium">Development</p>
            </div>
            <div>
              <p className="text-on-surface-variant">Super Admin</p>
              <p className="text-on-surface font-medium">{user?.email || 'owner@subtrack.app'}</p>
            </div>
          </div>
          <div className="pt-gutter-md border-t border-outline-variant">
            <p className="text-body-sm text-on-surface-variant">
              SubTrack is a private group expense sharing application designed for simplicity and privacy.
              Built with React, TypeScript, and Tailwind CSS.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};