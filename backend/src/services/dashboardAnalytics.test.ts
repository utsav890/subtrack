import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildDayBuckets,
  buildMonthBuckets,
  normalizeAnalyticsDays,
  normalizeAnalyticsMonths,
  summarizeDailyAnalytics,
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

  it('builds ascending UTC day buckets ending with today', () => {
    const buckets = buildDayBuckets(3, NOW);
    assert.deepEqual(buckets.map((b) => b.date), ['2026-12-13', '2026-12-14', '2026-12-15']);
    assert.equal(buckets[0].start.toISOString(), '2026-12-13T00:00:00.000Z');
    assert.equal(buckets[2].end.toISOString(), '2026-12-16T00:00:00.000Z');
  });

  it('normalizes the months and days query values within safe bounds', () => {
    assert.equal(normalizeAnalyticsMonths(undefined), 6);
    assert.equal(normalizeAnalyticsMonths('abc'), 6);
    assert.equal(normalizeAnalyticsMonths('0'), 6);
    assert.equal(normalizeAnalyticsMonths('3'), 3);
    assert.equal(normalizeAnalyticsMonths('99'), 12);
    assert.equal(normalizeAnalyticsDays(undefined), 60);
    assert.equal(normalizeAnalyticsDays('0'), 60);
    assert.equal(normalizeAnalyticsDays('7'), 7);
    assert.equal(normalizeAnalyticsDays('999'), 60);
  });

  it('sums expenses and confirmed payments separately without double counting', () => {
    const buckets = buildMonthBuckets(3, NOW);
    const rows: AdminAnalyticsRows = {
      expenses: [
        { date: '2026-10-05T10:00:00.000Z', amount: '100.25' },
        { date: '2026-10-20T10:00:00.000Z', amount: '50.75' },
        { date: '2026-12-01T10:00:00.000Z', amount: 0.1 },
      ],
      payments: [
        { date: '2026-10-10T10:00:00.000Z', amount: '40.00' },
        { date: '2026-12-03T10:00:00.000Z', amount: '25.50' },
        // A partial payment is a real confirmed payment. Its own amount counts once.
        { date: '2026-12-04T10:00:00.000Z', amount: '10.00' },
        // Outside the 3-month window.
        { date: '2026-09-30T23:59:59.000Z', amount: '999.00' },
      ],
      users: [
        { createdAt: '2026-11-01T00:00:00.000Z' },
        { createdAt: '2026-11-20T00:00:00.000Z' },
        { createdAt: '2026-08-01T00:00:00.000Z' },
      ],
      groups: [{ createdAt: '2026-12-02T00:00:00.000Z' }],
      historyStart: '2026-10-01T00:00:00.000Z',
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
      hasData: true,
    });
    assert.equal(result[1].month, '2026-11');
    assert.equal(result[1].newUsers, 2);
    assert.equal(result[1].expenseVolume, 0);
    assert.equal(result[1].settlementVolume, 0);
    assert.equal(result[1].hasData, true);
    assert.deepEqual(result[2], {
      month: '2026-12',
      expenseVolume: 0.1,
      expenseCount: 1,
      settlementVolume: 35.5,
      settlementCount: 2,
      newUsers: 0,
      newGroups: 1,
      transactionCount: 3,
      hasData: true,
    });
  });

  it('marks months before recorded history as missing data, not real zero', () => {
    const buckets = buildMonthBuckets(4, NOW);
    const rows: AdminAnalyticsRows = {
      expenses: [{ date: '2026-11-05T10:00:00.000Z', amount: 10 }],
      payments: [],
      users: [],
      groups: [],
      historyStart: '2026-11-01T00:00:00.000Z',
    };

    const result = summarizeMonthlyAnalytics(rows, buckets);

    assert.deepEqual(result.map((bucket) => bucket.month), ['2026-09', '2026-10', '2026-11', '2026-12']);
    assert.equal(result[0].hasData, false);
    assert.equal(result[1].hasData, false);
    assert.equal(result[2].hasData, true);
    assert.equal(result[3].hasData, true);
    // October is covered by history and has a real zero.
    assert.equal(result[1].expenseVolume, 0);
  });

  it('returns zero buckets with no data when there are no rows at all', () => {
    const buckets = buildMonthBuckets(2, NOW);
    const result = summarizeMonthlyAnalytics(
      { expenses: [], payments: [], users: [], groups: [], historyStart: null },
      buckets,
    );
    assert.equal(result.length, 2);
    assert.ok(result.every((bucket) => bucket.transactionCount === 0 && bucket.expenseVolume === 0));
    assert.ok(result.every((bucket) => bucket.hasData === false));
  });

  it('ignores negative amounts so reversed or invalid rows never reduce totals', () => {
    const buckets = buildMonthBuckets(1, NOW);
    const result = summarizeMonthlyAnalytics(
      {
        expenses: [
          { date: '2026-12-02T00:00:00.000Z', amount: 25 },
          { date: '2026-12-03T00:00:00.000Z', amount: -25 },
        ],
        payments: [
          { date: '2026-12-04T00:00:00.000Z', amount: 10 },
          { date: '2026-12-05T00:00:00.000Z', amount: -10 },
        ],
        users: [],
        groups: [],
        historyStart: '2026-12-01T00:00:00.000Z',
      },
      buckets,
    );
    assert.equal(result[0].expenseVolume, 25);
    assert.equal(result[0].expenseCount, 1);
    assert.equal(result[0].settlementVolume, 10);
    assert.equal(result[0].settlementCount, 1);
  });

  it('summarizes daily buckets with separate expense and confirmed payment volumes', () => {
    const buckets = buildDayBuckets(2, NOW);
    const result = summarizeDailyAnalytics(
      {
        expenses: [{ date: '2026-12-14T10:00:00.000Z', amount: 30 }],
        payments: [{ date: '2026-12-15T09:00:00.000Z', amount: 12.5 }],
        users: [{ createdAt: '2026-12-15T09:00:00.000Z' }],
        groups: [],
        historyStart: '2026-12-14T00:00:00.000Z',
      },
      buckets,
    );
    assert.equal(result.length, 2);
    assert.equal(result[0].date, '2026-12-14');
    assert.equal(result[0].expenseVolume, 30);
    assert.equal(result[0].settlementVolume, 0);
    assert.equal(result[0].hasData, true);
    assert.equal(result[1].settlementVolume, 12.5);
    assert.equal(result[1].newUsers, 1);
    assert.equal(result[1].transactionCount, 1);
  });
});
