import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MemberProfilePage } from './MemberProfilePage';
import { apiClient } from '../../services/apiClient';
import { createCroppedAvatarBlob, loadImageFromFile } from './profile/avatarCrop';

const mocks = vi.hoisted(() => {
  const baseUser = {
    id: 'usr_1',
    email: 'utsav@example.com',
    name: 'Utsav Sachan',
    avatar: undefined as string | undefined,
    role: 'member',
    themePreference: 'light' as 'light' | 'dark' | 'system',
    createdAt: '2025-01-15T10:00:00.000Z',
    updatedAt: '2025-01-15T10:00:00.000Z',
  };
  return {
    baseUser,
    user: { ...baseUser },
    showToast: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
    updateThemePreference: vi.fn().mockResolvedValue(undefined),
    updateCurrentUser: vi.fn(),
  };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: mocks.user,
    logout: mocks.logout,
    updateThemePreference: mocks.updateThemePreference,
    updateCurrentUser: mocks.updateCurrentUser,
  }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));

vi.mock('../../lib/appVersion', () => ({
  APP_VERSION: '1.0.2',
  APP_BUILD_ID: 'abc123456789',
  APP_BUILD_DATE: '2026-12-29',
  APP_NAME: 'SubTrack',
}));

vi.mock('./profile/avatarCrop', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./profile/avatarCrop')>();
  return {
    ...actual,
    loadImageFromFile: vi.fn(),
    createCroppedAvatarBlob: vi.fn(),
  };
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let paymentProfileCalls = 0;

function setupApiMocks() {
  paymentProfileCalls = 0;
  vi.spyOn(apiClient, 'getMyPaymentProfile').mockImplementation(async () => {
    paymentProfileCalls += 1;
    return {
      profile: {
        upiHandle: 'utsav@okicici',
        qrCodeUrl: paymentProfileCalls === 1 ? null : 'https://cdn.example/qr.png',
      },
    } as any;
  });
  vi.spyOn(apiClient, 'updateMyPaymentProfile').mockImplementation(async (upiHandle) => ({
    profile: { upiHandle, qrCodeUrl: null },
  }) as any);
  vi.spyOn(apiClient, 'uploadMyQrCode').mockResolvedValue({ qrCodeUrl: 'https://cdn/qr.png' } as any);
  vi.spyOn(apiClient, 'deleteMyQrCode').mockResolvedValue({ success: true } as any);
  vi.spyOn(apiClient, 'uploadMyAvatar').mockResolvedValue({ avatarUrl: 'https://cdn.example/avatar.jpg' } as any);
  vi.spyOn(apiClient, 'updateProfile').mockImplementation(async (data: any) => ({
    user: {
      ...mocks.user,
      ...(data.name ? { name: data.name } : {}),
      ...(data.avatarUrl !== undefined ? { avatar: data.avatarUrl ?? undefined } : {}),
      ...(data.themePreference ? { themePreference: data.themePreference } : {}),
    },
  }) as any);
  vi.spyOn(apiClient, 'getMyNotificationPreferences').mockResolvedValue({
    preferences: { pushNotifications: true, weeklyEmailSummaries: false, settlementReminders: true },
  } as any);
  vi.spyOn(apiClient, 'updateMyNotificationPreferences').mockImplementation(async (prefs) => ({
    preferences: prefs,
  }) as any);
  vi.spyOn(apiClient, 'deleteMyAccount').mockResolvedValue({ success: true } as any);
  vi.mocked(loadImageFromFile).mockResolvedValue({
    src: 'blob:preview',
    naturalWidth: 600,
    naturalHeight: 400,
    width: 600,
    height: 400,
  } as any);
  vi.mocked(createCroppedAvatarBlob).mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }));
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/member/profile']}>
      <Routes>
        <Route path="/member/profile" element={<MemberProfilePage />} />
        <Route path="/login" element={<div>Login route</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.user = { ...mocks.baseUser };
  mocks.showToast.mockReset();
  mocks.logout.mockClear();
  mocks.updateThemePreference.mockReset();
  mocks.updateThemePreference.mockResolvedValue(undefined);
  mocks.updateCurrentUser.mockReset();
  vi.restoreAllMocks();
  setupApiMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('MemberProfilePage', () => {
  it('validates the display name, disables Save when clean, and saves changes', async () => {
    const updateSpy = vi.spyOn(apiClient, 'updateProfile');
    renderPage();
    const nameInput = await screen.findByLabelText(/Display Name/);
    const saveButton = screen.getByRole('button', { name: 'Save Changes' });

    expect((nameInput as HTMLInputElement).value).toBe('Utsav Sachan');
    expect(screen.getByLabelText(/Email/)).toHaveAttribute('readonly');
    expect(saveButton).toBeDisabled();

    fireEvent.change(nameInput, { target: { value: '   ' } });
    fireEvent.blur(nameInput);
    expect(await screen.findByText('Display name is required.')).toBeInTheDocument();
    expect(saveButton).toBeDisabled();

    fireEvent.change(nameInput, { target: { value: 'Utsav S' } });
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(saveButton).not.toBeDisabled();
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({ name: 'Utsav S' });
    });
    expect(await screen.findByText('Profile updated successfully.')).toBeInTheDocument();
    expect(mocks.showToast).toHaveBeenCalledWith({ variant: 'success', title: 'Profile updated' });
    expect(saveButton).toBeDisabled();

    updateSpy.mockRejectedValueOnce(new Error('Network down'));
    fireEvent.change(nameInput, { target: { value: 'Utsav Again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('Profile not saved')).toBeInTheDocument();
    expect(screen.getByText('Network down')).toBeInTheDocument();
  });

  it('validates avatar files, crops, shows upload progress and resets to initials', async () => {
    const uploadSpy = vi.spyOn(apiClient, 'uploadMyAvatar');
    renderPage();
    await screen.findByLabelText(/Display Name/);

    const fileInput = screen.getByLabelText('Upload profile photo file');
    fireEvent.change(fileInput, {
      target: { files: [new File(['x'], 'photo.gif', { type: 'image/gif' })] },
    });
    expect(await screen.findByText('Only PNG, JPG or WebP images are allowed.')).toBeInTheDocument();
    expect(uploadSpy).not.toHaveBeenCalled();
    expect(screen.queryByText('Crop profile photo')).not.toBeInTheDocument();

    const pending = deferred<{ avatarUrl: string }>();
    uploadSpy.mockImplementationOnce((_file, onProgress) => {
      onProgress?.(42);
      return pending.promise as any;
    });

    fireEvent.change(fileInput, {
      target: { files: [new File(['x'], 'photo.png', { type: 'image/png' })] },
    });
    expect(await screen.findByText('Crop profile photo')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Zoom photo'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this photo' }));

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1);
    });
    expect(uploadSpy.mock.calls[0][0]).toBeInstanceOf(Blob);
    const progress = await screen.findByRole('progressbar', {
      name: 'Profile photo upload progress',
    });
    expect(progress).toHaveAttribute('aria-valuenow', '42');

    pending.resolve({ avatarUrl: 'https://cdn.example/avatar.jpg' });
    await waitFor(() => {
      expect(mocks.showToast).toHaveBeenCalledWith({
        variant: 'success',
        title: 'Profile photo uploaded',
      });
    });
    await waitFor(() => {
      expect(screen.queryByText('Crop profile photo')).not.toBeInTheDocument();
    });

    const updateSpy = vi.spyOn(apiClient, 'updateProfile');
    fireEvent.click(screen.getByRole('button', { name: 'Reset to initials' }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({ avatarUrl: null });
    });
    expect(mocks.showToast).toHaveBeenCalledWith({
      variant: 'success',
      title: 'Avatar reset to initials',
    });
  });

  it('validates UPI, saves and copies it, and uploads and removes the QR code', async () => {
    const updateUpiSpy = vi.spyOn(apiClient, 'updateMyPaymentProfile');
    const uploadQrSpy = vi.spyOn(apiClient, 'uploadMyQrCode');
    const deleteQrSpy = vi.spyOn(apiClient, 'deleteMyQrCode');
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage();

    const upiInput = await screen.findByLabelText(/UPI ID/);
    await waitFor(() => {
      expect((upiInput as HTMLInputElement).value).toBe('utsav@okicici');
    });
    expect(screen.getByRole('button', { name: 'Save Payment Details' })).toBeDisabled();

    fireEvent.change(upiInput, { target: { value: 'not a upi' } });
    fireEvent.blur(upiInput);
    expect(await screen.findByText('UPI ID cannot contain spaces.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Payment Details' })).toBeDisabled();

    fireEvent.change(upiInput, { target: { value: 'badformat' } });
    expect(await screen.findByText('Enter a UPI ID like name@okicici.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy UPI ID' })).toBeDisabled();

    fireEvent.change(upiInput, { target: { value: 'new@okaxis' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Payment Details' }));
    await waitFor(() => {
      expect(updateUpiSpy).toHaveBeenCalledWith('new@okaxis');
    });
    expect(await screen.findByText('Payment details saved.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Copy UPI ID' }));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('new@okaxis');
    });
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();

    // QR code validation, upload, preview and confirmed removal.
    const qrInput = screen.getByLabelText('Upload QR code file');
    fireEvent.change(qrInput, {
      target: { files: [new File(['x'], 'qr.gif', { type: 'image/gif' })] },
    });
    expect(await screen.findByText('Only PNG, JPG or WebP images are allowed.')).toBeInTheDocument();
    expect(uploadQrSpy).not.toHaveBeenCalled();

    fireEvent.change(qrInput, {
      target: { files: [new File(['x'], 'qr.png', { type: 'image/png' })] },
    });
    await waitFor(() => {
      expect(uploadQrSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByAltText('Your payment QR code preview')).toHaveAttribute(
      'src',
      'https://cdn.example/qr.png',
    );
    expect(screen.getByLabelText('Replace QR code file')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove QR code' }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(deleteQrSpy).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByText(/Remove your payment QR code/)).not.toBeInTheDocument();
    });

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove QR code' }));
    await waitFor(() => {
      expect(deleteQrSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Payment QR code removed.')).toBeInTheDocument();
    expect(screen.queryByAltText('Your payment QR code preview')).not.toBeInTheDocument();
  });

  it('applies Light, Dark and System themes through the auth context', async () => {
    renderPage();
    await screen.findByLabelText(/Display Name/);

    fireEvent.click(screen.getByRole('radio', { name: /System/ }));
    await waitFor(() => {
      expect(mocks.updateThemePreference).toHaveBeenCalledWith('system');
    });
    fireEvent.click(screen.getByRole('radio', { name: /Dark/ }));
    await waitFor(() => {
      expect(mocks.updateThemePreference).toHaveBeenCalledWith('dark');
    });

    // Re-render with the saved dark preference, then switch back to Light.
    cleanup();
    mocks.user = { ...mocks.baseUser, themePreference: 'dark' };
    renderPage();
    await screen.findByLabelText(/Display Name/);
    fireEvent.click(screen.getByRole('radio', { name: /Light/ }));
    await waitFor(() => {
      expect(mocks.updateThemePreference).toHaveBeenCalledWith('light');
    });

    mocks.updateThemePreference.mockRejectedValueOnce(new Error('Save failed'));
    fireEvent.click(screen.getByRole('radio', { name: /System/ }));
    expect(await screen.findByText('Theme preference not saved')).toBeInTheDocument();
    expect(screen.getByText('Save failed')).toBeInTheDocument();
  });

  it('saves notification preferences only after backend confirmation and handles permission denial', async () => {
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: vi.fn() });
    const updatePrefsSpy = vi.spyOn(apiClient, 'updateMyNotificationPreferences');
    renderPage();

    const push = await screen.findByRole('checkbox', { name: /Push notifications/ });
    const weekly = screen.getByRole('checkbox', { name: /Weekly email summaries/ });
    const reminders = screen.getByRole('checkbox', { name: /Settlement reminders/ });
    expect(push).toHaveAttribute('aria-checked', 'true');
    expect(weekly).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Blocked in browser settings')).toBeInTheDocument();

    const pending = deferred<{ preferences: any }>();
    updatePrefsSpy.mockReturnValueOnce(pending.promise as any);
    fireEvent.click(weekly);
    expect(await screen.findByText('Saving…')).toBeInTheDocument();
    expect(screen.queryByText('Notification preferences saved.')).not.toBeInTheDocument();
    expect(weekly).toHaveAttribute('aria-checked', 'false');

    pending.resolve({
      preferences: { pushNotifications: true, weeklyEmailSummaries: true, settlementReminders: true },
    });
    await waitFor(() => {
      expect(weekly).toHaveAttribute('aria-checked', 'true');
    });
    expect(await screen.findByText('Notification preferences saved.')).toBeInTheDocument();
    expect(updatePrefsSpy).toHaveBeenCalledWith({
      pushNotifications: true,
      weeklyEmailSummaries: true,
      settlementReminders: true,
    });

    // Failure keeps the old value and shows an error, with no saved state.
    updatePrefsSpy.mockRejectedValueOnce(new Error('Server unavailable'));
    fireEvent.click(reminders);
    expect(await screen.findByText('Server unavailable')).toBeInTheDocument();
    expect(reminders).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByText('Notification preferences saved.')).not.toBeInTheDocument();

    // Turning push off is allowed even when the browser blocks notifications.
    updatePrefsSpy.mockResolvedValueOnce({
      preferences: { pushNotifications: false, weeklyEmailSummaries: true, settlementReminders: true },
    } as any);
    fireEvent.click(push);
    await waitFor(() => {
      expect(push).toHaveAttribute('aria-checked', 'false');
    });

    const callsBeforeBlocked = updatePrefsSpy.mock.calls.length;
    fireEvent.click(push);
    expect(
      await screen.findByText(/Browser notifications are blocked/),
    ).toBeInTheDocument();
    expect(updatePrefsSpy.mock.calls.length).toBe(callsBeforeBlocked);
  });

  it('requires password and DELETE text before deleting an account, then logs out', async () => {
    const deleteSpy = vi.spyOn(apiClient, 'deleteMyAccount');
    renderPage();
    await screen.findByLabelText(/Display Name/);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Account' }));
    expect(await screen.findByRole('heading', { name: 'Delete Account' })).toBeInTheDocument();
    const confirmButton = screen.getByRole('button', { name: 'Delete My Account' });
    expect(confirmButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Current password/), {
      target: { value: 'secret123' },
    });
    fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/), {
      target: { value: 'delete' },
    });
    expect(confirmButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Type DELETE to confirm/), {
      target: { value: 'DELETE' },
    });
    expect(confirmButton).not.toBeDisabled();

    deleteSpy.mockRejectedValueOnce(new Error('You have outstanding settlements.'));
    fireEvent.click(confirmButton);
    expect(await screen.findByText('You have outstanding settlements.')).toBeInTheDocument();
    expect(mocks.logout).not.toHaveBeenCalled();

    fireEvent.click(confirmButton);
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith({ password: 'secret123', confirmation: 'DELETE' });
    });
    await waitFor(() => {
      expect(mocks.logout).toHaveBeenCalled();
    });
    expect(await screen.findByText('Login route')).toBeInTheDocument();
  });

  it('hides account deletion for the protected Super Admin account', async () => {
    mocks.user = { ...mocks.baseUser, role: 'super_admin' };
    renderPage();
    await screen.findByLabelText(/Display Name/);

    expect(await screen.findByText('Protected account')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Account' })).not.toBeInTheDocument();
    expect(screen.getByText(/cannot be deleted/i)).toBeInTheDocument();
  });

  it('asks for confirmation before signing out, clears the session and goes to login', async () => {
    renderPage();
    await screen.findByLabelText(/Display Name/);

    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    expect(await screen.findByRole('heading', { name: 'Sign out?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Sign out?' })).not.toBeInTheDocument();
    });
    expect(mocks.logout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    await screen.findByRole('heading', { name: 'Sign out?' });
    const buttons = screen.getAllByRole('button', { name: 'Sign Out' });
    fireEvent.click(buttons[buttons.length - 1]);

    await waitFor(() => {
      expect(mocks.logout).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Login route')).toBeInTheDocument();
  });
});
