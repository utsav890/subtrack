import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MemberGroupsPage } from './MemberGroupsPage';
import { apiClient } from '../../services/apiClient';

const showToast = vi.fn();

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast }),
}));

const groupGareeb = {
  group: { id: 'g1', name: 'Gareeb', description: 'Flat expenses' },
  memberCount: 3,
  totalExpenses: 49,
  myBalance: 0,
  membersPreview: [
    { id: 'm1', name: 'Utsav sachan', avatarUrl: null },
    { id: 'm2', name: 'AM', avatarUrl: null },
  ],
  recentExpenses: [
    {
      id: 'e1',
      title: 'Rasmalai',
      amount: 49,
      date: '2026-12-28T10:00:00.000Z',
      paidByName: 'AM',
    },
  ],
};

const groupTrip = {
  group: { id: 'g2', name: 'Trip Crew', description: 'Weekend trips' },
  memberCount: 5,
  totalExpenses: 1200,
  myBalance: 400,
  membersPreview: [
    { id: 'm3', name: 'Neha', avatarUrl: null },
    { id: 'm4', name: 'Rahul', avatarUrl: null },
  ],
  recentExpenses: [
    {
      id: 'e2',
      title: 'Hotel',
      amount: 1200,
      date: '2026-11-20T10:00:00.000Z',
      paidByName: 'Neha',
    },
  ],
};

const groupOffice = {
  group: { id: 'g3', name: 'Office Lunch', description: '' },
  memberCount: 2,
  totalExpenses: 300,
  myBalance: -120,
  membersPreview: [{ id: 'm5', name: 'Rahul', avatarUrl: null }],
  recentExpenses: [],
};

function dashboardWith(groups: any[]) {
  return {
    totalOwed: 400,
    totalOwe: 120,
    netBalance: 280,
    groups,
    recentExpenses: [],
    pendingSettlements: [],
    upcomingSubscriptions: [],
    personalSummary: null,
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <MemberGroupsPage />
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

describe('MemberGroupsPage', () => {
  it('shows group cards with members, expenses, balance status, recent activity and detail links', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      dashboardWith([groupGareeb, groupTrip, groupOffice]) as any,
    );

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Gareeb')).toBeInTheDocument();
      expect(screen.getByText('Trip Crew')).toBeInTheDocument();
      expect(screen.getByText('Office Lunch')).toBeInTheDocument();
    });

    expect(screen.getByText('3 members')).toBeInTheDocument();
    expect(screen.getByText('5 members')).toBeInTheDocument();
    expect(screen.getByText('2 members')).toBeInTheDocument();

    expect(screen.getByText('Settled')).toBeInTheDocument();
    expect(screen.getByText('You are owed')).toBeInTheDocument();
    expect(screen.getByText('You owe')).toBeInTheDocument();

    expect(screen.getAllByText('₹49').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹1,200').length).toBeGreaterThan(0);
    expect(screen.getByText('₹300')).toBeInTheDocument();
    expect(screen.getByText('₹400')).toBeInTheDocument();
    expect(screen.getByText('₹120')).toBeInTheDocument();

    // Recent activity shows payer and date where available.
    expect(screen.getByText('Rasmalai')).toBeInTheDocument();
    expect(screen.getByText(/Paid by AM/)).toBeInTheDocument();
    expect(screen.getByText('Hotel')).toBeInTheDocument();
    expect(screen.getByText(/Paid by Neha/)).toBeInTheDocument();
    expect(screen.getByText('No recent activity yet.')).toBeInTheDocument();

    // Member initials/avatars come from the server member preview.
    expect(screen.getByLabelText('Utsav sachan')).toBeInTheDocument();
    expect(screen.getByLabelText('Neha')).toBeInTheDocument();

    const link = screen.getByRole('link', { name: 'Open Gareeb group details' });
    expect(link).toHaveAttribute('href', '/member/groups/g1');
  });

  it('searches by group name and shows a clearable no-results state', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      dashboardWith([groupGareeb, groupTrip, groupOffice]) as any,
    );

    renderPage();
    await waitFor(() => {
      expect(screen.getByText('Gareeb')).toBeInTheDocument();
    });

    const searchInput = screen.getByLabelText('Search groups by name');
    fireEvent.change(searchInput, { target: { value: 'trip' } });

    expect(screen.getByText('Trip Crew')).toBeInTheDocument();
    expect(screen.queryByText('Gareeb')).not.toBeInTheDocument();
    expect(screen.queryByText('Office Lunch')).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'no such group' } });
    expect(await screen.findByText('No groups found')).toBeInTheDocument();
    expect(screen.getByText(/No groups match "no such group"/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => {
      expect(screen.getByText('Gareeb')).toBeInTheDocument();
      expect(screen.getByText('Trip Crew')).toBeInTheDocument();
      expect(screen.getByText('Office Lunch')).toBeInTheDocument();
    });
  });

  it('sorts by recent activity, total expenses and member count', async () => {
    vi.spyOn(apiClient, 'getDashboardData').mockResolvedValue(
      dashboardWith([groupOffice, groupTrip, groupGareeb]) as any,
    );

    renderPage();
    await waitFor(() => {
      expect(screen.getByText('Gareeb')).toBeInTheDocument();
    });

    const headingNames = () =>
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent);

    // Default: recent activity (Gareeb has the newest expense).
    expect(headingNames()).toEqual(['Gareeb', 'Trip Crew', 'Office Lunch']);

    const sortButton = screen.getByRole('button', { name: /Sort groups/i });
    expect(sortButton).toHaveTextContent('Sort: Recent activity');

    fireEvent.click(sortButton);
    fireEvent.click(screen.getByRole('option', { name: 'Total expenses' }));
    expect(headingNames()).toEqual(['Trip Crew', 'Office Lunch', 'Gareeb']);
    expect(sortButton).toHaveTextContent('Sort: Total expenses');

    fireEvent.click(sortButton);
    fireEvent.click(screen.getByRole('option', { name: 'Member count' }));
    expect(headingNames()).toEqual(['Trip Crew', 'Gareeb', 'Office Lunch']);

    fireEvent.click(sortButton);
    fireEvent.click(screen.getByRole('option', { name: 'Recent activity' }));
    expect(headingNames()).toEqual(['Gareeb', 'Trip Crew', 'Office Lunch']);
  });

  it('shows the no-groups empty state and preserves the create group workflow', async () => {
    const dashboardSpy = vi
      .spyOn(apiClient, 'getDashboardData')
      .mockResolvedValueOnce(dashboardWith([]) as any)
      .mockResolvedValueOnce(dashboardWith([groupGareeb]) as any);
    const createSpy = vi.spyOn(apiClient, 'createGroup').mockResolvedValue({ id: 'g-new' } as any);

    renderPage();

    expect(await screen.findByText('No groups yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Create Your First Group/ }));

    const nameInput = await screen.findByLabelText(/Group Name/);
    const descInput = screen.getByLabelText(/Description/);

    // Empty name does not submit.
    fireEvent.click(document.querySelector('button[form="create-group-form"]') as HTMLButtonElement);
    expect(createSpy).not.toHaveBeenCalled();

    fireEvent.change(nameInput, { target: { value: '  Weekend Crew  ' } });
    fireEvent.change(descInput, { target: { value: '  Trips  ' } });
    fireEvent.click(document.querySelector('button[form="create-group-form"]') as HTMLButtonElement);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({ name: 'Weekend Crew', description: 'Trips' });
    });
    expect(dashboardSpy).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Gareeb')).toBeInTheDocument();
  });
});
