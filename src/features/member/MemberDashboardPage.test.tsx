import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { MemberDashboardPage } from './MemberDashboardPage';
import { apiClient } from '../../services/apiClient';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-a', name: 'Member A', email: 'a@example.com' },
    isSuperAdmin: false,
  }),
}));

vi.mock('../../context/AppStateContext', () => ({
  useAppState: () => ({ role: 'member', setRole: vi.fn() }),
}));

const LocationProbe = () => {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
};

function makeInsights(overrides: Record<string, any> = {}) {
  return {
    month: '2027-01',
    previousMonth: '2026-12',
    currency: 'INR',
    daysElapsed: 15,
    daysInMonth: 31,
    current: {
      personalSharePaise: 50000,
      personalShare: 500,
      totalPaidPaise: 90000,
      totalPaid: 900,
      personalExpensesPaise: 20000,
      personalExpenses: 200,
      totalSpendingPaise: 70000,
      totalSpending: 700,
    },
    previous: {
      hasData: true,
      personalSharePaise: 60000,
      personalShare: 600,
      personalExpensesPaise: 10000,
      personalExpenses: 100,
      totalSpendingPaise: 70000,
      totalSpending: 700,
    },
    categories: [
      { category: 'food', amountPaise: 42500, amount: 425, percentage: 60.7 },
      { category: 'shopping', amountPaise: 20000, amount: 200, percentage: 28.6 },
      { category: 'transport', amountPaise: 7500, amount: 75, percentage: 10.7 },
    ],
    weekly: [
      { week: 1, start: '2027-01-01T00:00:00.000Z', end: '2027-01-07T00:00:00.000Z', amountPaise: 30000, amount: 300 },
      { week: 2, start: '2027-01-08T00:00:00.000Z', end: '2027-01-14T00:00:00.000Z', amountPaise: 25000, amount: 250 },
      { week: 3, start: '2027-01-15T00:00:00.000Z', end: '2027-01-21T00:00:00.000Z', amountPaise: 15000, amount: 150 },
    ],
    monthly: [
      { month: '2026-08', amountPaise: 0, amount: 0 },
      { month: '2026-09', amountPaise: 0, amount: 0 },
      { month: '2026-10', amountPaise: 0, amount: 0 },
      { month: '2026-11', amountPaise: 0, amount: 0 },
      { month: '2026-12', amountPaise: 70000, amount: 700 },
      { month: '2027-01', amountPaise: 70000, amount: 700 },
    ],
    averageDailyPaise: 4667,
    averageDaily: 46.67,
    ...overrides,
  };
}

