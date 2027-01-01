import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminUsersPage } from './AdminUsersPage';
import { apiClient } from '../../services/apiClient';

const showToast = vi.fn();

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'usr_sa', name: 'Utsav Sachan' } }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast }),
}));

const users = [
  {
    id: 'usr_sa',
    email: 'owner@subtrack.app',
    name: 'Utsav Sachan',
    avatar: undefined,
    role: 'super_admin',
    status: 'active',
    createdAt: '2025-01-15T10:00:00.000Z',
    updatedAt: '2025-01-15T10:00:00.000Z',
  },
  {
    id: 'usr_test',
    email: 'test@subtrack.dev',
    name: 'Utsav Test',
    avatar: undefined,
    role: 'super_admin',
    status: 'active',
    createdAt: '2025-01-20T10:00:00.000Z',
    updatedAt: '2025-01-20T10:00:00.000Z',
  },
  {
    id: 'usr_rahul',
    email: 'rahul@example.in',
    name: 'Rahul',
    avatar: undefined,
    role: 'member',
    status: 'active',
    createdAt: '2025-02-01T10:00:00.000Z',
    updatedAt: '2025-02-01T10:00:00.000Z',
  },
  {
    id: 'usr_long',
    email: 'alexandria.longname@example.in',
    name: 'Alexandria Catherine Longname-With-Many-Parts',
    avatar: undefined,
    role: 'member',
    status: 'active',
    createdAt: '2025-02-20T10:00:00.000Z',
    updatedAt: '2025-02-20T10:00:00.000Z',
  },
  {
    id: 'usr_zara',
    email: 'zara@example.in',
    name: 'Zara Khan',
    avatar: undefined,
    role: 'member',
    status: 'inactive',
    createdAt: '2025-03-10T10:00:00.000Z',
    updatedAt: '2025-03-10T10:00:00.000Z',
  },
];

const rahulDetail = {
  user: {
    id: 'usr_rahul',
    email: 'rahul@example.in',
    name: 'Rahul',
    role: 'MEMBER',
    avatarUrl: null,
    emailVerified: true,
    createdAt: '2025-02-01T10:00:00.000Z',
    updatedAt: '2025-02-01T10:00:00.000Z',
    status: 'active',
    groupMembers: [
      { role: 'ADMIN', group: { id: 'g1', name: 'Weekend Crew' } },
      { role: 'MEMBER', group: { id: 'g2', name: 'Goa Trip' } },
    ],
    _count: { groupMembers: 2, createdExpenses: 3 },
  },
  activity: {
    expensesCreated: 3,
    expensesPaid: 2,
    settlementsTotal: 4,
    settlementsCompleted: 3,
    lastActivity: {
      timestamp: '2026-12-10T20:05:00.000Z',
      action: 'added expense',
      target: 'Dinner at The Black Pearl',
    },
  },
};

const emptyDetail = {
  user: {
    id: 'usr_zara',
    email: 'zara@example.in',
    name: 'Zara Khan',
    role: 'MEMBER',
    avatarUrl: null,
    emailVerified: true,
    createdAt: '2025-03-10T10:00:00.000Z',
    status: 'inactive',
    groupMembers: [],
    _count: { groupMembers: 0, createdExpenses: 0 },
  },
  activity: {
    expensesCreated: 0,
    expensesPaid: 0,
    settlementsTotal: 0,
    settlementsCompleted: 0,
    lastActivity: null,
  },
};

function setupMocks() {
  vi.spyOn(apiClient, 'adminListUsers').mockResolvedValue(users as any);
  vi.spyOn(apiClient, 'adminSuspendUser').mockResolvedValue({ success: true } as any);
  vi.spyOn(apiClient, 'adminActivateUser').mockResolvedValue({ success: true } as any);
  vi.spyOn(apiClient, 'adminResetPassword').mockResolvedValue({
    success: true,
    message: 'Password reset successful',
  } as any);
  vi.spyOn(apiClient, 'adminGetUserDetail').mockImplementation(async (userId: string) => {
    if (userId === 'usr_rahul') return rahulDetail as any;
    return emptyDetail as any;
  });
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminUsersPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  showToast.mockReset();
  vi.restoreAllMocks();
  setupMocks();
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
});

