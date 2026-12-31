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
  {
    month: '2026-07',
    expenseVolume: 10,
    expenseCount: 1,
    settlementVolume: 5,
    settlementCount: 1,
    newUsers: 1,
    newGroups: 0,
    transactionCount: 2,
    hasData: false,
  },
  {
    month: '2026-08',
    expenseVolume: 20,
    expenseCount: 2,
    settlementVolume: 0,
    settlementCount: 0,
    newUsers: 0,
    newGroups: 1,
    transactionCount: 2,
    hasData: true,
  },
  {
    month: '2026-09',
    expenseVolume: 0,
    expenseCount: 0,
    settlementVolume: 0,
    settlementCount: 0,
    newUsers: 0,
    newGroups: 0,
    transactionCount: 0,
    hasData: true,
  },
  {
    month: '2026-10',
    expenseVolume: 30,
    expenseCount: 1,
    settlementVolume: 15,
    settlementCount: 1,
    newUsers: 2,
    newGroups: 0,
    transactionCount: 2,
    hasData: true,
  },
  {
    month: '2026-11',
    expenseVolume: 40,
    expenseCount: 1,
    settlementVolume: 20,
    settlementCount: 1,
    newUsers: 1,
    newGroups: 0,
    transactionCount: 2,
    hasData: true,
  },
  {
    month: '2026-12',
    expenseVolume: 49,
    expenseCount: 1,
    settlementVolume: 600,
    settlementCount: 1,
    newUsers: 2,
    newGroups: 0,
    transactionCount: 2,
    hasData: true,
  },
];

