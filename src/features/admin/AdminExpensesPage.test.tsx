import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AdminExpensesPage } from './AdminExpensesPage';
import { apiClient } from '../../services/apiClient';

const showToast = vi.fn();

vi.mock('../../context/ToastContext', () => ({
  useToast: () => ({ showToast }),
}));

const expenses = [
  {
    id: 'e1',
    groupId: 'g1',
    title: 'Rasmalai',
    amount: 300,
    category: 'food',
    date: '2026-12-26T10:00:00.000Z',
    paidBy: { name: 'AM' },
    participants: ['m1', 'm2'],
    splitMethod: 'equal',
    shares: [],
    createdBy: 'u1',
    createdAt: '2026-12-26T10:00:00.000Z',
    updatedAt: '2026-12-26T10:00:00.000Z',
    group: { name: 'Gareeb' },
  },
  {
    id: 'e2',
    groupId: 'g1',
    title: 'Auto ride',
    amount: 100,
    category: 'transport',
    date: '2026-12-20T10:00:00.000Z',
    participants: ['m1', 'm2'],
    splitMethod: 'equal',
    shares: [],
    createdBy: 'u1',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    group: { name: 'Gareeb' },
    paidBy: { name: 'Utsav' },
  },
  {
    id: 'e3',
    groupId: 'g2',
    title: 'Diwali sweets and a very long expense name that should wrap cleanly',
    amount: 200,
    category: 'food',
    date: '2026-11-15T10:00:00.000Z',
    participants: ['m3'],
    splitMethod: 'custom',
    shares: [],
    createdBy: 'u2',
    createdAt: '2026-11-15T10:00:00.000Z',
    updatedAt: '2026-11-15T10:00:00.000Z',
    group: { name: 'Office' },
    paidBy: { name: 'Zara' },
  },
  {
    id: 'e4',
    groupId: 'g2',
    title: 'Headphones',
    amount: 400,
    category: 'shopping',
    date: '2026-12-01T10:00:00.000Z',
    participants: ['m1'],
    splitMethod: 'equal',
    shares: [],
    createdBy: 'u1',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    group: { name: 'Office' },
    paidBy: { name: 'AM' },
  },
];

const groups = [
  { id: 'g1', name: 'Gareeb' },
  { id: 'g2', name: 'Office' },
];

