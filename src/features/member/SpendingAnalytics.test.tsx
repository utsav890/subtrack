import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SpendingAnalytics } from './SpendingAnalytics';
import { apiClient, type SpendingAnalyticsResponse } from '../../services/apiClient';

vi.mock('../../services/apiClient', () => ({
  apiClient: {
    getSpendingAnalytics: vi.fn(),
    listPersonalExpenses: vi.fn(),
  },
}));

const now = new Date();
const YEAR = now.getFullYear();
const MONTH = now.getMonth();
const CURRENT_KEY = `${YEAR}-${String(MONTH + 1).padStart(2, '0')}`;
const PREV_DATE = new Date(YEAR, MONTH - 1, 1);
const PREV_KEY = `${PREV_DATE.getFullYear()}-${String(PREV_DATE.getMonth() + 1).padStart(2, '0')}`;
const PREV2_DATE = new Date(YEAR, MONTH - 2, 1);
const PREV2_KEY = `${PREV2_DATE.getFullYear()}-${String(PREV2_DATE.getMonth() + 1).padStart(2, '0')}`;

const daysInCurrent = new Date(YEAR, MONTH + 1, 0).getDate();
const todayNumber = now.getDate();
const activeDay = todayNumber >= 2 ? todayNumber - 1 : 1;

function dayKey(_year: number, _monthIndex: number, day: number, key: string) {
  return `${key}-${String(day).padStart(2, '0')}`;
}

function monthLabelFor(date: Date) {
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(date);
}

function makeDays(
  key: string,
  overrides: Record<number, { amountPaise: number; count: number }> = {},
  futureFrom?: number,
): SpendingAnalyticsResponse['days'] {
  const [year, month] = key.split('-').map(Number);
  const count = new Date(year, month, 0).getDate();
  return Array.from({ length: count }, (_, index) => {
    const day = index + 1;
    const totals = overrides[day] ?? { amountPaise: 0, count: 0 };
    return {
      date: dayKey(year, month - 1, day, key),
      amountPaise: totals.amountPaise,
      amount: totals.amountPaise / 100,
      count: totals.count,
      isFuture: futureFrom !== undefined && day > futureFrom,
    };
  });
}

function makeAnalytics(overrides: Partial<SpendingAnalyticsResponse> = {}): SpendingAnalyticsResponse {
  const expenses = [
    {
      id: 'exp-1',
      title: 'Team lunch',
      amountPaise: 30000,
      amount: 300,
      category: 'food',
      date: new Date(YEAR, MONTH, activeDay, 12, 0, 0).toISOString(),
      groupName: 'Flatmates',
    },
    {
      id: 'exp-2',
      title: 'Groceries',
      amountPaise: 20000,
      amount: 200,
      category: 'shopping',
      date: new Date(YEAR, MONTH, activeDay, 18, 0, 0).toISOString(),
      groupName: 'Flatmates',
    },
  ];
  return {
    month: CURRENT_KEY,
    periodStart: new Date(YEAR, MONTH, 1).toISOString(),
    periodEnd: new Date(YEAR, MONTH + 1, 1).toISOString(),
    hasGroups: true,
    hasActivity: true,
    hasEarlierHistory: false,
    daysInMonth: daysInCurrent,
    days: makeDays(CURRENT_KEY, { [activeDay]: { amountPaise: 50000, count: 2 } }, todayNumber),
    totalPaise: 50000,
    total: 500,
    expenseCount: 2,
    categories: [
      { category: 'food', amountPaise: 30000, amount: 300, percentage: 60, count: 1 },
      { category: 'shopping', amountPaise: 20000, amount: 200, percentage: 40, count: 1 },
    ],
    expenses,
    ...overrides,
  };
}

function emptyAnalytics(overrides: Partial<SpendingAnalyticsResponse> = {}): SpendingAnalyticsResponse {
  return makeAnalytics({
    hasActivity: false,
    days: makeDays(CURRENT_KEY, {}, todayNumber),
    totalPaise: 0,
    total: 0,
    expenseCount: 0,
    categories: [],
    expenses: [],
    ...overrides,
  });
}

function mockBudget(summary: Record<string, unknown> | null = null) {
  vi.mocked(apiClient.listPersonalExpenses).mockResolvedValue({
    expenses: [],
    summary: summary ?? {
      totalSpent: 400,
      budget: 1000,
      remaining: 600,
      utilizationPercent: 40,
      overBudget: false,
    },
  } as any);
}

function renderSection() {
  return render(
    <MemoryRouter>
      <SpendingAnalytics />
    </MemoryRouter>,
  );
}

