import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseReceiptText } from './receiptParser';

const SAMPLE_RECEIPT = `The Black Pearl
12 MG Road, Bengaluru
GSTIN 29ABCDE1234F1Z5
Date: 25/12/2026
1 x Pizza          400.00
2 x Burger         200.00
Drinks             150.00
Fries              100.00
Subtotal           850.00
CGST                42.50
SGST                42.50
Grand Total        935.00`;

describe('receipt parser', () => {
  it('extracts merchant, date, items, tax, total and reconciles', () => {
    const parsed = parseReceiptText(SAMPLE_RECEIPT, 88);
    assert.equal(parsed.merchant, 'The Black Pearl');
    assert.equal(parsed.date, '2026-12-25');
    assert.equal(parsed.currency, 'INR');
    assert.equal(parsed.total, 935);
    assert.equal(parsed.tax, 85);
    assert.equal(parsed.subtotal, 850);
    assert.equal(parsed.items.length, 4);
    const burger = parsed.items.find((item) => item.name.toLowerCase().includes('burger'))!;
    assert.equal(burger.quantity, 2);
    assert.equal(burger.price, 200);
    assert.equal(burger.unitPrice, 100);
    assert.equal(parsed.amountReconciles, true);
    assert.equal(parsed.lowConfidence, false);
  });

  it('does not invent missing amounts or dates and warns clearly', () => {
    const parsed = parseReceiptText('Corner Cafe\nThank you for visiting', 40);
    assert.equal(parsed.merchant, 'Corner Cafe');
    assert.equal(parsed.total, null);
    assert.equal(parsed.date, null);
    assert.equal(parsed.items.length, 0);
    assert.equal(parsed.lowConfidence, true);
    assert.ok(parsed.warnings.some((warning) => /Total amount was not detected/.test(warning)));
    assert.ok(parsed.warnings.some((warning) => /Transaction date was not detected/.test(warning)));
  });

  it('reports an empty or unreadable receipt without usable data', () => {
    const parsed = parseReceiptText('   \n  ', 0);
    assert.equal(parsed.total, null);
    assert.equal(parsed.items.length, 0);
    assert.equal(parsed.lowConfidence, true);
    assert.ok(parsed.warnings.some((warning) => /No readable text/.test(warning)));
  });

  it('warns when items do not reconcile with the receipt total', () => {
    const parsed = parseReceiptText(`Cafe
1 x Tea 50.00
1 x Cake 80.00
Total 200.00`, 90);
    assert.equal(parsed.total, 200);
    assert.equal(parsed.amountReconciles, false);
    assert.ok(parsed.warnings.some((warning) => /does not match the receipt total/.test(warning)));
  });

  it('detects other date formats and currencies', () => {
    const parsed = parseReceiptText(`Coffee House
2026-11-03
Latte $4.50
Total $4.50`, 95);
    assert.equal(parsed.date, '2026-11-03');
    assert.equal(parsed.currency, 'USD');
    assert.equal(parsed.total, 4.5);
    assert.equal(parsed.items[0].name, 'Latte');
  });
});