function makeDashboard(overrides: Record<string, any> = {}) {
  return {
    totalOwed: 346.99,
    totalOwe: 139,
    netBalance: 207.99,
    groups: [
      {
        group: { id: 'group-1', name: 'Weekend Crew', description: 'Trips and food' },
        memberCount: 4,
        totalExpenses: 1200,
        myBalance: 207.99,
        currentMemberId: 'mem-a',
        membersPreview: [
          { id: 'mem-a', name: 'Member A', avatarUrl: null },
          { id: 'mem-b', name: 'Member B', avatarUrl: null },
        ],
        recentExpenses: [
          { id: 'e1', title: 'Zepto', amount: 495 },
          { id: 'e2', title: 'Coffee', amount: 163 },
        ],
      },
    ],
    recentExpenses: [],
    pendingSettlements: [
      {
        id: 'net:group-1:mem-a:mem-b',
        isNetted: true,
        groupId: 'group-1',
        groupName: 'Weekend Crew',
        group: { id: 'group-1', name: 'Weekend Crew' },
        fromMemberId: 'mem-a',
        toMemberId: 'mem-b',
        fromMemberName: 'Member A',
        toMemberName: 'Member B',
        amount: 139,
        pendingAmount: 0,
        status: 'pending',
        grossForwardAmount: 302,
        grossOffsetAmount: 163,
        breakdown: [
          {
            settlementId: 's1',
            expenseId: 'e1',
            expenseTitle: 'Cab ride',
            direction: 'FORWARD',
            fromMemberId: 'mem-a',
            fromMemberName: 'Member A',
            toMemberId: 'mem-b',
            toMemberName: 'Member B',
            originalAmount: 165,
            remainingAmount: 165,
            pendingAmount: 0,
            date: '2026-12-20T10:00:00.000Z',
          },
        ],
      },
    ],
    upcomingSubscriptions: [
      {
        id: 'sub-1',
        name: 'Netflix',
        amount: 649,
        isActive: true,
        nextRenewalDate: new Date(Date.now() + 2 * 86400000).toISOString(),
        group: { id: 'group-1', name: 'Weekend Crew' },
      },
    ],
    personalSummary: { month: '2027-01', spent: 200, budget: 500, utilizationPercent: 40 },
    insights: makeInsights(),
    ...overrides,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/member/home']}>
      <Routes>
        <Route path="/member/home" element={<MemberDashboardPage />} />
        <Route path="/member/settlements" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('MemberDashboardPage', () => {
  beforeEach(() => {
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

  it('shows smart insights with separate metrics and real data only', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(makeDashboard() as any);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Smart insights' })).toBeInTheDocument();
    const insights = screen.getByRole('region', { name: 'Smart financial insights' });

    // Share and total paid are shown as separate metrics.
    expect(screen.getByText('Your expense share')).toBeInTheDocument();
    expect(screen.getByText('Total paid by you')).toBeInTheDocument();
    expect(screen.getAllByText('Your share of group expenses').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹346.99').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹139').length).toBeGreaterThan(0);

    // Category insights show the top category and contribution.
    expect(screen.getAllByText(/Food & Drinks/).length).toBeGreaterThan(0);
    expect(screen.getByText('60.7%')).toBeInTheDocument();
    expect(screen.getByText(/10.7%/)).toBeInTheDocument();
    expect(
      screen.getByText(/Category shares use your group-expense share plus personal expenses/),
    ).toBeInTheDocument();
    expect(screen.getByTitle('Week 1: ₹300').parentElement).toHaveClass('w-7', 'sm:w-8');

    // Trends show average daily spending and the 6 month history labels.
    expect(screen.getByText('Avg ₹46.67/day')).toBeInTheDocument();
    expect(screen.getByText('Aug')).toBeInTheDocument();
    expect(screen.getByText('Sep')).toBeInTheDocument();
    expect(screen.getByText('Dec')).toBeInTheDocument();
    expect(screen.getByTitle('August 2026: ₹0')).toHaveStyle({ height: '0%' });

    // Deterministic observations from real data.
    expect(
      screen.getByText('You have ₹346.99 outstanding to receive.'),
    ).toBeInTheDocument();
    expect(screen.getByText('You owe ₹139 across your groups.')).toBeInTheDocument();
    expect(
      screen.getByText('Upcoming renewal: Netflix for ₹649.'),
    ).toBeInTheDocument();
    expect(screen.getByText('You have used 40% of your monthly budget.')).toBeInTheDocument();
    expect(within(insights).queryByText(/prediction/i)).not.toBeInTheDocument();
  });

  it('distinguishes confirmed net balances from a pending confirmation', async () => {
    const pendingSettlement = {
      ...makeDashboard().pendingSettlements[0],
      toMemberName: 'Nitin Sharma',
      amount: 108.67,
      pendingAmount: 108.67,
      grossForwardAmount: 108.67,
      grossOffsetAmount: 0,
      breakdown: [
        {
          ...makeDashboard().pendingSettlements[0].breakdown[0],
          originalAmount: 108.67,
          remainingAmount: 108.67,
          pendingAmount: 108.67,
        },
      ],
    };
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      makeDashboard({
        totalOwed: 346.99,
        totalOwe: 0,
        netBalance: 346.99,
        pendingSettlements: [pendingSettlement],
      }) as any,
    );
    renderPage();

    expect(await screen.findByText('Net group balance')).toBeInTheDocument();
    expect(screen.getAllByText('₹346.99').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹0').length).toBeGreaterThan(0);
    expect(screen.getByText('You owe Nitin Sharma')).toBeInTheDocument();
    expect(screen.getByText('₹108.67')).toBeInTheDocument();
    expect(screen.getByText('Awaiting confirmation')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Awaiting' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /View breakdown \(1 obligation\)/i })).toBeEnabled();
    expect(
      screen.getByText(/Pending confirmations are listed separately below/),
    ).toBeInTheDocument();
  });

  it('does not claim a previous-month comparison when history is missing', async () => {
    const insights = makeInsights({
      previous: {
        hasData: false,
        personalSharePaise: 0,
        personalShare: 0,
        personalExpensesPaise: 0,
        personalExpenses: 0,
        totalSpendingPaise: 0,
        totalSpending: 0,
      },
    });
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      makeDashboard({ insights }) as any,
    );
    renderPage();

    await screen.findByRole('heading', { name: 'Smart insights' });
    expect(
      screen.getByText('No spending data for last month. Comparison appears when history exists.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('No spending was recorded last month, so there is no comparison yet.'),
    ).toBeInTheDocument();
  });

  it('shows an empty spending state instead of fake values when there is no data', async () => {
    const insights = makeInsights({
      current: {
        personalSharePaise: 0,
        personalShare: 0,
        totalPaidPaise: 0,
        totalPaid: 0,
        personalExpensesPaise: 0,
        personalExpenses: 0,
        totalSpendingPaise: 0,
        totalSpending: 0,
      },
      previous: {
        hasData: false,
        personalSharePaise: 0,
        personalShare: 0,
        personalExpensesPaise: 0,
        personalExpenses: 0,
        totalSpendingPaise: 0,
        totalSpending: 0,
      },
      categories: [],
      weekly: [],
      monthly: [
        { month: '2026-08', amountPaise: 0, amount: 0 },
        { month: '2026-09', amountPaise: 0, amount: 0 },
        { month: '2026-10', amountPaise: 0, amount: 0 },
        { month: '2026-11', amountPaise: 0, amount: 0 },
        { month: '2026-12', amountPaise: 0, amount: 0 },
        { month: '2027-01', amountPaise: 0, amount: 0 },
      ],
      averageDaily: 0,
      averageDailyPaise: 0,
    });
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      makeDashboard({ insights }) as any,
    );
    renderPage();

    await screen.findByRole('heading', { name: 'Smart insights' });
    expect(
      screen.getByText('No spending recorded this month yet. Add an expense to see category insights.'),
    ).toBeInTheDocument();
    expect(screen.getByText('No spending trend yet')).toBeInTheDocument();
    expect(screen.getByText('No average yet')).toBeInTheDocument();
    expect(screen.queryByText('Avg ₹0/day')).not.toBeInTheDocument();
  });

  it('hides smart insights when the API does not return them', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      makeDashboard({ insights: null }) as any,
    );
    renderPage();

    await screen.findByText('Personal spending');
    expect(screen.queryByRole('heading', { name: 'Smart insights' })).not.toBeInTheDocument();
  });

  it('personal spending card shows budget progress, remaining and the Set budget action', async () => {
    const spy = vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(makeDashboard() as any);
    renderPage();

    await screen.findByText('Personal spending');
    expect(screen.getByRole('progressbar', { name: 'Budget used' })).toHaveAttribute('aria-valuenow', '40');
    expect(screen.getByText('Budget target')).toBeInTheDocument();
    expect(screen.getAllByText('₹500').length).toBeGreaterThan(0);
    expect(screen.getByText('Budget remaining')).toBeInTheDocument();
    expect(screen.getAllByText('₹300').length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Set budget' })).not.toBeInTheDocument();

    cleanup();
    spy.mockResolvedValue(
      makeDashboard({
        personalSummary: { month: '2027-01', spent: 0, budget: 0, utilizationPercent: 0 },
      }) as any,
    );
    renderPage();

    expect(await screen.findByRole('link', { name: 'Set budget' })).toHaveAttribute(
      'href',
      '/member/personal',
    );
    expect(screen.getByText('No monthly budget set yet.')).toBeInTheDocument();
  });

  it('warns when personal spending is approaching the monthly budget limit', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      makeDashboard({
        personalSummary: { month: '2027-01', spent: 450, budget: 500, utilizationPercent: 90 },
      }) as any,
    );
    renderPage();

    expect(await screen.findByText('You are approaching your budget limit.')).toBeInTheDocument();
  });

  it('shows settlement cards with group, count, status and opens the right settlement', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(makeDashboard() as any);
    renderPage();

    await screen.findByText('You owe Member B');
    expect(screen.getByText('Weekend Crew', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('1 obligation')).toBeInTheDocument();
    expect(screen.getByText('Unpaid')).toBeInTheDocument();

    // Breakdown is collapsed by default and opens on demand.
    expect(screen.queryByText('Cab ride')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /View breakdown \(1 obligation\)/i }));
    expect(screen.getByText('Cab ride')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Settle' }));
    expect(await screen.findByTestId('location')).toHaveTextContent(
      '/member/settlements?group=group-1&settle=net%3Agroup-1%3Amem-a%3Amem-b',
    );
  });

  it('keeps relative expense timestamps intact in the wrapped metadata row', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      makeDashboard({
        recentExpenses: [
          {
            id: 'recent-1',
            title: '31 Night',
            date: new Date(Date.now() - 86400000).toISOString(),
            paidByName: 'Member A',
            groupName: 'Weekend Crew',
            amount: 108.67,
            category: 'food',
          },
        ],
      }) as any,
    );
    renderPage();

    await screen.findByText('31 Night');
    const relativeDate = screen.getByText('1d ago');
    expect(relativeDate).toHaveClass('whitespace-nowrap', 'tabular-nums');
    expect(relativeDate.closest('a')).toHaveAttribute('href', '/member/expenses/recent-1');
  });

  it('shows upcoming renewals with due label and status, and an empty state when none exist', async () => {
    const spy = vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(makeDashboard() as any);
    renderPage();

    await screen.findByText('Netflix');
    expect(screen.getByText('Due in 2 days')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('₹649')).toBeInTheDocument();

    cleanup();
    spy.mockResolvedValue(makeDashboard({ upcomingSubscriptions: [] }) as any);
    renderPage();

    expect(await screen.findByText('No upcoming renewals')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Manage subscriptions/ })).toHaveAttribute(
      'href',
      '/member/subscriptions',
    );
  });

  it('shows group cards with net balance, group spending, avatars and two recent expenses', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(makeDashboard() as any);
    renderPage();

    const groupLink = await screen.findByRole('link', { name: /Weekend Crew/ });
    expect(groupLink).toHaveAttribute('href', '/member/groups/group-1');
    expect(screen.getByText('Your net balance')).toBeInTheDocument();
    expect(screen.getByText('Group spending')).toBeInTheDocument();
    expect(screen.getByText('₹1,200')).toBeInTheDocument();
    expect(screen.getByText('4 members · +2 more')).toBeInTheDocument();
    expect(screen.getByText('Zepto')).toBeInTheDocument();
    expect(screen.getByText('Coffee')).toBeInTheDocument();
  });

  it('shows empty states for no groups and no pending settlements', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      makeDashboard({ groups: [], pendingSettlements: [] }) as any,
    );
    renderPage();

    expect(await screen.findByText('No groups yet')).toBeInTheDocument();
    expect(screen.queryByText('Pending settlements')).not.toBeInTheDocument();
  });

  it('shows the no-pending-settlements empty state when groups exist', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      makeDashboard({ pendingSettlements: [] }) as any,
    );
    renderPage();

    expect(await screen.findByText('No pending settlements')).toBeInTheDocument();
  });

  it('shows an error state with retry when the dashboard fails to load', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockRejectedValue(new Error('network'));
    renderPage();

    expect(await screen.findByText('Unable to load dashboard')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
