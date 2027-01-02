export interface GroupExpenseAmount {
  amount: { toNumber(): number } | number | string;
  deletedAt?: Date | string | null;
  reversedAt?: Date | string | null;
}

export function sumValidGroupExpenseAmounts(expenses: GroupExpenseAmount[]): number {
  const totalPaise = expenses.reduce((total, expense) => {
    if (expense.deletedAt || expense.reversedAt) return total;
    const amount =
      typeof expense.amount === 'object'
        ? expense.amount.toNumber()
        : Number(expense.amount);
    return Number.isFinite(amount) && amount > 0
      ? total + Math.round(amount * 100)
      : total;
  }, 0);
  return totalPaise / 100;
}
