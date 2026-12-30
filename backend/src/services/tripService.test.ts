import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { computeTripBudget, resolveTripStatus } from './tripService';

describe('trip domain helpers', () => {
  it('derives lifecycle status from dates without overriding completed or archived', () => {
    const now = new Date('2026-06-15T10:00:00Z');
    assert.equal(resolveTripStatus('UPCOMING', '2026-07-01', '2026-07-05', now), 'UPCOMING');
    assert.equal(resolveTripStatus('UPCOMING', '2026-06-14', '2026-06-18', now), 'ACTIVE');
    assert.equal(resolveTripStatus('ACTIVE', '2026-06-01', '2026-06-10', now), 'COMPLETED');
    assert.equal(resolveTripStatus('ARCHIVED', '2026-06-14', '2026-06-18', now), 'ARCHIVED');
  });

  it('computes budget, warnings, category, member and daily spending in paise', () => {
    const expenses = [
      {
        id: 'e1', category: 'TRAVEL', amountPaise: 600000, date: '2026-06-15T00:00:00Z',
        payers: [{ memberId: 'm1', amountPaise: 600000 }],
      },
      {
        id: 'e2', category: 'FOOD', amountPaise: 300000, date: '2026-06-16T00:00:00Z',
        payers: [{ memberId: 'm2', amountPaise: 200000 }, { memberId: 'm3', amountPaise: 100000 }],
      },
      {
        id: 'e3', category: 'FOOD', amountPaise: 999999, date: '2026-06-16T00:00:00Z',
        deletedAt: new Date('2026-06-17'),
      },
    ];
    const result = computeTripBudget(expenses, 1000000);
    assert.equal(result.totalSpentPaise, 900000);
    assert.equal(result.remainingPaise, 100000);
    assert.equal(result.utilizationPercent, 90);
    assert.equal(result.warningLevel, 'WARN_90');
    assert.equal(result.byCategory[0].category, 'TRAVEL');
    assert.equal(result.byCategory[0].percentage, 67);
    assert.equal(result.byMember.find((row) => row.memberId === 'm2')?.amountPaise, 200000);
    assert.deepEqual(result.dailyTrend, [
      { date: '2026-06-15', amountPaise: 600000 },
      { date: '2026-06-16', amountPaise: 300000 },
    ]);

    assert.equal(computeTripBudget(expenses, 800000).warningLevel, 'OVER_100');
    assert.equal(computeTripBudget(expenses, 1200000).warningLevel, 'WARN_75');
    assert.equal(computeTripBudget(expenses, null).utilizationPercent, null);
  });
});