function buildDailyAnalytics() {
  const days: Array<Record<string, unknown>> = [];
  for (let i = 0; i < 14; i += 1) {
    const date = new Date(Date.UTC(2026, 11, 16 + i));
    const iso = date.toISOString().slice(0, 10);
    const recent = i >= 7;
    days.push({
      date: iso,
      expenseVolume: recent ? 20 : 10,
      expenseCount: 1,
      settlementVolume: recent ? 15 : 5,
      settlementCount: 1,
      newUsers: 1,
      newGroups: 0,
      transactionCount: 2,
      hasData: true,
    });
  }
  return days;
}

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
  analyticsDaily: buildDailyAnalytics(),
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
  it('shows the two-column KPI grid, lifetime label, attention centre, activity and verified system status', async () => {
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
    expect(screen.getByText('Lifetime Totals')).toBeInTheDocument();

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
    expect(within(metrics).getByText('Confirmed payments only')).toBeInTheDocument();

    // Attention Centre items link to their management pages with exact counts.
    const suspendedAttention = screen.getByRole('link', { name: /Suspended accounts/ });
    expect(suspendedAttention).toHaveAttribute('href', '/admin/users');
    expect(within(suspendedAttention).getByText('1')).toBeInTheDocument();
    const settlementAttention = screen.getByRole('link', { name: /Pending settlements/ });
    expect(settlementAttention).toHaveAttribute('href', '/admin/settlements');
    expect(within(settlementAttention).getByText('1')).toBeInTheDocument();
    const feedbackAttention = screen.getByRole('link', { name: /Pending feedback/ });
    expect(feedbackAttention).toHaveAttribute('href', '/admin/feedback');
    expect(within(feedbackAttention).getByText('3')).toBeInTheDocument();
    const billingAttention = screen.getByRole('link', { name: /Pending billing cycles/ });
    expect(billingAttention).toHaveAttribute('href', '/admin/subscriptions');
    expect(within(billingAttention).getByText('2')).toBeInTheDocument();

    // Recent activity shows payer, recipient, group, amount and status.
    expect(screen.getByText('AM → Utsav sachan')).toBeInTheDocument();
    expect(screen.getByText(/Paid by AM/)).toBeInTheDocument();
    expect(screen.getAllByText(/Gareeb/).length).toBeGreaterThan(0);
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Expense')).toBeInTheDocument();
    expect(screen.getAllByText('₹600').length).toBeGreaterThan(0);

    const viewAll = screen.getByRole('link', { name: 'View all transactions' });
    expect(viewAll).toHaveAttribute('href', '/admin/expenses');

    // Only the heading keeps the View as Member action.
    const viewAsMemberButtons = screen.getAllByRole('button', { name: /View as Member/ });
    expect(viewAsMemberButtons).toHaveLength(1);

    // Quick actions keep their destinations.
    expect(screen.getByRole('link', { name: /Manage Users/ })).toHaveAttribute('href', '/admin/users');
    expect(screen.getByRole('link', { name: /Manage Groups/ })).toHaveAttribute('href', '/admin/groups');
    expect(screen.getByRole('link', { name: /All Expenses/ })).toHaveAttribute('href', '/admin/expenses');

    // System status uses the real health check result and shows the current mode.
    expect(await screen.findByText('Operational')).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
    expect(screen.getByText('SubTrack v1.0.2')).toBeInTheDocument();
    expect(screen.getByText(/Last checked/)).toBeInTheDocument();
    expect(screen.getByText('Current Mode')).toBeInTheDocument();
    expect(screen.getByText('Admin', { selector: 'p' })).toBeInTheDocument();
  });

  it('shows loading states for the attention centre, analytics and recent activity', async () => {
    let resolveDashboard: (value: unknown) => void = () => {};
    const dashboardPromise = new Promise((resolve) => {
      resolveDashboard = resolve;
    });
    vi.spyOn(apiClient, 'adminDashboard').mockReturnValue(dashboardPromise as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-12-29T10:00:00.000Z',
    } as any);

    renderPage();

    expect(screen.getByLabelText('Loading attention items')).toBeInTheDocument();
    expect(screen.getByLabelText('Loading analytics')).toBeInTheDocument();
    expect(screen.getByLabelText('Loading recent activity')).toBeInTheDocument();

    resolveDashboard(baseDashboard);
    await screen.findByRole('region', { name: 'Key metrics' });
    await waitFor(() => {
      expect(screen.queryByLabelText('Loading attention items')).not.toBeInTheDocument();
    });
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

  it('changes the analytics range without extra API requests, including daily ranges', async () => {
    const dashboardSpy = vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue(baseDashboard as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-12-29T10:00:00.000Z',
    } as any);

    renderPage();

    expect(await screen.findByRole('button', { name: 'Last 6 months' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('group', { name: /for 6 months/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' }));
    expect(await screen.findByRole('group', { name: /for 7 days/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true');
    // 7-day expense total is ₹140 and confirmed payments ₹105.
    expect(screen.getByText('₹140')).toBeInTheDocument();
    expect(screen.getByText('₹105')).toBeInTheDocument();
    // Period-over-period change is valid and shown.
    expect(screen.getAllByText('+100%').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
    expect(await screen.findByRole('group', { name: /for 14 days/ })).toBeInTheDocument();

    expect(dashboardSpy).toHaveBeenCalledTimes(1);
    expect(dashboardSpy).toHaveBeenCalledWith({ months: 12 });
  });

  it('shows exact values for a selected bar and separates real zero from missing history', async () => {
    vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue(baseDashboard as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-12-29T10:00:00.000Z',
    } as any);

    renderPage();

    await screen.findByRole('button', { name: 'Last 6 months' });

    // Y-axis scale is present.
    expect(screen.getByText('₹1K')).toBeInTheDocument();

    // December bar is selected by default and shows exact values and MoM change.
    expect(screen.getByRole('button', { name: /^Dec 2026:/ })).toHaveAttribute('aria-pressed', 'true');
    const detail = screen.getByText('Exact values').closest('div')?.parentElement as HTMLElement;
    expect(within(detail).getByText('Dec 2026')).toBeInTheDocument();
    expect(within(detail).getAllByText('₹49').length).toBeGreaterThan(0);
    expect(within(detail).getByText('₹600')).toBeInTheDocument();
    expect(within(detail).getAllByText('+22.5%').length).toBeGreaterThan(0);

    // September is a real zero month.
    const septemberButton = screen.getByRole('button', { name: /^Sept? 2026:/ });
    fireEvent.click(septemberButton);
    expect(septemberButton).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText(/Zero activity recorded in this period/)).toBeInTheDocument();

    // July is before recorded history, so it is missing data, not zero.
    fireEvent.click(screen.getByRole('button', { name: /^Jul 2026, no historical data:/ }));
    expect(await screen.findByText(/missing history, not zero activity/)).toBeInTheDocument();
    expect(screen.queryByText('Exact values')).not.toBeInTheDocument();
  });

  it('supports a custom month range and rejects an invalid range', async () => {
    vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue(baseDashboard as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-12-29T10:00:00.000Z',
    } as any);

    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Custom month range' }));
    const startInput = screen.getByLabelText('Start month');
    const endInput = screen.getByLabelText('End month');

    // Default custom range is the last 3 months (Oct-Dec), expense total ₹119.
    expect(screen.getByRole('group', { name: /for 3 months/ })).toBeInTheDocument();
    expect(startInput).toHaveValue('2026-10');
    expect(endInput).toHaveValue('2026-12');

    fireEvent.change(startInput, { target: { value: '2026-08' } });
    fireEvent.change(endInput, { target: { value: '2026-09' } });
    expect(screen.getByRole('group', { name: /for 2 months/ })).toBeInTheDocument();

    fireEvent.change(startInput, { target: { value: '2026-12' } });
    fireEvent.change(endInput, { target: { value: '2026-08' } });
    expect(
      screen.getByText('The start month must be before or equal to the end month.'),
    ).toBeInTheDocument();
  });

  it('renders December bars for a single active month and marks other months as missing in 12M', async () => {
    const singleMonth = Array.from({ length: 12 }, (_, index) => {
      const month = `2026-${String(index + 1).padStart(2, '0')}`;
      const isDecember = index === 11;
      return {
        month,
        expenseVolume: isDecember ? 2507 : 0,
        expenseCount: isDecember ? 12 : 0,
        settlementVolume: isDecember ? 1067.66 : 0,
        settlementCount: isDecember ? 8 : 0,
        newUsers: 0,
        newGroups: isDecember ? 1 : 0,
        transactionCount: isDecember ? 20 : 0,
        hasData: isDecember,
      };
    });
    vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue({
      ...baseDashboard,
      analytics: singleMonth,
    } as any);
    vi.spyOn(apiClient, 'adminHealthCheck').mockResolvedValue({
      status: 'ok',
      database: 'connected',
      timestamp: '2026-12-29T10:00:00.000Z',
    } as any);

    const { container } = renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Last 12 months' }));
    expect(screen.getByRole('group', { name: /for 12 months/ })).toBeInTheDocument();

    // December has both expense and confirmed payment bars with visible heights.
    const december = screen.getByRole('button', { name: /^Dec 2026:/ });
    const expenseBar = december.querySelector('[title*="expense volume"]') as HTMLElement | null;
    const paymentBar = december.querySelector('[title*="confirmed payments"]') as HTMLElement | null;
    expect(expenseBar).not.toBeNull();
    expect(paymentBar).not.toBeNull();
    expect(expenseBar!.style.height).not.toBe('0%');
    expect(paymentBar!.style.height).not.toBe('0%');

    // Earlier months are missing history, not zero activity.
    expect(
      screen.getByRole('button', { name: /^Jan 2026, no historical data:/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Dashed marks are periods before recorded history/),
    ).toBeInTheDocument();
    // The chart plot area has a fixed height so bar percentage heights resolve.
    expect(container.querySelector('[role="group"][aria-label*="Monthly chart"]')).toHaveClass(
      'h-32',
    );
  });

  it('shows honest empty states when there are no alerts or analytics', async () => {
    vi.spyOn(apiClient, 'adminDashboard').mockResolvedValue({
      ...baseDashboard,
      stats: {
        ...baseDashboard.stats,
        pendingFeedback: 0,
        pendingSettlements: 0,
        suspendedUsers: 0,
        pendingBillingCycles: 0,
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
