import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SettlementPage } from './SettlementPage';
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

describe('SettlementPage mutual netting UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    showToast.mockReset();
  });

  it('displays one netted settlement per member pair with expandable breakdown', async () => {
    vi.spyOn(apiClient, 'listGroups').mockResolvedValue([
      { id: 'group-1', name: 'Weekend Crew', currency: 'INR', ownerId: 'user-a', createdAt: '', updatedAt: '' } as any,
    ]);
    vi.spyOn(apiClient, 'listGroupMembers').mockResolvedValue([
      { id: 'mem-a', groupId: 'group-1', userId: 'user-a', name: 'Member A', email: 'a@example.com', role: 'member', status: 'active', joinedAt: '' },
      { id: 'mem-b', groupId: 'group-1', userId: 'user-b', name: 'AM', email: 'am@example.com', role: 'member', status: 'active', joinedAt: '' },
    ]);
    vi.spyOn(apiClient, 'getGroupSettlementPlan').mockResolvedValue({
      groupId: 'group-1',
      groupName: 'Weekend Crew',
      transfers: [],
      pairwiseBalances: [],
      memberBalances: [{ memberId: 'mem-a', netBalance: -139, netBalancePaise: -13900 }],
    });
    vi.spyOn(apiClient, 'listGroupSettlementsWithNetted').mockResolvedValue({
      settlements: [],
      nettedSettlements: [
        {
          id: 'net:group-1:mem-a:mem-b',
          isNetted: true,
          groupId: 'group-1',
          groupName: 'Weekend Crew',
          group: { id: 'group-1', name: 'Weekend Crew' },
          fromMemberId: 'mem-a',
          toMemberId: 'mem-b',
          fromMemberName: 'Member A',
          toMemberName: 'AM',
          toMember: { id: 'mem-b', userId: 'user-b', name: 'AM', upiHandle: 'am@okicici' },
          amount: 139,
          remainingAmount: 139,
          payableRemainingAmount: 139,
          grossForwardAmount: 302,
          grossOffsetAmount: 163,
          expenseTitle: 'Netted across 3 obligations',
          status: 'pending',
          createdAt: '2026-12-28T10:00:00.000Z',
          breakdown: [
            {
              settlementId: 's1',
              expenseId: 'e1',
              expenseTitle: 'Zepto',
              direction: 'FORWARD',
              fromMemberId: 'mem-a',
              fromMemberName: 'Member A',
              toMemberId: 'mem-b',
              toMemberName: 'AM',
              originalAmount: 165,
              remainingAmount: 165,
              pendingAmount: 0,
              date: '2026-12-20T10:00:00.000Z',
            },
            {
              settlementId: 's2',
              expenseId: 'e2',
              expenseTitle: 'Coffee',
              direction: 'OFFSET',
              fromMemberId: 'mem-b',
              fromMemberName: 'AM',
              toMemberId: 'mem-a',
              toMemberName: 'Member A',
              originalAmount: 163,
              remainingAmount: 163,
              pendingAmount: 0,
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
              toMemberName: 'AM',
              originalAmount: 137,
              remainingAmount: 137,
              pendingAmount: 0,
              date: '2026-12-22T10:00:00.000Z',
            },
          ],
        } as any,
      ],
    });
    const reportNettedSpy = vi.spyOn(apiClient, 'reportNettedPayment').mockResolvedValue({ payment: { id: 'p1' } });

    render(
      <MemoryRouter>
        <SettlementPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/You owe AM —/)).toBeInTheDocument();
      expect(screen.getAllByText('₹139').length).toBeGreaterThanOrEqual(1);
    });

    // Expand breakdown and verify reciprocal offset & original expenses
    fireEvent.click(screen.getByRole('button', { name: /View breakdown \(3 obligations\)/i }));
    expect(screen.getByText('Zepto')).toBeInTheDocument();
    expect(screen.getByText('Coffee')).toBeInTheDocument();
    expect(screen.getByText('Cab')).toBeInTheDocument();
    expect(screen.getAllByText('-₹163').length).toBeGreaterThanOrEqual(1);

    // Open payment form and submit netted ₹139 payment
    fireEvent.click(screen.getByRole('button', { name: /Pay \/ Report/i }));
    fireEvent.click(screen.getByRole('button', { name: /I’ve paid — report payment/i }));

    await waitFor(() => {
      expect(reportNettedSpy).toHaveBeenCalledWith('group-1', expect.objectContaining({
        toMemberId: 'mem-b',
        amount: 139,
      }));
    });
  });

  it('opens the settlement confirmation from a dashboard deep link', async () => {
    vi.spyOn(apiClient, 'listGroups').mockResolvedValue([
      { id: 'group-1', name: 'Weekend Crew', currency: 'INR', ownerId: 'user-a', createdAt: '', updatedAt: '' } as any,
    ]);
    vi.spyOn(apiClient, 'listGroupMembers').mockResolvedValue([
      { id: 'mem-a', groupId: 'group-1', userId: 'user-a', name: 'Member A', email: 'a@example.com', role: 'member', status: 'active', joinedAt: '' },
      { id: 'mem-b', groupId: 'group-1', userId: 'user-b', name: 'AM', email: 'am@example.com', role: 'member', status: 'active', joinedAt: '' },
    ]);
    vi.spyOn(apiClient, 'getGroupSettlementPlan').mockResolvedValue({
      groupId: 'group-1',
      groupName: 'Weekend Crew',
      transfers: [],
      pairwiseBalances: [],
      memberBalances: [{ memberId: 'mem-a', netBalance: -139, netBalancePaise: -13900 }],
    });
    vi.spyOn(apiClient, 'listGroupSettlementsWithNetted').mockResolvedValue({
      settlements: [],
      nettedSettlements: [
        {
          id: 'net:group-1:mem-a:mem-b',
          isNetted: true,
          groupId: 'group-1',
          groupName: 'Weekend Crew',
          group: { id: 'group-1', name: 'Weekend Crew' },
          fromMemberId: 'mem-a',
          toMemberId: 'mem-b',
          fromMemberName: 'Member A',
          toMemberName: 'AM',
          toMember: { id: 'mem-b', userId: 'user-b', name: 'AM', upiHandle: 'am@okicici' },
          amount: 139,
          remainingAmount: 139,
          payableRemainingAmount: 139,
          pendingAmount: 0,
          grossForwardAmount: 302,
          grossOffsetAmount: 163,
          expenseTitle: 'Netted across 3 obligations',
          status: 'pending',
          createdAt: '2026-12-28T10:00:00.000Z',
          breakdown: [
            {
              settlementId: 's1',
              expenseId: 'e1',
              expenseTitle: 'Zepto',
              direction: 'FORWARD',
              fromMemberId: 'mem-a',
              fromMemberName: 'Member A',
              toMemberId: 'mem-b',
              toMemberName: 'AM',
              originalAmount: 165,
              remainingAmount: 165,
              pendingAmount: 0,
              date: '2026-12-20T10:00:00.000Z',
            },
          ],
        } as any,
      ],
    });

    render(
      <MemoryRouter
        initialEntries={[
          '/member/settlements?group=group-1&settle=net%3Agroup-1%3Amem-a%3Amem-b',
        ]}
      >
        <Routes>
          <Route path="/member/settlements" element={<SettlementPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Confirm settlement')).toBeInTheDocument();
    });
    expect(screen.queryByText('Select a different group to view its settlements.')).not.toBeInTheDocument();
  });
});