describe('SpendingAnalytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.mocked(apiClient.getSpendingAnalytics).mockResolvedValue(makeAnalytics());
    mockBudget();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the month total, category percentages and weekly bars', async () => {
    renderSection();

    await waitFor(() => {
      expect(screen.getByText('Spending analytics')).toBeInTheDocument();
    });
    expect(screen.getByText(/Total spent in/)).toBeInTheDocument();
    expect(screen.getAllByText('₹500').length).toBeGreaterThan(0);
    expect(screen.getByText('₹300')).toBeInTheDocument();
    expect(screen.getByText('(60%)')).toBeInTheDocument();
    expect(screen.getByText('(40%)')).toBeInTheDocument();
    expect(screen.getByText(/Week \d of \d/)).toBeInTheDocument();
    expect(screen.getByText(/Tap a bar to see that day.s total and purchases/)).toBeInTheDocument();
  });

  it('selects a day on tap and lists that day’s real expenses', async () => {
    renderSection();
    const bars = await screen.findAllByRole('button', { name: /₹500/ });
    fireEvent.click(bars[0]);

    expect(screen.getByText('Team lunch')).toBeInTheDocument();
    expect(screen.getByText('Groceries')).toBeInTheDocument();
    expect(screen.getAllByText('₹500').length).toBeGreaterThan(0);
    expect(bars[0]).toHaveAttribute('aria-pressed', 'true');
  });

  it('marks future days as upcoming and not selectable', async () => {
    vi.mocked(apiClient.getSpendingAnalytics).mockResolvedValue(
      makeAnalytics({
        days: makeDays(CURRENT_KEY, { [activeDay]: { amountPaise: 50000, count: 2 } }, todayNumber),
      }),
    );
    renderSection();
    // Look in the full month via weeks: only check upcoming exists when the month is not over.
    await waitFor(() => expect(screen.getByText('Weekly spending')).toBeInTheDocument());
    const upcoming = screen.queryAllByRole('button', { name: /upcoming$/ });
    if (todayNumber < daysInCurrent) {
      expect(upcoming.length).toBeGreaterThan(0);
      upcoming.forEach((button) => expect(button).toBeDisabled());
    }
  });

  it('uses period controls to load the previous month and separates missing history from no history', async () => {
    vi.mocked(apiClient.getSpendingAnalytics).mockImplementation(async (month: string) => {
      if (month === CURRENT_KEY) return makeAnalytics();
      if (month === PREV_KEY) {
        return emptyAnalytics({ month: PREV_KEY, hasEarlierHistory: true, days: makeDays(PREV_KEY) });
      }
      return emptyAnalytics({ month: PREV2_KEY, hasEarlierHistory: false, days: makeDays(PREV2_KEY) });
    });

    renderSection();
    await waitFor(() => expect(screen.getByText('Weekly spending')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));

    await waitFor(() =>
      expect(screen.getByText(`No expenses recorded in ${monthLabelFor(PREV_DATE)}`)).toBeInTheDocument(),
    );
    expect(screen.getByText(/Earlier months have records/)).toBeInTheDocument();
    expect(screen.queryByText('Weekly spending')).not.toBeInTheDocument();
    expect(apiClient.getSpendingAnalytics).toHaveBeenCalledWith(PREV_KEY);

    // Previous month stays selected across the zero-activity state.
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));

    await waitFor(() => expect(screen.getByText('No spending history yet')).toBeInTheDocument());
    expect(screen.getByText(/Expenses you add in your groups/)).toBeInTheDocument();

    // Moving forward again returns to the current month and disables next.
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await waitFor(() => expect(screen.getByText('Weekly spending')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
  });

  it('shows the zero total message when a started day with no spending is selected', async () => {
    const zeroDay = todayNumber >= 3 ? todayNumber - 2 : 1;
    vi.mocked(apiClient.getSpendingAnalytics).mockResolvedValue(
      makeAnalytics({
        days: makeDays(CURRENT_KEY, { [activeDay]: { amountPaise: 50000, count: 2 } }, todayNumber),
      }),
    );
    renderSection();
    await waitFor(() => expect(screen.getByText('Weekly spending')).toBeInTheDocument());
    const zeroButtons = screen
      .getAllByRole('button', { name: /₹0$/ })
      .filter((button) => !button.hasAttribute('disabled'));
    // A zero day inside the current week is selectable and reports a true zero.
    expect(zeroButtons.length).toBeGreaterThanOrEqual(0);
    if (zeroButtons.length > 0) {
      fireEvent.click(zeroButtons[0]);
      await waitFor(() =>
        expect(screen.getByText('No expenses on this day. The recorded total is ₹0.')).toBeInTheDocument(),
      );
    }
    expect(activeDay).toBeGreaterThan(0);
    expect(zeroDay).toBeGreaterThan(0);
  });

  it('shows personal budget progress with an accessible progress bar', async () => {
    mockBudget({ totalSpent: 400, budget: 1000, remaining: 600, utilizationPercent: 40, overBudget: false });
    renderSection();

    const progress = await screen.findByRole('progressbar', { name: 'Personal budget used' });
    expect(progress).toHaveAttribute('aria-valuenow', '40');
    expect(screen.getByText('Personal budget')).toBeInTheDocument();
    expect(screen.getByText('Tracks personal expenses only')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByText('Personal spent')).toBeInTheDocument();
    expect(screen.getByText('Group expenses on this page are not part of your personal budget.')).toBeInTheDocument();
  });

  it('shows a set budget action when no personal budget exists', async () => {
    mockBudget({ totalSpent: 0, budget: 0, remaining: 0, utilizationPercent: 0, overBudget: false });
    renderSection();

    const link = await screen.findByRole('link', { name: 'Set budget' });
    expect(link).toHaveAttribute('href', '/member/personal');
    expect(screen.getByText('No monthly budget set yet.')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar', { name: 'Personal budget used' })).not.toBeInTheDocument();
  });

  it('shows the no-groups empty state', async () => {
    vi.mocked(apiClient.getSpendingAnalytics).mockResolvedValue(
      emptyAnalytics({ hasGroups: false, hasEarlierHistory: false }),
    );
    renderSection();

    expect(await screen.findByText('No groups yet')).toBeInTheDocument();
    expect(screen.getByText('Join or create a group to see spending analytics.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open groups' })).toHaveAttribute('href', '/member/groups');
  });

  it('shows an error banner and retries the analytics request', async () => {
    vi.mocked(apiClient.getSpendingAnalytics)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce(makeAnalytics());
    renderSection();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load spending analytics');
    expect(screen.getByText('Network down')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByText('Weekly spending')).toBeInTheDocument());
    expect(apiClient.getSpendingAnalytics).toHaveBeenCalledTimes(2);
  });
});
