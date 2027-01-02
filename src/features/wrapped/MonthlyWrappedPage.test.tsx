import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MonthlyWrappedPage } from './MonthlyWrappedPage';
import { apiClient } from '../../services/apiClient';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', name: 'Utsav Sachan', email: 'u@example.com' },
  }),
}));

const mockUseReducedMotion = vi.fn(() => false);
vi.mock('framer-motion', async () => {
  const actual = await vi.importActual<typeof import('framer-motion')>('framer-motion');
  return {
    ...actual,
    useReducedMotion: () => mockUseReducedMotion(),
  };
});

describe('MonthlyWrappedPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockUseReducedMotion.mockReturnValue(false);
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue({
      totalOwed: 300,
      totalOwe: 139,
      netBalance: 161,
      groups: [
        {
          group: { id: 'g1', name: 'Weekend Crew', description: '', currency: 'INR', ownerId: 'user-1', createdAt: '', updatedAt: '' } as any,
          memberCount: 3,
          totalExpenses: 1200,
          myBalance: 161,
          recentExpenses: [],
        },
      ],
      recentExpenses: [
        {
          id: 'e1',
          groupId: 'g1',
          title: 'Zepto Groceries',
          amount: 1200,
          category: 'food',
          date: '2026-12-20T10:00:00.000Z',
          paidBy: 'm1',
          createdBy: 'user-1',
          participants: [],
          splitMethod: 'equal',
          shares: [],
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        },
      ],
      pendingSettlements: [
        {
          id: 'net:g1:m1:m2',
          groupId: 'g1',
          fromMemberId: 'm1',
          toMemberId: 'm2',
          fromMemberName: 'Utsav',
          toMemberName: 'AM',
          amount: 139,
          status: 'pending',
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ],
      upcomingSubscriptions: [],
      personalSummary: null,
    });
    vi.spyOn(apiClient, 'getSpendingAnalytics').mockResolvedValue({
      month: '2026-12',
      periodStart: '2026-12-01T00:00:00.000Z',
      periodEnd: '2027-01-01T00:00:00.000Z',
      hasGroups: true,
      hasActivity: true,
      hasEarlierHistory: true,
      daysInMonth: 31,
      days: [],
      totalPaise: 120000,
      total: 1200,
      expenseCount: 1,
      categories: [
        { category: 'food', amountPaise: 120000, amount: 1200, percentage: 100, count: 1 },
      ],
      expenses: [
        {
          id: 'e1',
          title: 'Zepto Groceries',
          amountPaise: 120000,
          amount: 1200,
          category: 'food',
          date: '2026-12-20T10:00:00.000Z',
          groupName: 'Weekend Crew',
        },
      ],
    });
    vi.spyOn(apiClient, 'listPersonalExpenses').mockResolvedValue({
      expenses: [{ id: 'pe1', title: 'Metro', amount: 300, category: 'travel' }],
    } as any);
    vi.spyOn(apiClient, 'listGroupSettlementsWithNetted').mockResolvedValue({
      settlements: [
        {
          id: 's-done',
          groupId: 'g1',
          fromMemberId: 'm2',
          toMemberId: 'm1',
          fromMemberName: 'AM',
          toMemberName: 'Utsav',
          amount: 200,
          status: 'completed',
          createdAt: '2026-12-19T10:00:00.000Z',
        },
      ],
      nettedSettlements: [],
    });
  });

  it('navigates across all 5 scenes, supports keyboard/swipe, skip, and replay', async () => {
    const { container, unmount } = render(
      <MemoryRouter>
        <MonthlyWrappedPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Your month in shared & personal spend/i)).toBeInTheDocument();
    });
    expect(screen.getByText('1 / 5')).toBeInTheDocument();

    // Next -> Scene 2 (Spending Mix)
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await waitFor(() => expect(screen.getByText(/Where your rupees went/i)).toBeInTheDocument());
    expect(screen.getByText('2 / 5')).toBeInTheDocument();

    // Keyboard ArrowRight -> Scene 3 (Money Flow)
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByText(/Payments & net balances/i)).toBeInTheDocument());
    expect(screen.getByText('3 / 5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Actual Payments/ }));
    expect(screen.getByRole('button', { name: 'Resume auto-advance' })).toBeInTheDocument();

    // Touch swipe left -> Scene 4 (Top Highlights)
    const rootDiv = container.firstChild as HTMLElement;
    fireEvent.touchStart(rootDiv, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(rootDiv, { changedTouches: [{ clientX: 120 }] });
    await waitFor(() => expect(screen.getByText(/Your leading group & category/i)).toBeInTheDocument());
    expect(screen.getByText('4 / 5')).toBeInTheDocument();

    // Next -> Scene 5 (Finale)
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Copy Share Card/i })).toBeInTheDocument());
    expect(screen.getByText('5 / 5')).toBeInTheDocument();

    // Replay resets back to Scene 1
    fireEvent.click(screen.getByRole('button', { name: /^Replay$/i }));
    await waitFor(() => expect(screen.getByText('1 / 5')).toBeInTheDocument());

    unmount();
  });

  it('respects prefers-reduced-motion and skip animations toggle', async () => {
    mockUseReducedMotion.mockReturnValue(true);
    render(
      <MemoryRouter>
        <MonthlyWrappedPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('₹1,500')).toBeInTheDocument();
    });

    const skipBtn = screen.getByRole('button', { name: /Skip anim/i });
    fireEvent.click(skipBtn);
    expect(skipBtn).toHaveAttribute('aria-pressed', 'true');
  });
});