function setupMocks() {
  vi.spyOn(apiClient, 'adminListAllExpenses').mockResolvedValue(expenses as any);
  vi.spyOn(apiClient, 'listGroups').mockResolvedValue(groups as any);
  vi.spyOn(apiClient, 'deleteExpense').mockResolvedValue({ success: true } as any);
  vi.spyOn(apiClient, 'updateExpense').mockResolvedValue({} as any);
  vi.spyOn(apiClient, 'adminClearGroupExpenses').mockResolvedValue({
    success: true,
    message: 'cleared',
    deletedCount: 1,
  } as any);
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/expenses']}>
      <Routes>
        <Route path="/admin/expenses" element={<AdminExpensesPage />} />
        <Route path="/member/expenses/:expenseId" element={<div>Expense detail route</div>} />
      </Routes>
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

describe('AdminExpensesPage', () => {
  it('shows the filtered summary, compact expense rows, spending breakdown and accessible actions', async () => {
    renderPage();

    expect(await screen.findByText('Rasmalai')).toBeInTheDocument();
    expect(screen.getAllByText(/Paid by/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('AM').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Gareeb').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Food & Drinks').length).toBeGreaterThan(0);
    expect(screen.getByText('₹300')).toBeInTheDocument();
    expect(screen.getAllByText('26 Dec 2026').length).toBeGreaterThan(0);

    // Summary uses the filtered dataset and is clearly labelled.
    const summary = screen.getByRole('region', { name: 'Expense summary' });
    expect(within(summary).getByText('Expense Summary')).toBeInTheDocument();
    expect(within(summary).getByText('Total expenses')).toBeInTheDocument();
    expect(within(summary).getByText('4')).toBeInTheDocument();
    expect(within(summary).getByText('Total amount')).toBeInTheDocument();
    expect(within(summary).getByText('₹1,000')).toBeInTheDocument();
    expect(within(summary).getByText('Average expense')).toBeInTheDocument();
    expect(within(summary).getByText('₹250')).toBeInTheDocument();

    // Spending breakdown is calculated from the same real expenses.
    expect(screen.getByText('Spending Breakdown')).toBeInTheDocument();
    const foodBar = screen.getByRole('progressbar', { name: 'Food & Drinks share of spending' });
    expect(foodBar).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByText('10%')).toBeInTheDocument();
    expect(screen.getAllByText('₹500').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹400').length).toBeGreaterThan(0);
    expect(screen.getAllByText('₹100').length).toBeGreaterThan(0);

    // Action menu is labelled and opens with clear labels.
    const actionButton = screen.getByRole('button', { name: 'Actions for Rasmalai' });
    expect(actionButton).toHaveAttribute('aria-haspopup', 'menu');
    expect(actionButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(actionButton);
    expect(actionButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'Edit expense' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete expense' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'View details' }));
    expect(await screen.findByText('Expense detail route')).toBeInTheDocument();
  });

  it('sorts expenses by the selected order', async () => {
    renderPage();
    await screen.findByText('Rasmalai');

    const order = () =>
      screen
        .getAllByRole('button', { name: /^Actions for / })
        .map((button) => button.getAttribute('aria-label'));

    expect(order()).toEqual([
      'Actions for Rasmalai',
      'Actions for Auto ride',
      'Actions for Headphones',
      'Actions for Diwali sweets and a very long expense name that should wrap cleanly',
    ]);

    fireEvent.change(screen.getByLabelText('Sort expenses'), { target: { value: 'amount-desc' } });
    expect(order()[0]).toBe('Actions for Headphones');
    expect(order()[3]).toBe('Actions for Auto ride');

    fireEvent.change(screen.getByLabelText('Sort expenses'), { target: { value: 'amount-asc' } });
    expect(order()[0]).toBe('Actions for Auto ride');

    fireEvent.change(screen.getByLabelText('Sort expenses'), { target: { value: 'oldest' } });
    expect(order()[0]).toBe('Actions for Diwali sweets and a very long expense name that should wrap cleanly');

    fireEvent.change(screen.getByLabelText('Sort expenses'), { target: { value: 'payer' } });
    expect(order()[0]).toBe('Actions for Rasmalai');
    expect(order()[3]).toBe('Actions for Diwali sweets and a very long expense name that should wrap cleanly');

    fireEvent.change(screen.getByLabelText('Sort expenses'), { target: { value: 'group' } });
    expect(order()[0]).toBe('Actions for Rasmalai');
    expect(order()[2]).toBe('Actions for Headphones');

    fireEvent.change(screen.getByLabelText('Sort expenses'), { target: { value: 'category' } });
    expect(order()[0]).toBe('Actions for Rasmalai');
  });

  it('shows active filter chips with individual removal, Clear all and filtered summaries', async () => {
    renderPage();
    await screen.findByText('Rasmalai');

    fireEvent.change(screen.getByLabelText('Filter by category'), { target: { value: 'food' } });
    const summary = screen.getByRole('region', { name: 'Expense summary' });
    expect(within(summary).getByText('Filtered Summary')).toBeInTheDocument();
    expect(within(summary).getByText('Calculated from 2 filtered expenses')).toBeInTheDocument();
    expect(within(summary).getByText('₹500')).toBeInTheDocument();
    expect(within(summary).getByText('₹250')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove filter: Category Food & Drinks' })).toBeInTheDocument();

    // Payer search adds another chip.
    fireEvent.change(screen.getByLabelText('Search expenses'), { target: { value: 'zara' } });
    expect(within(summary).getByText('Calculated from 1 filtered expense')).toBeInTheDocument();
    expect(within(summary).getAllByText('₹200').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Remove filter: Search zara' })).toBeInTheDocument();
    expect(screen.queryByText('Rasmalai')).not.toBeInTheDocument();

    // Remove only the search chip.
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Search zara' }));
    expect(screen.getByText('Rasmalai')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove filter: Category Food & Drinks' })).toBeInTheDocument();

    // Group chip and Clear all.
    fireEvent.change(screen.getByLabelText('Filter by group'), { target: { value: 'g1' } });
    expect(screen.getByRole('button', { name: 'Remove filter: Group Gareeb' })).toBeInTheDocument();
    expect(within(summary).getByText('Calculated from 1 filtered expense')).toBeInTheDocument();
    expect(within(summary).getAllByText('₹300').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(within(summary).getByText('Expense Summary')).toBeInTheDocument();
    expect(within(summary).getByText('4')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Active filters:')).not.toBeInTheDocument();
    });
  });

  it('asks for confirmation before delete and deletes only once', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const deleteSpy = vi.spyOn(apiClient, 'deleteExpense').mockResolvedValue({ success: true } as any);
    renderPage();
    await screen.findByText('Rasmalai');

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Rasmalai' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete expense' }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Rasmalai')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
    });

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Rasmalai' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete expense' }));
    await waitFor(() => {
      expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.queryByText('Rasmalai')).not.toBeInTheDocument();
    });
    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(deleteSpy).toHaveBeenCalledWith('e1');
    const summary = screen.getByRole('region', { name: 'Expense summary' });
    expect(within(summary).getByText('3')).toBeInTheDocument();
    expect(within(summary).getByText('₹700')).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith({ variant: 'success', title: 'Expense deleted' });
  });

  it('edits an expense through the existing API and updates the list and summary', async () => {
    const updateSpy = vi.spyOn(apiClient, 'updateExpense').mockResolvedValue({} as any);
    renderPage();
    await screen.findByText('Rasmalai');

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Rasmalai' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit expense' }));

    expect(await screen.findByText('Edit Expense')).toBeInTheDocument();
    const titleInput = screen.getByLabelText(/Title/);
    const amountInput = screen.getByLabelText(/Amount/);
    expect(titleInput).toHaveValue('Rasmalai');
    expect(amountInput).toHaveValue(300);

    fireEvent.change(titleInput, { target: { value: 'Rasmalai bowl' } });
    fireEvent.change(amountInput, { target: { value: '350' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(1);
    });
    expect(updateSpy).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ title: 'Rasmalai bowl', amount: 350, category: 'food' }),
    );
    expect(await screen.findByText('Rasmalai bowl')).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Expense summary' });
    expect(within(summary).getByText('₹1,050')).toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith({ variant: 'success', title: 'Expense updated' });
  });

  it('validates the edit form before calling the API', async () => {
    const updateSpy = vi.spyOn(apiClient, 'updateExpense').mockResolvedValue({} as any);
    renderPage();
    await screen.findByText('Rasmalai');

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Rasmalai' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit expense' }));
    const amountInput = await screen.findByLabelText(/Amount/);
    fireEvent.change(amountInput, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Enter an amount greater than zero.')).toBeInTheDocument();
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('shows an empty state and can clear all filters', async () => {
    renderPage();
    await screen.findByText('Rasmalai');

    fireEvent.change(screen.getByLabelText('Search expenses'), { target: { value: 'nothing matches' } });
    expect(await screen.findByText('No expenses found')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear all filters' }));
    expect(await screen.findByText('Rasmalai')).toBeInTheDocument();
  });
});
