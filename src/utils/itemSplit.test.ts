import { describe, it, expect } from 'vitest';
import { previewItemSplit } from './itemSplit';

describe('previewItemSplit', () => {
  it('reconciles the example bill and allocates charges proportionally', () => {
    const preview = previewItemSplit(
      [
        { id: '1', name: 'Pizza', quantity: '1', unitPrice: '400', assignedMemberIds: ['A', 'B'] },
        { id: '2', name: 'Burger', quantity: '1', unitPrice: '200', assignedMemberIds: ['A'] },
        { id: '3', name: 'Drinks', quantity: '1', unitPrice: '150', assignedMemberIds: ['A', 'B', 'C'] },
        { id: '4', name: 'Fries', quantity: '1', unitPrice: '100', assignedMemberIds: ['C'] },
        { id: '5', name: 'Cake', quantity: '2', unitPrice: '50', assignedMemberIds: ['A', 'B', 'C'] },
      ],
      { tax: '95', discount: '47.50', tip: '20', additionalCharge: '5' },
    );
    expect(preview.errors).toEqual([]);
    expect(preview.subtotalPaise).toBe(95000);
    expect(preview.taxPaise).toBe(9500);
    expect(preview.discountPaise).toBe(4750);
    expect(preview.tipPaise).toBe(2000);
    expect(preview.additionalChargePaise).toBe(500);
    expect(preview.totalPaise).toBe(95000 + 9500 + 2000 + 500 - 4750);
    expect(preview.sharesMatch).toBe(true);
    const totalShares = Object.values(preview.shares).reduce((sum, amount) => sum + amount, 0);
    expect(totalShares).toBe(preview.totalPaise);
  });

  it('supports corrected OCR items and reports validation errors clearly', () => {
    const preview = previewItemSplit(
      [{ id: '1', name: '  Tea  ', quantity: '2', unitPrice: '30.50', assignedMemberIds: ['A'] }],
      { tax: '', discount: '', tip: '', additionalCharge: '' },
    );
    expect(preview.errors).toEqual([]);
    expect(preview.items[0].name).toBe('Tea');
    expect(preview.totalPaise).toBe(6100);
    expect(preview.shares).toEqual({ A: 6100 });

    const invalid = previewItemSplit(
      [{ id: '1', name: '', quantity: '0', unitPrice: 'abc', assignedMemberIds: [] }],
      { tax: '', discount: '100', tip: '', additionalCharge: '' },
    );
    expect(invalid.errors.length).toBeGreaterThan(0);
    expect(invalid.sharesMatch).toBe(false);
  });

  it('handles partial assignments and shows no participants until items are assigned', () => {
    const preview = previewItemSplit(
      [{ id: '1', name: 'Solo', quantity: '1', unitPrice: '99.99', assignedMemberIds: ['B'] }],
      { tax: '1.50', discount: '', tip: '', additionalCharge: '' },
    );
    expect(preview.participants).toEqual(['B']);
    expect(preview.shares.B).toBe(10149);
    expect(preview.sharesMatch).toBe(true);
  });
});
