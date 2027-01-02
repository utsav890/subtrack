import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSpendingAnalytics } from './spendingAnalytics';

// IST offset: Date.getTimezoneOffset() convention (-330 = UTC+5:30).
const IST = -330;

function base(rows: Parameters<typeof buildSpendingAnalytics>[0]['rows'], extra: Record<string, any> = {}) {
  return buildSpendingAnalytics({
    month: '2027-01',
    year: 2027,
    monthNumber: 1,
    timezoneOffsetMinutes: 0,
    rows,
    hasGroups: true,
    hasEarlierHistory: false,
    now: new Date('2027-01-31T12:00:00Z'),
    ...extra,
  });
}

test('zero activity month is reported as missing activity, not fake day values', () => {
  const result = base([]);
  assert.equal(result.hasActivity, false);
  assert.equal(result.hasEarlierHistory, false);
  assert.equal(result.totalPaise, 0);
  assert.equal(result.expenseCount, 0);
  assert.equal(result.categories.length, 0);
  assert.equal(result.days.length, 31);
  assert.equal(result.days.every((day) => day.amountPaise === 0 && day.count === 0), true);
});

test('days with no rows in an active month are real zero days', () => {
  const result = base([
    { id: 'e1', title: 'Coffee', amountPaise: 15000, category: 'FOOD', date: new Date('2027-01-05T10:00:00Z'), groupName: 'Crew' },
    { id: 'e2', title: 'Cab', amountPaise: 5000, category: 'TRANSPORT', date: new Date('2027-01-05T18:00:00Z'), groupName: 'Crew' },
    { id: 'e3', title: 'Snacks', amountPaise: 2500, category: 'FOOD', date: new Date('2027-01-09T09:00:00Z'), groupName: 'Crew' },
    { id: 'e4', title: 'Book', amountPaise: 10000, category: 'SHOPPING', date: new Date('2027-01-20T09:00:00Z'), groupName: 'Crew' },
  ]);
  assert.equal(result.hasActivity, true);
  assert.equal(result.totalPaise, 32500);
  assert.equal(result.expenseCount, 4);
  assert.equal(result.days[4].amountPaise, 20000);
  assert.equal(result.days[4].count, 2);
  assert.equal(result.days[5].amountPaise, 0);
  assert.equal(result.days[5].count, 0);
  assert.equal(result.days[8].amountPaise, 2500);
});

test('categories are ranked by spend with percentages that sum to the total', () => {
  const result = base([
    { id: 'e1', title: 'A', amountPaise: 5000, category: 'FOOD', date: new Date('2027-01-02T10:00:00Z') },
    { id: 'e2', title: 'B', amountPaise: 3000, category: 'FOOD', date: new Date('2027-01-03T10:00:00Z') },
    { id: 'e3', title: 'C', amountPaise: 2000, category: 'SHOPPING', date: new Date('2027-01-04T10:00:00Z') },
  ]);
  assert.equal(result.categories.length, 2);
  assert.equal(result.categories[0].category, 'food');
  assert.equal(result.categories[0].amountPaise, 8000);
  assert.equal(result.categories[0].percentage, 80);
  assert.equal(result.categories[0].count, 2);
  assert.equal(result.categories[1].category, 'shopping');
  assert.equal(result.categories[1].percentage, 20);
  const sum = result.categories.reduce((total, row) => total + row.amountPaise, 0);
  assert.equal(sum, result.totalPaise);
});

test('marks future days in the current month and keeps them out of zero activity', () => {
  const result = buildSpendingAnalytics({
    month: '2027-02',
    year: 2027,
    monthNumber: 2,
    timezoneOffsetMinutes: 0,
    rows: [{ id: 'e1', title: 'Lunch', amountPaise: 7000, category: 'FOOD', date: new Date('2027-02-03T10:00:00Z') }],
    hasGroups: true,
    hasEarlierHistory: true,
    now: new Date('2027-02-10T12:00:00Z'),
  });
  assert.equal(result.days.length, 28);
  assert.equal(result.days[9].isFuture, false);
  assert.equal(result.days[10].isFuture, true);
  assert.equal(result.days[10].amountPaise, 0);
  assert.equal(result.days[28 - 1].isFuture, true);
  assert.equal(result.hasEarlierHistory, true);
});

test('uses the caller timezone for day and month boundaries', () => {
  // 2027-01-01 01:00 IST is 2026-12-31 19:30 UTC. It must land on 1 Jan IST.
  const result = buildSpendingAnalytics({
    month: '2027-01',
    year: 2027,
    monthNumber: 1,
    timezoneOffsetMinutes: IST,
    rows: [
      { id: 'e1', title: 'Late dinner', amountPaise: 4000, category: 'FOOD', date: new Date('2026-12-31T19:30:00Z') },
      { id: 'e2', title: 'Early tea', amountPaise: 1000, category: 'FOOD', date: new Date('2027-01-01T19:00:00Z') },
    ],
    hasGroups: true,
    hasEarlierHistory: false,
    now: new Date('2027-01-31T12:00:00Z'),
  });
  assert.equal(result.days[0].amountPaise, 4000);
  assert.equal(result.days[1].amountPaise, 1000);
});

test('ignores invalid, negative and zero amounts and lists expenses newest first', () => {
  const result = base([
    { id: 'old', title: 'Old', amountPaise: 1000, category: 'FOOD', date: new Date('2027-01-02T10:00:00Z'), groupName: 'Crew' },
    { id: 'new', title: 'New', amountPaise: 2000, category: 'FOOD', date: new Date('2027-01-15T10:00:00Z'), groupName: 'Crew' },
    { id: 'bad', title: 'Bad date', amountPaise: 1000, category: 'FOOD', date: new Date('not-a-date') },
    { id: 'neg', title: 'Negative', amountPaise: -500, category: 'FOOD', date: new Date('2027-01-05T10:00:00Z') },
    { id: 'zero', title: 'Zero', amountPaise: 0, category: 'FOOD', date: new Date('2027-01-05T10:00:00Z') },
  ]);
  assert.equal(result.expenseCount, 2);
  assert.equal(result.totalPaise, 3000);
  assert.equal(result.expenses[0].id, 'new');
  assert.equal(result.expenses[1].id, 'old');
  assert.equal(result.expenses[0].groupName, 'Crew');
});

test('no groups returns an empty month with hasGroups false', () => {
  const result = base([], { hasGroups: false });
  assert.equal(result.hasGroups, false);
  assert.equal(result.hasActivity, false);
  assert.equal(result.totalPaise, 0);
});