describe('AdminUsersPage', () => {
  it('shows compact user cards with labels, status, protection badges and no actions for protected accounts', async () => {
    renderPage();

    expect(await screen.findByText('Rahul')).toBeInTheDocument();
    expect(screen.getByText('rahul@example.in')).toBeInTheDocument();
    expect(screen.getAllByText(/Joined/).length).toBe(5);
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.getByText('Suspended')).toBeInTheDocument();

    // Super Admin badges and the "You" badge are kept.
    expect(screen.getAllByText('Super Admin')).toHaveLength(2);
    expect(screen.getByText('You')).toBeInTheDocument();

    // Non-protected users get labelled actions.
    expect(screen.getByRole('button', { name: 'Suspend Rahul' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset password for Rahul' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activate Zara Khan' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View details for Rahul' })).toBeInTheDocument();

    // Protected super admin accounts never expose suspend or reset actions.
    expect(screen.queryByRole('button', { name: /Suspend Utsav Test/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reset password for Utsav Test/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Suspend Utsav Sachan/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('Protected account')).toHaveLength(2);
  });

  it('combines search, filters and sorting on the real user list', async () => {
    renderPage();
    await screen.findByText('Rahul');

    const order = () =>
      screen
        .getAllByRole('button', { name: /^View details for / })
        .map((button) => button.getAttribute('aria-label'));

    expect(order()).toEqual([
      'View details for Zara Khan',
      'View details for Alexandria Catherine Longname-With-Many-Parts',
      'View details for Rahul',
      'View details for Utsav Test',
      'View details for Utsav Sachan',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Sort users: Newest joined' }));
    fireEvent.click(screen.getByRole('option', { name: 'Oldest joined' }));
    expect(order()[0]).toBe('View details for Utsav Sachan');

    fireEvent.click(screen.getByRole('button', { name: 'Sort users: Oldest joined' }));
    fireEvent.click(screen.getByRole('option', { name: 'Alphabetical' }));
    expect(order()[0]).toBe('View details for Alexandria Catherine Longname-With-Many-Parts');

    fireEvent.click(screen.getByRole('button', { name: /Suspended users/ }));
    expect(order()).toEqual(['View details for Zara Khan']);

    fireEvent.click(screen.getByRole('button', { name: /Super Admins/ }));
    expect(order()).toEqual(['View details for Utsav Sachan', 'View details for Utsav Test']);

    fireEvent.click(screen.getByRole('button', { name: /All users/ }));
    fireEvent.change(screen.getByLabelText('Search users'), { target: { value: 'rahul' } });
    expect(order()).toEqual(['View details for Rahul']);

    fireEvent.click(screen.getByRole('button', { name: /Suspended users/ }));
    expect(await screen.findByText('No users found')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Clear/ })[0]);
    expect(order()).toHaveLength(5);
  });

  it('suspends and activates users with confirmation and no duplicate calls', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const suspendSpy = vi.spyOn(apiClient, 'adminSuspendUser');
    const activateSpy = vi.spyOn(apiClient, 'adminActivateUser');
    renderPage();
    await screen.findByText('Rahul');

    fireEvent.click(screen.getByRole('button', { name: 'Suspend Rahul' }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(suspendSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Suspend Rahul' })).toBeInTheDocument();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Suspend Rahul' }));
    await waitFor(() => {
      expect(suspendSpy).toHaveBeenCalledTimes(1);
    });
    expect(suspendSpy).toHaveBeenCalledWith('usr_rahul');
    expect(await screen.findByRole('button', { name: 'Activate Rahul' })).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith({ variant: 'success', title: 'User suspended' });

    fireEvent.click(screen.getByRole('button', { name: 'Activate Rahul' }));
    await waitFor(() => {
      expect(activateSpy).toHaveBeenCalledTimes(1);
    });
    expect(activateSpy).toHaveBeenCalledWith('usr_rahul');
    expect(await screen.findByRole('button', { name: 'Suspend Rahul' })).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith({ variant: 'success', title: 'User activated' });
  });

  it('guards against duplicate suspend requests while one is pending', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    let resolveSuspend: (value: unknown) => void = () => {};
    const pending = new Promise((resolve) => {
      resolveSuspend = resolve;
    });
    const suspendSpy = vi
      .spyOn(apiClient, 'adminSuspendUser')
      .mockReturnValue(pending as any);
    renderPage();
    await screen.findByText('Rahul');

    const button = screen.getByRole('button', { name: 'Suspend Rahul' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(suspendSpy).toHaveBeenCalledTimes(1);

    resolveSuspend({ success: true });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Activate Rahul' })).toBeInTheDocument();
    });
  });

  it('resets a password through the existing API after validation', async () => {
    const resetSpy = vi.spyOn(apiClient, 'adminResetPassword');
    renderPage();
    await screen.findByText('Rahul');

    fireEvent.click(screen.getByRole('button', { name: 'Reset password for Rahul' }));
    expect(await screen.findByRole('heading', { name: 'Reset Password' })).toBeInTheDocument();
    expect(screen.getByText('Set a new password for Rahul')).toBeInTheDocument();

    const submit = screen.getByRole('button', { name: 'Reset Password' });
    const input = screen.getByLabelText(/New Password/);
    expect(submit).toBeDisabled();

    fireEvent.change(input, { target: { value: 'short' } });
    expect(submit).toBeDisabled();
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    expect(resetSpy).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'longenough1' } });
    expect(submit).not.toBeDisabled();
    fireEvent.click(submit);

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledTimes(1);
    });
    expect(resetSpy).toHaveBeenCalledWith('usr_rahul', 'longenough1');
    expect(showToast).toHaveBeenCalledWith({
      variant: 'success',
      title: 'Password reset successful',
    });
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Reset Password' })).not.toBeInTheDocument();
    });
  });

  it('opens the user details drawer with real available data and honest empty values', async () => {
    const detailSpy = vi.spyOn(apiClient, 'adminGetUserDetail');
    renderPage();
    await screen.findByText('Rahul');

    fireEvent.click(screen.getByRole('button', { name: 'View details for Rahul' }));
    expect(await screen.findByText('Weekend Crew')).toBeInTheDocument();
    expect(screen.getByText('Goa Trip')).toBeInTheDocument();
    expect(detailSpy).toHaveBeenCalledWith('usr_rahul');

    const groups = screen.getByRole('region', { name: 'Groups joined' });
    expect(within(groups).getByText('Group Admin')).toBeInTheDocument();

    const activity = screen.getByRole('region', { name: 'Activity summary' });
    expect(within(activity).getByText('Expenses created')).toBeInTheDocument();
    expect(within(activity).getByText('Expenses paid')).toBeInTheDocument();
    expect(within(activity).getByText('Settlements')).toBeInTheDocument();
    expect(within(activity).getByText('Completed')).toBeInTheDocument();
    expect(within(activity).getByText('4')).toBeInTheDocument();
    expect(within(activity).getAllByText('3')).toHaveLength(2);
    expect(within(activity).getByText('2')).toBeInTheDocument();

    expect(
      screen.getByText('added expense — Dinner at The Black Pearl'),
    ).toBeInTheDocument();
    expect(screen.getByText('1 Feb 2025')).toBeInTheDocument();

    // Close the drawer and open a user with no groups and no activity.
    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    fireEvent.click(screen.getByRole('button', { name: 'View details for Zara Khan' }));
    expect(await screen.findByText('No recorded activity')).toBeInTheDocument();
    expect(screen.getByText('No active groups')).toBeInTheDocument();
    expect(screen.getAllByText('Suspended').length).toBeGreaterThan(0);
  });

  it('makes the Super Admin protection explanation collapsible', async () => {
    renderPage();
    await screen.findByText('Rahul');

    const toggle = screen.getByRole('button', { name: /Super Admin Protection/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByText(/cannot be suspended, deleted, or have its role changed/),
    ).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => {
      expect(
        screen.queryByText(/cannot be suspended, deleted, or have its role changed/),
      ).not.toBeInTheDocument();
    });

    fireEvent.click(toggle);
    expect(await screen.findByText(/cannot be suspended, deleted, or have its role changed/)).toBeInTheDocument();
  });
});
