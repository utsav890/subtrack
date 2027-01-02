import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMemberInsights } from './memberInsights';

// Fixed "now": 15 February 2027 UTC.
const NOW = new Date(Date.UTC(2027, 1, 15, 10, 0, 0));

test('keeps personal expense share, total paid and total spending separate', () => {
  const insights = buildMemberInsights({
    now: NOW,
    shareRows: [
      { amountPaise: 40000, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 3)) },
      { amountPaise: 10000, category: 'TRANSPORT', date: new Date(Date.UTC(2027, 1, 9)) },
    ],
    personalRows: [
      { amountPaise: 5000, category: 'food', date: new Date(Date.UTC(2027, 1, 12)) },
    ],
    totalPaidPaise: 90000,
  });

  assert.equal(insights.month, '2027-02');
  assert.equal(insights.previousMonth, '2027-01');
  assert.equal(insights.current.personalSharePaise, 50000);
  assert.equal(insights.current.personalExpensesPaise, 5000);
  assert.equal(insights.current.totalSpendingPaise, 55000);
  assert.equal(insights.current.totalPaidPaise, 90000);
  assert.equal(insights.daysElapsed, 15);
  assert.equal(insights.daysInMonth, 28);
  // Average daily uses total spending (share + personal), not total paid.
  assert.equal(insights.averageDailyPaise, Math.round(55000 / 15));
});

test('category insights combine share and personal spending with percentages', () => {
  const insights = buildMemberInsights({
    now: NOW,
    shareRows: [
      { amountPaise: 42500, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 3)) },
      { amountPaise: 20000, category: 'SHOPPING', date: new Date(Date.UTC(2027, 1, 4)) },
      { amountPaise: 10000, category: 'TRANSPORT', date: new Date(Date.UTC(2027, 1, 5)) },
    ],
    personalRows: [{ amountPaise: 5000, category: 'food', date: new Date(Date.UTC(2027, 1, 6)) }],
    totalPaidPaise: 0,
  });

  assert.equal(insights.categories[0].category, 'food');
  assert.equal(insights.categories[0].amountPaise, 47500);
  assert.equal(insights.categories[0].percentage, 61.3);
  assert.equal(insights.categories[1].category, 'shopping');
  assert.equal(insights.categories[2].category, 'transport');
  const sum = insights.categories.reduce((total, row) => total + row.amountPaise, 0);
  assert.equal(sum, insights.current.totalSpendingPaise);
});

test('reports missing previous-month data instead of inventing values', () => {
  const insights = buildMemberInsights({
    now: NOW,
    shareRows: [{ amountPaise: 10000, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 3)) }],
    personalRows: [],
    totalPaidPaise: 0,
  });

  assert.equal(insights.previous.hasData, false);
  assert.equal(insights.previous.totalSpendingPaise, 0);
  assert.equal(insights.monthly.length, 6);
  assert.equal(insights.monthly[4].month, '2027-01');
  assert.equal(insights.monthly[4].amountPaise, 0);
  assert.equal(insights.monthly[5].month, '2027-02');
  assert.equal(insights.monthly[5].amountPaise, 10000);
});

test('compares with the previous month when data exists', () => {
  const insights = buildMemberInsights({
    now: NOW,
    shareRows: [
      { amountPaise: 10000, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 3)) },
      { amountPaise: 30000, category: 'FOOD', date: new Date(Date.UTC(2027, 0, 10)) },
    ],
    personalRows: [
      { amountPaise: 5000, category: 'other', date: new Date(Date.UTC(2027, 0, 20)) },
    ],
    totalPaidPaise: 0,
  });

  assert.equal(insights.previous.hasData, true);
  assert.equal(insights.previous.personalSharePaise, 30000);
  assert.equal(insights.previous.personalExpensesPaise, 5000);
  assert.equal(insights.previous.totalSpendingPaise, 35000);
  assert.equal(insights.current.totalSpendingPaise, 10000);
});

test('weekly buckets cover only weeks that have started', () => {
  const insights = buildMemberInsights({
    now: NOW,
    shareRows: [
      { amountPaise: 1000, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 1)) },
      { amountPaise: 2000, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 8)) },
      { amountPaise: 4000, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 15)) },
    ],
    personalRows: [],
    totalPaidPaise: 0,
  });

  assert.equal(insights.weekly.length, 3);
  assert.equal(insights.weekly[0].amountPaise, 1000);
  assert.equal(insights.weekly[1].amountPaise, 2000);
  assert.equal(insights.weekly[2].amountPaise, 4000);
  assert.equal(insights.weekly[0].start, '2027-02-01T00:00:00.000Z');
  assert.equal(insights.weekly[0].end, '2027-02-07T00:00:00.000Z');
  assert.equal(insights.weekly[2].end, '2027-02-21T00:00:00.000Z');
});

test('ignores rows outside the six month window and negative amounts', () => {
  const insights = buildMemberInsights({
    now: NOW,
    shareRows: [
      { amountPaise: 5000, category: 'FOOD', date: new Date(Date.UTC(2026, 6, 1)) },
      { amountPaise: -500, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 3)) },
      { amountPaise: 2500, category: 'FOOD', date: new Date(Date.UTC(2027, 1, 4)) },
    ],
    personalRows: [],
    totalPaidPaise: 0,
  });

  assert.equal(insights.current.totalSpendingPaise, 2500);
  assert.equal(insights.monthly.every((row) => row.month >= '2026-09'), true);
});

test('empty data gives zero values and no categories', () => {
  const insights = buildMemberInsights({
    now: NOW,
    shareRows: [],
    personalRows: [],
    totalPaidPaise: 0,
  });

  assert.equal(insights.current.totalSpendingPaise, 0);
  assert.equal(insights.current.totalPaidPaise, 0);
  assert.equal(insights.categories.length, 0);
  assert.equal(insights.averageDailyPaise, 0);
  assert.equal(insights.previous.hasData, false);
});
