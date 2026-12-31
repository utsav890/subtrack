import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { MemberGroupDetailPage } from './MemberGroupDetailPage';
import { apiClient } from '../../services/apiClient';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-a', name: 'Member A', email: 'a@example.com' },
  }),
}));

const showToast = vi.fn();
vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast }),
}));

const nettedSettlement = {
  id: 'net:group-1:mem-a:mem-b',
  isNetted: true,
  groupId: 'group-1',
  groupName: 'Weekend Crew',
  group: { id: 'group-1', name: 'Weekend Crew' },
  fromMemberId: 'mem-a',
  toMemberId: 'mem-b',
  fromMemberName: 'Member A',
  toMemberName: 'Member B',
  fromMember: { id: 'mem-a', userId: 'user-a', name: 'Member A', upiHandle: null },
  toMember: { id: 'mem-b', userId: 'user-b', name: 'Member B', upiHandle: 'b@okicici' },
  amount: 139,
  remainingAmount: 139,
  payableRemainingAmount: 139,
  pendingAmount: 0,
  grossForwardAmount: 302,
  grossOffsetAmount: 163,
  expenseTitle: 'Netted across 3 obligations',
  status: 'pending',
  createdAt: '2026-12-28T10:00:00.000Z',
  awaitingPayments: [],
  breakdown: [
    {
      settlementId: 's1',
      expenseId: 'e1',
      expenseTitle: 'Zepto',
      direction: 'FORWARD',
      fromMemberId: 'mem-a',
      fromMemberName: 'Member A',
      toMemberId: 'mem-b',
      toMemberName: 'Member B',
      expenseAmount: 495,
      originalAmount: 165,
      confirmedAmount: 0,
      remainingAmount: 165,
      pendingAmount: 0,
      paymentStatus: 'UNPAID',
      date: '2026-12-20T10:00:00.000Z',
    },
    {
      settlementId: 's2',
      expenseId: 'e2',
      expenseTitle: 'Coffee',
      direction: 'OFFSET',
      fromMemberId: 'mem-b',
      fromMemberName: 'Member B',
      toMemberId: 'mem-a',
      toMemberName: 'Member A',
      expenseAmount: 489,
      originalAmount: 163,
      confirmedAmount: 0,
      remainingAmount: 163,
      pendingAmount: 0,
      paymentStatus: 'UNPAID',
      date: '2026-12-21T10:00:00.000Z',
    },
    {
      settlementId: 's3',
      expenseId: 'e3',
      expenseTitle: 'Cab',
      direction: 'FORWARD',
      fromMemberId: 'mem-a',
      fromMemberName: 'Member A',
      toMemberId: 'mem-b',
      toMemberName: 'Member B',
      expenseAmount: 411,
      originalAmount: 137,
      confirmedAmount: 0,
      remainingAmount: 137,
      pendingAmount: 0,
      paymentStatus: 'UNPAID',
      date: '2026-12-22T10:00:00.000Z',
    },
  ],
};

function mockGroupApis() {
  const getGroup = vi.spyOn(apiClient, 'getGroup').mockResolvedValue({
    group: { id: 'group-1', name: 'Weekend Crew', description: 'Trips' },
    members: [],
    balances: [{ memberId: 'mem-a', netBalance: -139 }],
    pairwiseBalances: [
      { fromMemberId: 'mem-a', toMemberId: 'mem-b', amount: '139' },
      { fromMemberId: 'mem-c', toMemberId: 'mem-a', amount: '163' },
    ],
    currentMember: { id: 'mem-a', role: 'MEMBER' },
    recentExpenses: [],
    nettedSettlements: [nettedSettlement],
    totalExpenses: 1000,
  } as any);
  vi.spyOn(apiClient, 'listGroupMembers').mockResolvedValue([
    { id: 'mem-a', groupId: 'group-1', userId: 'user-a', name: 'Member A', email: 'a@example.com', role: 'member', status: 'active', joinedAt: '' },
    { id: 'mem-b', groupId: 'group-1', userId: 'user-b', name: 'Member B', email: 'b@example.com', role: 'member', status: 'active', joinedAt: '' },
    { id: 'mem-c', groupId: 'group-1', userId: 'user-c', name: 'Member C', email: 'c@example.com', role: 'member', status: 'active', joinedAt: '' },
  ] as any);
  vi.spyOn(apiClient, 'listGroupExpenses').mockResolvedValue([]);
  vi.spyOn(apiClient, 'listGroupSettlements').mockResolvedValue([]);
  return { getGroup };
}

