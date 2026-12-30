import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { calculateItemSplit } from './itemSplit';

function sumShares(result: ReturnType<typeof calculateItemSplit>) {
  return result.shares.reduce((sum, share) => sum + share.amountPaise, 0);
}

describe('item-level split engine', () => {
  it('splits the example restaurant bill by assigned items', () => {
    const result = calculateItemSplit({
      items: [
        { name: 'Pizza', quantity: 1, unitPricePaise: 40000, assignments: [{ memberId: 'A' }, { memberId: 'B' }] },
        { name: 'Burger', quantity: 1, unitPricePaise: 20000, assignments: [{ memberId: 'A' }] },
        { name: 'Drinks', quantity: 1, unitPricePaise: 15000, assignments: [{ memberId: 'A' }, { memberId: 'B' }, { memberId: 'C' }] },
        { name: 'Fries', quantity: 1, unitPricePaise: 10000, assignments: [{ memberId: 'C' }] },
      ],
    });
    assert.equal(result.subtotalPaise, 85000);
    assert.equal(result.totalPaise, 85000);
    assert.deepEqual(
      Object.fromEntries(result.shares.map((share) => [share.memberId, share.amountPaise])),
      { A: 45000, B: 25000, C: 15000 },
    );
    assert.equal(sumShares(result), 85000);
  });

  it('allocates tax, tip, discount and extra charges proportionally with exact reconciliation', () => {
    const items = [
      { name: 'Meal', quantity: 1, unitPricePaise: 60000, assignments: [{ memberId: 'A' }, { memberId: 'B' }] },
      { name: 'Dessert', quantity: 1, unitPricePaise: 30000, assignments: [{ memberId: 'B' }, { memberId: 'C' }] },
    ];
    const result = calculateItemSplit({
      items,
      charges: { taxPaise: 9000, tipPaise: 5000, discountPaise: 4000, additionalChargePaise: 1500 },
      validMemberIds: ['A', 'B', 'C'],
    });
    assert.equal(result.subtotalPaise, 90000);
    assert.equal(result.taxPaise, 9000);
    assert.equal(result.tipPaise, 5000);
    assert.equal(result.discountPaise, 4000);
    assert.equal(result.additionalChargePaise, 1500);
    assert.equal(result.totalPaise, 90000 + 9000 + 5000 + 1500 - 4000);
    assert.equal(sumShares(result), result.totalPaise);
    assert.deepEqual(result.shares.map((share) => share.memberId), ['A', 'B', 'C']);
    // A only had 30000 base of 90000, so gets one third of each proportional charge.
    const shareA = result.shares.find((share) => share.memberId === 'A')!;
    assert.equal(shareA.amountPaise, 30000 + 3000 + 1667 + 500 - 1333);
  });

  it('supports percentage charges', () => {
    const result = calculateItemSplit({
      items: [
        { name: 'Item', quantity: 2, unitPricePaise: 5000, assignments: [{ memberId: 'A' }, { memberId: 'B' }] },
      ],
      charges: { taxPercent: '18', tipPercent: '10', discountPercent: '5' },
    });
    assert.equal(result.subtotalPaise, 10000);
    assert.equal(result.taxPaise, 1800);
    assert.equal(result.tipPaise, 1000);
    assert.equal(result.discountPaise, 500);
    assert.equal(result.totalPaise, 10000 + 1800 + 1000 - 500);
    assert.equal(sumShares(result), result.totalPaise);
  });

  it('distributes rounding remainders deterministically in paise', () => {
    const items = [
      { name: 'Shared', quantity: 1, unitPricePaise: 100, assignments: [{ memberId: 'A' }, { memberId: 'B' }, { memberId: 'C' }] },
    ];
    const charges = { taxPaise: 1, discountPaise: 1 };
    const first = calculateItemSplit({ items, charges });
    const second = calculateItemSplit({ items, charges });
    assert.deepEqual(first, second);
    assert.equal(first.totalPaise, 100);
    assert.equal(sumShares(first), 100);
    assert.deepEqual(
      Object.fromEntries(first.shares.map((share) => [share.memberId, share.amountPaise])),
      { A: 34, B: 33, C: 33 },
    );
  });

  it('handles partial assignments and only charges assigned members', () => {
    const result = calculateItemSplit({
      items: [
        { name: 'Solo', quantity: 1, unitPricePaise: 20000, assignments: [{ memberId: 'A' }] },
        { name: 'Shared', quantity: 1, unitPricePaise: 10000, assignments: [{ memberId: 'B' }, { memberId: 'C' }] },
      ],
      charges: { taxPaise: 3000 },
    });
    assert.deepEqual(result.participants, ['A', 'B', 'C']);
    assert.equal(sumShares(result), 33000);
    const shareA = result.shares.find((share) => share.memberId === 'A')!;
    const shareB = result.shares.find((share) => share.memberId === 'B')!;
    assert.equal(shareA.amountPaise, 20000 + 2000);
    assert.equal(shareB.amountPaise, 5000 + 500);
  });

  it('supports explicit per-item member share overrides that sum to the item total', () => {
    const result = calculateItemSplit({
      items: [
        {
          name: 'Pizza',
          quantity: 1,
          unitPricePaise: 30000,
          assignments: [{ memberId: 'A', sharePaise: 10000 }, { memberId: 'B', sharePaise: 20000 }],
        },
      ],
    });
    assert.deepEqual(
      Object.fromEntries(result.shares.map((share) => [share.memberId, share.amountPaise])),
      { A: 10000, B: 20000 },
    );
  });

  it('rejects invalid group members, bad shares, and invalid charges', () => {
    assert.throws(() => calculateItemSplit({
      items: [{ name: 'Pizza', quantity: 1, unitPricePaise: 10000, assignments: [{ memberId: 'outsider' }] }],
      validMemberIds: ['A', 'B'],
    }), /Invalid group member/);

    assert.throws(() => calculateItemSplit({
      items: [{
        name: 'Pizza',
        quantity: 1,
        unitPricePaise: 10000,
        assignments: [{ memberId: 'A', sharePaise: 5000 }, { memberId: 'B', sharePaise: 4000 }],
      }],
    }), /must add up to the item total/);

    assert.throws(() => calculateItemSplit({
      items: [{ name: 'Pizza', quantity: 1, unitPricePaise: 10000, assignments: [{ memberId: 'A' }] }],
      charges: { discountPaise: 15000 },
    }), /Discount cannot exceed/);

    assert.throws(() => calculateItemSplit({
      items: [{ name: 'Pizza', quantity: 0, unitPricePaise: 10000, assignments: [{ memberId: 'A' }] }],
    }), /quantity must be a positive whole number/);

    assert.throws(() => calculateItemSplit({
      items: [{ name: 'Pizza', quantity: 1, unitPricePaise: 10000, assignments: [{ memberId: 'A' }] }],
      charges: { taxPercent: 'abc' },
    }), /Tax percentage/);

    assert.throws(() => calculateItemSplit({
      items: [{ name: 'Pizza', quantity: 1, unitPricePaise: 10000, assignments: [{ memberId: 'A' }] }],
      charges: { taxPaise: -100 },
    }), /non-negative/);
  });
});
