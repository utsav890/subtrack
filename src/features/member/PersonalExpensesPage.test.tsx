import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PersonalExpensesPage } from './PersonalExpensesPage';

// Mock framer-motion (avoids hook issues in jsdom)
// Modal.tsx imports from 'framer-motion'; Button.tsx imports motion.button from 'framer-motion'.
// vi.mock factories are hoisted; define everything inline.
vi.mock('framer-motion', () => {
  const MotionComp = ({ children, ...props }: any) => {
    const isButton = props.type === 'button' || props.type === 'submit' || props.role === 'button';
    return isButton ? (
      <button {...props}>{children}</button>
    ) : (
      <div {...props}>{children}</div>
    );
  };
  const motion = new Proxy(MotionComp, {
    get: (target: any, prop: string) => {
      if (prop === '__esModule') return false;
      if (prop === 'default') return target;
      return target;
    },
  });
  return { motion, AnimatePresence: ({ children }: any) => <>{children}</>, MotionConfig: ({ children }: any) => <>{children}</>, useReducedMotion: () => false };
});
vi.mock('motion/react', () => {
  const MotionComp = ({ children, ...props }: any) => {
    const isButton = props.type === 'button' || props.type === 'submit' || props.role === 'button';
    return isButton ? (
      <button {...props}>{children}</button>
    ) : (
      <div {...props}>{children}</div>
    );
  };
  const motion = new Proxy(MotionComp, {
    get: (target: any, prop: string) => {
      if (prop === '__esModule') return false;
      if (prop === 'default') return target;
      return target;
    },
  });
  return {
    motion,
    AnimatePresence: ({ children }: any) => <>{children}</>,
    MotionConfig: ({ children }: any) => <>{children}</>,
    useReducedMotion: () => false,
  };
});

// Mock apiClient module
vi.mock('../../services/apiClient', () => ({
  apiClient: {
    createPersonalExpense: vi.fn(),
    updatePersonalExpense: vi.fn(),
    deletePersonalExpense: vi.fn(),
    listPersonalExpenses: vi.fn(),
    setPersonalBudget: vi.fn(),
  },
}));

// Mock ToastContext
vi.mock('../../context/ToastContext', () => ({
  useToast: vi.fn(() => ({ showToast: vi.fn() })),
}));

import { apiClient } from '../../services/apiClient';

const mockedCreate = vi.mocked(apiClient.createPersonalExpense);
const mockedList = vi.mocked(apiClient.listPersonalExpenses);

beforeEach(() => {
  vi.clearAllMocks();
  mockedList.mockResolvedValue({
    expenses: [],
    summary: {
      month: '2026-01',
      totalSpent: 0,
      totalSpentPaise: 0,
      budget: 0,
      budgetPaise: 0,
      remaining: 0,
      remainingPaise: 0,
      categoryBreakdown: [],
      trends: [],
      utilizationPercent: 0,
      overBudget: false,
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PersonalExpensesPage mutation guards', () => {
  it('prevents duplicate personal expense creation on double-submit', async () => {
    let resolveCreate: ((v: unknown) => void) | undefined;
    const createPending = new Promise((res) => {
      resolveCreate = res;
    });
    mockedCreate.mockResolvedValue(createPending as never);

    render(<PersonalExpensesPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Add Personal Expense').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('Add Personal Expense')[0]);

    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Groceries' } });
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '10.00' } });

    fireEvent.click(screen.getByText('Add Expense'));
    expect(mockedCreate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Add Expense'));
    expect(mockedCreate).toHaveBeenCalledTimes(1);

    resolveCreate!({
      id: 'e1',
      title: 'Groceries',
      amount: 10,
      amountPaise: 1000,
      category: 'food',
      date: '2026-01-01',
    });
    await waitFor(() => {
      expect(mockedCreate).toHaveBeenCalledTimes(1);
    });
  });

  it('calls createPersonalExpense exactly once for a single submission', async () => {
    mockedCreate.mockResolvedValue({
      id: 'e1',
      title: 'Coffee',
      amount: 5,
      amountPaise: 500,
      category: 'food',
      date: '2026-01-01',
    } as never);

    render(<PersonalExpensesPage />);

    await waitFor(() => {
      expect(screen.getAllByText('Add Personal Expense').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('Add Personal Expense')[0]);

    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Coffee' } });
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: '5.00' } });

    fireEvent.click(screen.getByText('Add Expense'));

    expect(mockedCreate).toHaveBeenCalledTimes(1);
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Coffee', amount: '5.00' }),
    );
  });
});