function renderPage(entry = '/member/groups/group-1') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/member/groups/:groupId" element={<MemberGroupDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('MemberGroupDetailPage smart settlement grouping', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    showToast.mockReset();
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

  it('shows overview totals, pending consolidated settlement and reconciled breakdown', async () => {
    mockGroupApis();

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Pending Settlements')).toBeInTheDocument();
    });

    // Overview metrics: member count, total expenses, owed to me, I owe, pending count.
    expect(screen.getAllByText('Members').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('3').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Total Expenses')).toBeInTheDocument();
    expect(screen.getByText('₹1,000')).toBeInTheDocument();
    expect(screen.getByText('Owed to you')).toBeInTheDocument();
    expect(screen.getAllByText('₹163').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('You owe')).toBeInTheDocument();
    expect(screen.getAllByText('₹139').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Pending settlements')).toBeInTheDocument();

    // Consolidated row
    expect(screen.getByText(/Member A owes Member B/)).toBeInTheDocument();
    expect(screen.getByText(/3 outstanding obligations/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settle' })).toBeInTheDocument();

    // Expandable breakdown
    fireEvent.click(screen.getByRole('button', { name: /View breakdown \(3 obligations\)/i }));
    expect(screen.getByText('Zepto')).toBeInTheDocument();
    expect(screen.getByText('Coffee')).toBeInTheDocument();
    expect(screen.getByText('Cab')).toBeInTheDocument();
    expect(screen.getAllByText('Original amount').length).toBe(3);
    expect(screen.getAllByText('Debtor’s outstanding share').length).toBe(3);
    expect(screen.getAllByText('Unpaid').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('-₹163').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('₹495')).toBeInTheDocument();
    expect(screen.getByText('Breakdown totals match the consolidated amount.')).toBeInTheDocument();
  });

  it('opens confirmation with members, total and obligations, then reports payment and refreshes', async () => {
    const { getGroup } = mockGroupApis();
    const reportSpy = vi
      .spyOn(apiClient, 'reportNettedPayment')
      .mockResolvedValue({ payment: { id: 'p1' } } as any);

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Settle' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Settle' }));

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Confirm settlement')).toBeInTheDocument();
    expect(screen.getByText('Debtor')).toBeInTheDocument();
    expect(screen.getByText('Creditor')).toBeInTheDocument();
    expect(screen.getByText('Total amount')).toBeInTheDocument();
    expect(screen.getByText('Obligations included')).toBeInTheDocument();
    expect(screen.getByText('Zepto')).toBeInTheDocument();
    expect(screen.getByText(/Group: Weekend Crew/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /I’ve paid — report payment/i }));

    await waitFor(() => {
      expect(reportSpy).toHaveBeenCalledWith(
        'group-1',
        expect.objectContaining({
          toMemberId: 'mem-b',
          amount: 139,
          method: 'upi',
          idempotencyKey: expect.any(String),
        }),
      );
    });
    await waitFor(() => {
      expect(getGroup).toHaveBeenCalledTimes(2);
    });
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'success', title: 'Payment reported' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows the delete action only for expenses the member created', async () => {
    mockGroupApis();
    vi.spyOn(apiClient, 'listGroupExpenses').mockResolvedValue([
      {
        id: 'exp-own',
        groupId: 'group-1',
        title: 'My expense',
        amount: 100,
        category: 'food',
        date: '2026-12-20T10:00:00.000Z',
        paidBy: 'mem-a',
        participants: ['mem-a'],
        splitMethod: 'equal',
        shares: [],
        createdBy: 'user-a',
        createdAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
      {
        id: 'exp-other',
        groupId: 'group-1',
        title: 'Other expense',
        amount: 200,
        category: 'food',
        date: '2026-12-21T10:00:00.000Z',
        paidBy: 'mem-b',
        participants: ['mem-b'],
        splitMethod: 'equal',
        shares: [],
        createdBy: 'user-b',
        createdAt: '2026-12-21T10:00:00.000Z',
        updatedAt: '2026-12-21T10:00:00.000Z',
      },
    ] as any);

    renderPage('/member/groups/group-1?tab=expenses');

    await waitFor(() => {
      expect(screen.getByText('My expense')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Delete My expense' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Other expense' })).not.toBeInTheDocument();
  });

  it('shows the delete action for a group admin on any expense', async () => {
    mockGroupApis();
    vi.spyOn(apiClient, 'getGroup').mockResolvedValue({
      group: { id: 'group-1', name: 'Weekend Crew', description: 'Trips' },
      members: [],
      balances: [],
      pairwiseBalances: [],
      currentMember: { id: 'mem-a', role: 'ADMIN' },
      recentExpenses: [],
      nettedSettlements: [],
      totalExpenses: 200,
    } as any);
    vi.spyOn(apiClient, 'listGroupExpenses').mockResolvedValue([
      {
        id: 'exp-other',
        groupId: 'group-1',
        title: 'Other expense',
        amount: 200,
        category: 'food',
        date: '2026-12-21T10:00:00.000Z',
        paidBy: 'mem-b',
        participants: ['mem-b'],
        splitMethod: 'equal',
        shares: [],
        createdBy: 'user-b',
        createdAt: '2026-12-21T10:00:00.000Z',
        updatedAt: '2026-12-21T10:00:00.000Z',
      },
    ] as any);

    renderPage('/member/groups/group-1?tab=expenses');

    await waitFor(() => {
      expect(screen.getByText('Other expense')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Delete Other expense' })).toBeInTheDocument();
  });

  it('disables Settle once a payment is awaiting confirmation', async () => {
    const pending = {
      ...nettedSettlement,
      payableRemainingAmount: 0,
      pendingAmount: 139,
      status: 'pending',
    };
    vi.spyOn(apiClient, 'getGroup').mockResolvedValue({
      group: { id: 'group-1', name: 'Weekend Crew', description: 'Trips' },
      members: [],
      balances: [{ memberId: 'mem-a', netBalance: -139 }],
      pairwiseBalances: [],
      currentMember: { id: 'mem-a', role: 'MEMBER' },
      recentExpenses: [],
      nettedSettlements: [pending],
      totalExpenses: 1000,
    } as any);
    vi.spyOn(apiClient, 'listGroupMembers').mockResolvedValue([] as any);
    vi.spyOn(apiClient, 'listGroupExpenses').mockResolvedValue([]);
    vi.spyOn(apiClient, 'listGroupSettlements').mockResolvedValue([]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/Payment reported — awaiting creditor confirmation/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Settle' })).toBeDisabled();
  });
});
