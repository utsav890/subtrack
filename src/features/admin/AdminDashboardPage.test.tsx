import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminDashboardPage } from './AdminDashboardPage';
import { apiClient } from '../../services/apiClient';

const showToast = vi.fn();

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { name: 'Utsav' }, isSuperAdmin: true }),
}));

vi.mock('../../context/AppStateContext', () => ({
  useAppState: () => ({ role: 'admin', setRole: vi.fn() }),
}));

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast }),
}));

vi.mock('../../lib/appVersion', () => ({
  APP_VERSION: '1.0.2',
  APP_BUILD_ID: 'abc123456789',
  APP_BUILD_DATE: '2026-12-29',
  APP_NAME: 'SubTrack',
}));

const analytics = [
  { month: '2026-07', expenseVolume: 10, expenseCount: 1, settlementVolume: 5, settlementCount: 1, newUsers: 1, newGroups: 0, transactionCount: 2 },
  { month: '2026-08', expenseVolume: 20, expenseCount: 2, settlementVolume: 0, settlementCount: 0, newUsers: 0, newGroups: 1, transactionCount: 2 },
  { month: '2026-09', expenseVolume: 0, expenseCount: 0, settlementVolume: 0, settlementCount: 0, newUsers: 0, newGroups: 0, transactionCount: 0 },
  { month: '2026-10', expenseVolume: 30, expenseCount: 1, settlementVolume: 15, settlementCount: 1, newUsers: 2, newGroups: 0, transactionCount: 2 },
  { month: '2026-11', expenseVolume: 40, expenseCount: 1, settlementVolume: 20, settlementCount: 1, newUsers: 1, newGroups: 0, transactionCount: 2 },
  { month: '2026-12', expenseVolume: 49, expenseCount: 1, settlementVolume: 600, settlementCount: 1, newUsers: 2, newGroups: 0, transactionCount: 2 },
];

const baseDashboard = {
  stats: {
    totalUsers: 6,
    activeUsers: 4,
    totalGroups: 2,
    activeGroups: 1,
    totalExpenses: 3,
    totalAmount: 49,
    totalOutstanding: 120.5,
    settlementVolume: 654,
    pendingSettlements: 1,
    completedSettlements: 2,
    activeSubscriptions: 1,
    pendingBillingCycles: 2,
    pendingFeedback: 3,
    suspendedUsers: 1,
  },
  analytics,
  recentExpenses: [
    {
      id: 'exp-1',
      title: 'Rasmalai',
      amount: 49,
      date: '2026-12-28T10:00:00.000Z',
      group: { name: 'Gareeb' },
      paidBy: { name: 'AM' },
    },
  ],
  recentSettlements: [
    {
      id: 'set-1',
      expenseTitle: 'Rasmalai',
      fromMemberName: 'AM',
      toMemberName: 'Utsav sachan',
      amount: 600,
      date: '2026-12-28T12:00:00.000Z',
      groupName: 'Gareeb',
      status: 'completed',
    },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminDashboardPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  showToast.mockReset();
  vi.restoreAllMocks();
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

describe('AdminDashboardPage', () => {
  it('shows the two-column KPI grid, attention centre, activity and verified system status', async () => {
    vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue(baseDashboard as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-12-29T10:00:00.000Z',
    } as any);

    renderPage();

    const metrics = await screen.findByRole('region', { name: 'Key metrics' });
    const grid = metrics.querySelector('.grid');
    expect(grid).toHaveClass('grid-cols-2');

    for (const label of [
      'Expense Volume',
      'Total Users',
      'Active Groups',
      'Total Expenses',
      'Outstanding Balances',
      'Settlement Volume',
      'Pending Settlements',
      'Completed Settlements',
      'Active Subscriptions',
    ]) {
      expect(within(metrics).getByText(label)).toBeInTheDocument();
    }
    expect(within(metrics).getAllByText('₹49').length).toBeGreaterThan(0);
    expect(within(metrics).getByText('₹654')).toBeInTheDocument();
    expect(within(metrics).getByText('₹120.50')).toBeInTheDocument();

    // Attention Centre items link to their management pages.
    const feedbackAttention = screen.getByRole('link', { name: /Pending feedback/ });
    expect(feedbackAttention).toHaveAttribute('href', '/admin/feedback');
    expect(within(feedbackAttention).getByText('3')).toBeInTheDocument();
    const suspendedAttention = screen.getByRole('link', { name: /Suspended accounts/ });
    expect(suspendedAttention).toHaveAttribute('href', '/admin/users');
    const settlementAttention = screen.getByRole('link', { name: /Pending settlements/ });
    expect(settlementAttention).toHaveAttribute('href', '/admin/settlements');

    // Recent activity shows payer, recipient, group, amount and status.
    expect(screen.getByText('AM → Utsav sachan')).toBeInTheDocument();
    expect(screen.getByText(/Paid by AM/)).toBeInTheDocument();
    expect(screen.getAllByText(/Gareeb/).length).toBeGreaterThan(0);
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Expense')).toBeInTheDocument();
    expect(screen.getAllByText('₹600').length).toBeGreaterThan(0);

    const viewAll = screen.getByRole('link', { name: 'View all transactions' });
    expect(viewAll).toHaveAttribute('href', '/admin/expenses');

    // Quick actions keep their destinations.
    expect(screen.getByRole('link', { name: /Manage Users/ })).toHaveAttribute('href', '/admin/users');
    expect(screen.getByRole('link', { name: /Manage Groups/ })).toHaveAttribute('href', '/admin/groups');
    expect(screen.getByRole('link', { name: /All Expenses/ })).toHaveAttribute('href', '/admin/expenses');

    // System status uses the real health check result.
    expect(await screen.findByText('Operational')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('SubTrack v1.0.2')).toBeInTheDocument();
    expect(screen.getByText(/Last checked/)).toBeInTheDocument();
  });

  it('shows Unavailable and never shows Operational when the health check fails', async () => {
    vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue(baseDashboard as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockRejectedValue(new Error('Health check failed'));

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Unavailable')).toBeInTheDocument();
    });
    expect(screen.queryByText('Operational')).not.toBeInTheDocument();
    expect(screen.getByText('Unknown')).toBeInTheDocument();
  });

  it('changes the analytics range without extra API requests', async () => {
    const dashboardSpy = vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue(baseDashboard as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-12-29T10:00:00.000Z',
    } as any);

    renderPage();

    expect(
      await screen.findByRole('img', { name: /last 6 months/ }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Last 3 months' }));

    expect(await screen.findByRole('img', { name: /last 3 months/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last 3 months' })).toHaveAttribute('aria-pressed', 'true');
    expect(dashboardSpy).toHaveBeenCalledTimes(1);
    expect(dashboardSpy).toHaveBeenCalledWith({ months: 12 });
  });

  it('shows honest empty states when there are no alerts or analytics', async () => {
    vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue({
      ...baseDashboard,
      stats: {
        ...baseDashboard.stats,
        pendingFeedback: 0,
        pendingSettlements: 0,
        suspendedUsers: 0,
      },
      analytics: [],
    } as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-12-29T10:00:00.000Z',
    } as any);

    renderPage();

    expect(await screen.findByText('No items need attention right now.')).toBeInTheDocument();
    expect(screen.getByText('Monthly analytics is not available from the server yet.')).toBeInTheDocument();
  });
});
