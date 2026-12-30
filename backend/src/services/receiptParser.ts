export interface ParsedReceiptItem {
  name: string;
  quantity: number | null;
  unitPrice: number | null;
  price: number | null;
}

export interface ParsedReceipt {
  merchant: string | null;
  date: string | null;
  currency: string;
  total: number | null;
  tax: number | null;
  subtotal: number | null;
  items: ParsedReceiptItem[];
  amountReconciles: boolean | null;
  confidence: number;
  lowConfidence: boolean;
  warnings: string[];
}

const ITEM_EXCLUDE = /\b(total|subtotal|sub-total|tax|gst|vat|cgst|sgst|discount|tip|change|cash|card|upi|paid|balance|amount due|invoice|receipt|bill no|phone|tel|thank|coupon|rounding|round off|service charge|delivery)\b/i;
const ADDRESS_HINT = /\b(road|street|st\.|nagar|colony|sector|pin|pincode|phone|tel|mobile|www\.|http|@|gstin|invoice|receipt|tax invoice)\b/i;
const CURRENCY_RE = /(?:₹|rs\.?|inr|\$|€|£)\s*/i;
const AMOUNT_RE = /(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/;

function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[₹$€£]/g, '').replace(/\b(?:rs\.?|inr)\b/gi, '').trim();
  const match = cleaned.match(AMOUNT_RE);
  if (!match) return null;
  const value = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

function lastAmountOnLine(line: string): number | null {
  const matches = line.match(new RegExp(AMOUNT_RE.source, 'g'));
  if (!matches || matches.length === 0) return null;
  return parseAmount(matches[matches.length - 1]);
}

function formatDate(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateFromText(text: string): string | null {
  const iso = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (iso) return formatDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const named = text.match(/\b(\d{1,2})\s*[- ]?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*[- ,/]*\s*(20\d{2})\b/i);
  if (named) {
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const month = months.indexOf(named[2].toLowerCase().slice(0, 3)) + 1;
    return formatDate(Number(named[3]), month, Number(named[1]));
  }

  const dayFirst = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/);
  if (dayFirst) {
    const a = Number(dayFirst[1]);
    const b = Number(dayFirst[2]);
    // Prefer day/month; switch to month/day only when the first number cannot be a day.
    if (a > 12 && b <= 12) return formatDate(Number(dayFirst[3]), b, a);
    if (b > 12 && a <= 12) return formatDate(Number(dayFirst[3]), a, b);
    return formatDate(Number(dayFirst[3]), b, a);
  }
  return null;
}

function detectCurrency(text: string): string {
  if (/₹|\binr\b|\brs\.?\b/i.test(text)) return 'INR';
  if (/€|\beur\b/i.test(text)) return 'EUR';
  if (/£|\bgbp\b/i.test(text)) return 'GBP';
  if (/\$|\busd\b/i.test(text)) return 'USD';
  return 'INR';
}

function parseItemLine(line: string): ParsedReceiptItem | null {
  if (!/[a-z]/i.test(line)) return null;
  if (ITEM_EXCLUDE.test(line)) return null;
  if (parseDateFromText(line)) return null;
  const priceMatch = line.match(new RegExp(`${AMOUNT_RE.source}\\s*$`));
  if (!priceMatch) return null;
  const price = parseAmount(priceMatch[1]);
  if (price === null || price <= 0) return null;

  let namePart = line.slice(0, priceMatch.index).trim();
  namePart = namePart.replace(/(?:₹|\$|€|£|\b(?:rs\.?|inr|usd|eur|gbp)\b)\s*$/i, '').trim();
  let quantity: number | null = null;
  const leadingQty = namePart.match(/^(\d{1,3})\s*[xX×*]\s*/);
  const trailingQty = namePart.match(/\s*[xX×*]\s*(\d{1,3})\s*$/);
  if (leadingQty) {
    quantity = Number(leadingQty[1]);
    namePart = namePart.slice(leadingQty[0].length).trim();
  } else if (trailingQty) {
    quantity = Number(trailingQty[1]);
    namePart = namePart.slice(0, namePart.length - trailingQty[0].length).trim();
  }
  namePart = namePart.replace(/[.\-_*:]+$/g, '').trim();
  if (namePart.length < 2 || namePart.length > 120) return null;
  if (!/[a-z]{2}/i.test(namePart)) return null;
  if (ADDRESS_HINT.test(namePart)) return null;

  const finalQuantity = quantity && quantity > 0 && quantity <= 999 ? quantity : null;
  const unitPrice = finalQuantity && finalQuantity > 1
    ? Math.round((price / finalQuantity) * 100) / 100
    : price;

  return {
    name: namePart,
    quantity: finalQuantity,
    unitPrice,
    price,
  };
}

