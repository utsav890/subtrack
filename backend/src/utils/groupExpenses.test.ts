import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sumValidGroupExpenseAmounts } from './groupExpenses';

describe('sumValidGroupExpenseAmounts', () => {
  it('excludes deleted and reversed rows from group spend', () => {
    const total = sumValidGroupExpenseAmounts([
      { amount: 2500 },
      { amount: 1669 },
      { amount: 700, deletedAt: new Date() },
      { amount: 471, reversedAt: new Date() },
    ]);

    assert.equal(total, 4169);
  });

  it('supports Prisma decimal values without counting invalid amounts', () => {
    const total = sumValidGroupExpenseAmounts([
      { amount: { toNumber: () => 85 } },
      { amount: Number.NaN },
      { amount: -15 },
    ]);

    assert.equal(total, 85);
  });
});
