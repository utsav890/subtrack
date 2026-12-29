import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildMonthBuckets,
  normalizeAnalyticsMonths,
  summarizeMonthlyAnalytics,
  type AdminAnalyticsRows,
} from './dashboardAnalytics';

const NOW = new Date('2026-12-15T12:00:00.000Z');

describe('admin dashboard analytics', () => {
  it('builds ascending UTC month buckets ending with the current month', () => {
    const buckets = buildMonthBuckets(3, NOW);
    assert.deepEqual(buckets.map((b) => b.month), ['2026-10', '2026-11', '2026-12']);
    assert.equal(buckets[0].start.toISOString(), '2026-10-01T00:00:00.000Z');
    assert.equal(buckets[2].end.toISOString(), '2027-01-01T00:00:00.000Z');
  });

  it('normalizes the months query value within safe bounds', () => {
    assert.equal(normalizeAnalyticsMonths(undefined), 6);
    assert.equal(normalizeAnalyticsMonths('abc'), 6);
    assert.equal(normalizeAnalyticsMonths('0'), 6);
    assert.equal(normalizeAnalyticsMonths('3'), 3);
    assert.equal(normalizeAnalyticsMonths('99'), 12);
  });

  it('sums expenses and settlements separately without double counting', () => {
    const buckets = buildMonthBuckets(3, NOW);
    const rows: AdminAnalyticsRows = {
      expenses: [
        { date: '2026-10-05T10:00:00.000Z', amount: '100.25' },
        { date: '2026-10-20T10:00:00.000Z', amount: '50.75' },
        { date: '2026-12-01T10:00:00.000Z', amount: 0.1 },
      ],
      settlements: [
        { createdAt: '2026-10-10T10:00:00.000Z', amount: '40.00' },
        { createdAt: '2026-12-03T10:00:00.000Z', amount: '25.50' },
        // Outside the 3-month window.
        { createdAt: '2026-09-30T23:59:59.000Z', amount: '999.00' },
      ],
      users: [
        { createdAt: '2026-11-01T00:00:00.000Z' },
        { createdAt: '2026-11-20T00:00:00.000Z' },
        { createdAt: '2026-08-01T00:00:00.000Z' },
      ],
      groups: [{ createdAt: '2026-12-02T00:00:00.000Z' }],
    };

    const result = summarizeMonthlyAnalytics(rows, buckets);

    assert.deepEqual(result[0], {
      month: '2026-10',
      expenseVolume: 151,
      expenseCount: 2,
      settlementVolume: 40,
      settlementCount: 1,
      newUsers: 0,
      newGroups: 0,
      transactionCount: 3,
    });
    assert.equal(result[1].month, '2026-11');
    assert.equal(result[1].newUsers, 2);
    assert.equal(result[1].expenseVolume, 0);
    assert.equal(result[1].settlementVolume, 0);
    assert.deepEqual(result[2], {
      month: '2026-12',
      expenseVolume: 0.1,
      expenseCount: 1,
      settlementVolume: 25.5,
      settlementCount: 1,
      newUsers: 0,
      newGroups: 1,
      transactionCount: 2,
    });
  });

  it('returns zero buckets when there are no rows', () => {
    const buckets = buildMonthBuckets(2, NOW);
    const result = summarizeMonthlyAnalytics(
      { expenses: [], settlements: [], users: [], groups: [] },
      buckets,
    );
    assert.equal(result.length, 2);
    assert.ok(result.every((bucket) => bucket.transactionCount === 0 && bucket.expenseVolume === 0));
  });
});
