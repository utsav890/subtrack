import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AdminSettingsPage } from './AdminSettingsPage';

const showToast = vi.fn();

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'admin@subtrack.app' } }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast }),
}));

vi.mock('../../lib/appVersion', () => ({
  APP_VERSION: '1.0.0+abc1234',
  APP_BUILD_ID: 'abc123456789',
  APP_NAME: 'SubTrack',
}));

vi.stubGlobal('__BUILD_DATE__', '2026-12-28');

describe('AdminSettingsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    showToast.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('enables section and Save All buttons when edited and persists saved settings', () => {
    render(<AdminSettingsPage />);

    const saveAllBtn = screen.getByRole('button', { name: 'Save All' });
    const saveGeneralBtn = screen.getByRole('button', { name: 'Save General Settings' });
    const saveUserBtn = screen.getByRole('button', { name: 'Save User Settings' });
    const saveNotifBtn = screen.getByRole('button', { name: 'Save Notification Settings' });

    expect(saveAllBtn).toBeDisabled();
    expect(saveGeneralBtn).toBeDisabled();
    expect(saveUserBtn).toBeDisabled();
    expect(saveNotifBtn).toBeDisabled();

    const appNameInput = screen.getByLabelText('Application Name');
    fireEvent.change(appNameInput, { target: { value: 'SubTrack Pro' } });

    expect(saveAllBtn).toBeEnabled();
    expect(saveGeneralBtn).toBeEnabled();
    expect(saveUserBtn).toBeDisabled();
    expect(saveNotifBtn).toBeDisabled();

    fireEvent.click(saveGeneralBtn);

    expect(showToast).toHaveBeenCalledWith({
      variant: 'success',
      title: 'General settings saved',
    });
    expect(saveAllBtn).toBeDisabled();
    expect(saveGeneralBtn).toBeDisabled();
    expect(JSON.parse(localStorage.getItem('subtrack_admin_settings') || '{}').appName).toBe(
      'SubTrack Pro',
    );
  });

  it('saves all modified sections when Save All is clicked', () => {
    render(<AdminSettingsPage />);

    const saveAllBtn = screen.getByRole('button', { name: 'Save All' });
    const saveNotifBtn = screen.getByRole('button', { name: 'Save Notification Settings' });

    const emailSummariesToggle = screen.getByRole('switch', {
      name: /Enable email summaries/i,
    });
    fireEvent.click(emailSummariesToggle);

    expect(saveAllBtn).toBeEnabled();
    expect(saveNotifBtn).toBeEnabled();

    fireEvent.click(saveAllBtn);

    expect(showToast).toHaveBeenCalledWith({
      variant: 'success',
      title: 'All settings saved',
    });
    expect(saveAllBtn).toBeDisabled();
    expect(saveNotifBtn).toBeDisabled();
    expect(
      JSON.parse(localStorage.getItem('subtrack_admin_settings') || '{}').enableEmailSummaries,
    ).toBe(true);
  });
});
