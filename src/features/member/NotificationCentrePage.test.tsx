import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NotificationCentrePage } from './NotificationCentrePage';
import { NotificationProvider } from '../../context/NotificationContext';
import { ToastProvider } from '../../context/ToastContext';
import { ToastContainer } from '../../components/ui/Toast';
import { apiClient } from '../../services/apiClient';
import type { MemberNotification } from '../../types/domain';

const mocks = vi.hoisted(() => ({
  user: { id: 'user-a', name: 'Member A', email: 'a@example.com', role: 'member' },
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

const now = new Date();

function daysAgo(days: number, hour = 12): string {
  const date = new Date(now);
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function makeNotification(overrides: Partial<MemberNotification> & { id: string; title: string }): MemberNotification {
  return {
    body: 'Notification body text',
    createdAt: now.toISOString(),
    read: false,
    type: 'info',
    eventType: null,
    actionUrl: null,
    groupId: null,
    relatedId: null,
    ...overrides,
  };
}

function setup(notifications: MemberNotification[]) {
  const listSpy = vi.spyOn(apiClient, 'listMyNotifications').mockResolvedValue({
    notifications,
    unread_count: notifications.filter((item) => !item.read).length,
    total: notifications.length,
  } as any);
  const deleteSpy = vi.spyOn(apiClient, 'deleteNotification').mockResolvedValue({ success: true } as any);
  const markReadSpy = vi.spyOn(apiClient, 'markNotificationRead').mockResolvedValue({ success: true } as any);
  const markAllSpy = vi.spyOn(apiClient, 'markAllNotificationsRead').mockResolvedValue({ success: true } as any);
  const confirmSpy = vi.spyOn(apiClient, 'confirmPayment').mockResolvedValue({
    payment: {},
    settlementCompleted: false,
  } as any);
  const rejectSpy = vi.spyOn(apiClient, 'rejectPayment').mockResolvedValue({ payment: {} } as any);
  const dashboardSpy = vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue({
    groups: [{ group: { id: 'group-1' }, currentMemberId: 'member-a' }],
    pendingSettlements: notifications
      .filter((item) => item.eventType === 'payment_submitted' && item.relatedId)
      .map((item) => ({
        groupId: 'group-1',
        awaitingPayments: [{ id: item.relatedId, settlementId: 'settlement-1' }],
        breakdown: [{ settlementId: 'settlement-1', toMemberId: 'member-a' }],
      })),
  } as any);
  return { listSpy, deleteSpy, markReadSpy, markAllSpy, confirmSpy, rejectSpy, dashboardSpy };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/member/notifications']}>
      <ToastProvider>
        <NotificationProvider>
          <NotificationCentrePage />
          <ToastContainer />
        </NotificationProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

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
  vi.useRealTimers();
});

describe('NotificationCentrePage', () => {
  it('groups by local date, keeps filter counts, scrolls filters, and filters the list', async () => {
    setup([
      makeNotification({ id: 'n1', title: 'Expense today', type: 'expense', createdAt: now.toISOString() }),
      makeNotification({ id: 'n2', title: 'Payment yesterday', type: 'settlement', read: true, createdAt: daysAgo(1) }),
      makeNotification({ id: 'n3', title: 'Group this week', type: 'info', read: true, createdAt: daysAgo(3) }),
      makeNotification({ id: 'n4', title: 'Reminder earlier', type: 'reminder', createdAt: daysAgo(10) }),
    ]);
    renderPage();

    expect(await screen.findByText('Expense today')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'This Week' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Earlier' })).toBeInTheDocument();

    const expensesTab = screen.getByRole('tab', { name: /Expenses/ });
    expect(expensesTab).toHaveTextContent('1');
    const scrollContainer = screen.getByRole('tablist').parentElement;
    expect(scrollContainer).toHaveClass('overflow-x-auto');
    expect(screen.getByRole('tablist')).toHaveClass('w-max', 'min-w-full');

    fireEvent.click(expensesTab);
    await waitFor(() => expect(screen.queryByText('Payment yesterday')).not.toBeInTheDocument());
    expect(screen.getByText('Expense today')).toBeInTheDocument();
    expect(expensesTab).toHaveAttribute('aria-selected', 'true');
  });

  it('refreshes from the backend and updates unread counts when marking one read', async () => {
    const { listSpy, markReadSpy } = setup([
      makeNotification({ id: 'n1', title: 'Unread item', read: false }),
      makeNotification({ id: 'n2', title: 'Read item', read: true }),
    ]);
    renderPage();

    expect(await screen.findByText('Unread item')).toBeInTheDocument();
    expect(screen.getByText('1 unread notification')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark Unread item as read' }));
    await waitFor(() => expect(markReadSpy).toHaveBeenCalledWith('n1'));
    expect(await screen.findByText('All caught up')).toBeInTheDocument();

    const callsBefore = listSpy.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(listSpy.mock.calls.length).toBe(callsBefore + 1));
  });

  it('shows pending payment confirmations separately from unread notifications', async () => {
    const { dashboardSpy, confirmSpy } = setup([
      makeNotification({
        id: 'pending-payment',
        title: 'Payment submitted',
        type: 'settlement',
        eventType: 'payment_submitted',
        relatedId: 'payment-1',
        read: true,
      }),
    ]);
    renderPage();

    expect(await screen.findByText('1 payment confirmation pending')).toBeInTheDocument();
    expect(screen.queryByText('All caught up')).not.toBeInTheDocument();

    dashboardSpy.mockResolvedValue({ groups: [], pendingSettlements: [] } as any);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm payment' }));
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledWith('payment-1'));
    expect(await screen.findByText('All caught up')).toBeInTheDocument();
  });

  it('keeps actionable confirmations visible if their notification was dismissed', async () => {
    const { dashboardSpy } = setup([]);
    dashboardSpy.mockResolvedValue({
      groups: [{ group: { id: 'group-1' }, currentMemberId: 'member-a' }],
      pendingSettlements: [
        {
          groupId: 'group-1',
          awaitingPayments: [{ id: 'payment-2', settlementId: 'settlement-2' }],
          breakdown: [{ settlementId: 'settlement-2', toMemberId: 'member-a' }],
        },
      ],
    } as any);
    renderPage();

    expect(await screen.findByText('1 payment confirmation pending')).toBeInTheDocument();
    expect(screen.queryByText('All caught up')).not.toBeInTheDocument();
  });

  it('removes stale confirmation copy and actions for a payment no longer awaiting review', async () => {
    const { dashboardSpy } = setup([
      makeNotification({
        id: 'old-payment',
        title: 'Ajay reported payment of ₹445.33',
        type: 'settlement',
        eventType: 'payment_submitted',
        relatedId: 'old-payment-id',
        body: 'For "Dinner" - awaiting your confirmation',
        read: true,
      }),
    ]);
    dashboardSpy.mockResolvedValue({ groups: [], pendingSettlements: [] } as any);
    renderPage();

    expect(await screen.findByText(/This payment is no longer awaiting confirmation/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  });

  it('rechecks pending confirmation status on refresh', async () => {
    const { dashboardSpy } = setup([
      makeNotification({
        id: 'pending-payment',
        title: 'Payment submitted',
        type: 'settlement',
        eventType: 'payment_submitted',
        relatedId: 'payment-3',
        read: true,
      }),
    ]);
    renderPage();

    expect(await screen.findByText('1 payment confirmation pending')).toBeInTheDocument();
    dashboardSpy.mockResolvedValue({ groups: [], pendingSettlements: [] } as any);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    expect(await screen.findByText('All caught up')).toBeInTheDocument();
  });

  it('deletes one notification with Undo and sends the delete only after the undo window', async () => {
    const { deleteSpy } = setup([makeNotification({ id: 'n1', title: 'Delete me', read: true })]);
    renderPage();

    expect(await screen.findByText('Delete me')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Delete me' }));
    await waitFor(() => expect(screen.queryByText('Delete me')).not.toBeInTheDocument());
    expect(deleteSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Delete me')).toBeInTheDocument();
    expect(deleteSpy).not.toHaveBeenCalled();

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Delete Delete me' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(deleteSpy).toHaveBeenCalledWith('n1');
  });

  it('asks for confirmation with the count before clearing read notifications', async () => {
    const { deleteSpy } = setup([
      makeNotification({ id: 'n1', title: 'Read one', read: true }),
      makeNotification({ id: 'n2', title: 'Unread two', read: false }),
      makeNotification({ id: 'n3', title: 'Read three', read: true }),
    ]);
    renderPage();

    await screen.findByText('Read one');
    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Clear read' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Clear 2 read notifications?')).toBeInTheDocument();
    expect(within(dialog).getByText(/deletes 2 read notifications/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deleteSpy).not.toHaveBeenCalled();

    fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Clear read' }));
    const confirmDialog = await screen.findByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Clear read' }));
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledTimes(2));
    expect(deleteSpy).toHaveBeenCalledWith('n1');
    expect(deleteSpy).toHaveBeenCalledWith('n3');
    expect(deleteSpy).not.toHaveBeenCalledWith('n2');
    await waitFor(() => expect(screen.queryByText('Read one')).not.toBeInTheDocument());
    expect(screen.getByText('Unread two')).toBeInTheDocument();
  });

  it('confirms and rejects reported payments through the existing workflows', async () => {
    const { confirmSpy, rejectSpy } = setup([
      makeNotification({
        id: 'n1',
        title: 'Riya reported payment of ₹500',
        type: 'settlement',
        eventType: 'payment_submitted',
        relatedId: 'pay-1',
        actionUrl: '/member/settlements',
      }),
      makeNotification({
        id: 'n2',
        title: 'Arjun reported payment of ₹250',
        type: 'settlement',
        eventType: 'payment_submitted',
        relatedId: 'pay-2',
        actionUrl: '/member/settlements',
      }),
    ]);
    renderPage();

    const firstTitle = await screen.findByText('Riya reported payment of ₹500');
    const firstCard = firstTitle.closest('li')!;
    fireEvent.click(within(firstCard).getByRole('button', { name: 'Confirm' }));
    const confirmDialog = await screen.findByRole('dialog');
    expect(within(confirmDialog).getByText('Confirm this payment?')).toBeInTheDocument();
    expect(confirmSpy).not.toHaveBeenCalled();
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Cancel' }));
    expect(confirmSpy).not.toHaveBeenCalled();

    fireEvent.click(within(firstCard).getByRole('button', { name: 'Confirm' }));
    const confirmAgain = await screen.findByRole('dialog');
    fireEvent.click(within(confirmAgain).getByRole('button', { name: 'Confirm payment' }));
    await waitFor(() => expect(confirmSpy).toHaveBeenCalledWith('pay-1'));
    expect(await screen.findByText('Payment confirmed')).toBeInTheDocument();

    const secondCard = screen.getByText('Arjun reported payment of ₹250').closest('li')!;
    fireEvent.click(within(secondCard).getByRole('button', { name: 'Reject' }));
    const rejectDialog = await screen.findByRole('dialog');
    fireEvent.change(within(rejectDialog).getByLabelText('Reason (optional)'), {
      target: { value: 'Money not received' },
    });
    fireEvent.click(within(rejectDialog).getByRole('button', { name: 'Reject payment' }));
    await waitFor(() => expect(rejectSpy).toHaveBeenCalledWith('pay-2', 'Money not received'));
  });
});