/**
 * Parse raw OCR text into receipt fields without inventing missing values.
 * Missing fields remain null and produce a warning for the review screen.
 */
export function parseReceiptText(rawText: string, ocrConfidence = 0): ParsedReceipt {
  const text = String(rawText ?? '').replace(/\r/g, '\n').replace(/[ \t]+/g, ' ');
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const warnings: string[] = [];
  const currency = detectCurrency(text);

  if (lines.length === 0) {
    return {
      merchant: null,
      date: null,
      currency,
      total: null,
      tax: null,
      subtotal: null,
      items: [],
      amountReconciles: null,
      confidence: 0,
      lowConfidence: true,
      warnings: ['No readable text was found on this receipt.'],
    };
  }

  let merchant: string | null = null;
  for (const line of lines.slice(0, 8)) {
    if (/\d{4,}/.test(line)) continue;
    if (ITEM_EXCLUDE.test(line) || ADDRESS_HINT.test(line)) continue;
    if (/^[a-z\s&'.-]{2,80}$/i.test(line)) {
      merchant = line.replace(/[._-]+$/g, '').trim();
      break;
    }
  }
  if (!merchant) warnings.push('Merchant name was not detected. Enter it manually.');

  let date: string | null = null;
  for (const line of lines) {
    const parsed = parseDateFromText(line);
    if (parsed) {
      date = parsed;
      break;
    }
  }
  if (!date) warnings.push('Transaction date was not detected. Enter it manually.');

  let total: number | null = null;
  for (const line of lines) {
    if (/\b(sub\s*total|sub-total|taxable)\b/i.test(line)) continue;
    if (/\b(grand\s*total|total\s*amount|net\s*amount|amount\s*due|balance\s*due|total)\b/i.test(line)) {
      const amount = lastAmountOnLine(line);
      if (amount !== null && amount > 0) total = amount;
    }
  }
  if (total === null) warnings.push('Total amount was not detected. Enter it manually.');

  let tax: number | null = null;
  for (const line of lines) {
    if (!/\b(gst|tax|vat|cgst|sgst)\b/i.test(line)) continue;
    if (/\b(total|subtotal|taxable|tax invoice)\b/i.test(line) && !/\b(cgst|sgst|gst|vat)\b/i.test(line)) continue;
    const amount = lastAmountOnLine(line);
    if (amount !== null && amount > 0) {
      tax = Math.round(((tax ?? 0) + amount) * 100) / 100;
    }
  }

  let subtotal: number | null = null;
  for (const line of lines) {
    if (/\b(sub\s*total|sub-total)\b/i.test(line)) {
      const amount = lastAmountOnLine(line);
      if (amount !== null && amount > 0) subtotal = amount;
    }
  }

  const items: ParsedReceiptItem[] = [];
  for (const line of lines) {
    const item = parseItemLine(line);
    if (!item) continue;
    if (date && line.includes(date)) continue;
    // Avoid duplicating the merchant line as an item.
    const duplicate = items.some(
      (existing) => existing.name.toLowerCase() === item.name.toLowerCase() && existing.price === item.price,
    );
    if (!duplicate) items.push(item);
  }
  if (items.length === 0) warnings.push('No individual items were detected. Add items manually.');

  let amountReconciles: boolean | null = null;
  if (total !== null && items.length > 0) {
    const itemsTotal = Math.round(items.reduce((sum, item) => sum + (item.price ?? 0), 0) * 100) / 100;
    const expectedItemsTotal = subtotal ?? Math.round((total - (tax ?? 0)) * 100) / 100;
    amountReconciles = Math.abs(itemsTotal - expectedItemsTotal) <= 0.02;
    if (!amountReconciles) {
      warnings.push(`Item prices add up to ${itemsTotal.toFixed(2)}, which does not match the receipt total. Check the items.`);
    }
  }

  const normalizedOcrConfidence = Math.max(0, Math.min(1, ocrConfidence > 1 ? ocrConfidence / 100 : ocrConfidence));
  const fieldScore = [total !== null, date !== null, items.length > 0, merchant !== null]
    .filter(Boolean).length / 4;
  const confidence = Math.round((normalizedOcrConfidence * 0.6 + fieldScore * 0.4) * 100) / 100;
  const lowConfidence = confidence < 0.6 || total === null || items.length === 0;

  if (lowConfidence) warnings.push('OCR confidence is low. Review every field before you save the expense.');

  return {
    merchant,
    date,
    currency,
    total,
    tax,
    subtotal,
    items,
    amountReconciles,
    confidence,
    lowConfidence,
    warnings,
  };
}

export function hasUsableReceiptData(receipt: ParsedReceipt): boolean {
  return receipt.total !== null || receipt.items.length > 0 || receipt.merchant !== null || receipt.date !== null;
}
