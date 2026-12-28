import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateEqualShares,
  distributePaise,
  formatPaise,
  fromPaise,
  splitPaiseByPercentages,
  splitPaiseByWeights,
  toPaise,
  validateCustomShares,
  validatePaiseShares,
} from './currency';

describe('currency and split calculations in integer paise', () => {
  it('converts rupee inputs to integer paise without floating point loss', () => {
    assert.equal(toPaise('19.99'), 1999);
    assert.equal(toPaise(0.1), 10);
    assert.equal(toPaise('0.29'), 29);
    assert.equal(toPaise('1000000.00'), 100000000);
    assert.equal(formatPaise(1999), '₹19.99');
    assert.equal(formatPaise(-4900), '-₹49.00');
    assert.equal(fromPaise(1999).toFixed(2), '19.99');
  });

  it('rejects more than two decimal places and negative malformed values', () => {
    assert.throws(() => toPaise('10.005'));
    assert.throws(() => toPaise('abc'));
    assert.throws(() => distributePaise(100, [0, 0]));
  });

  it('splits ₹300 equally among three members with exact paise sum', () => {
    const shares = calculateEqualShares('300', 3).map((value) => toPaise(value));
    assert.deepEqual(shares, [10000, 10000, 10000]);
    assert.equal(shares.reduce((sum, value) => sum + value, 0), 30000);
  });

  it('handles equal split rounding for ₹100 among three members', () => {
    const shares = calculateEqualShares('100', 3).map((value) => toPaise(value));
    assert.deepEqual(shares, [3334, 3333, 3333]);
    assert.equal(shares.reduce((sum, value) => sum + value, 0), 10000);
  });

  it('handles unequal percentage split and distributes rounding remainder', () => {
    const shares = splitPaiseByPercentages(10000, [
      { key: 'a', percentage: '33.33' },
      { key: 'b', percentage: '33.33' },
      { key: 'c', percentage: '33.34' },
    ]);
    assert.equal(shares.a + shares.b + shares.c, 10000);
    assert.deepEqual(shares, { a: 3333, b: 3333, c: 3334 });
    assert.throws(() => splitPaiseByPercentages(10000, [
      { key: 'a', percentage: 50 },
      { key: 'b', percentage: 49.99 },
    ]));
  });

  it('supports unequal share weights', () => {
    const shares = splitPaiseByWeights(40000, [
      { key: 'a', weight: 2 },
      { key: 'b', weight: 1 },
      { key: 'c', weight: 1 },
    ]);
    assert.deepEqual(shares, { a: 20000, b: 10000, c: 10000 });
  });

  it('validates exact custom shares against the total in paise', () => {
    assert.equal(validateCustomShares({ a: '10.50', b: '20.50' }, '31.00').valid, true);
    assert.equal(validateCustomShares({ a: '10.50', b: '20.49' }, '31.00').valid, false);
    assert.equal(validatePaiseShares({ a: 1050, b: 2050 }, 3100).valid, true);
    assert.equal(validatePaiseShares({ a: 1050, b: 2049 }, 3100).diffPaise, -1);
  });
});
