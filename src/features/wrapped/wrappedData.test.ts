import { describe, expect, it } from 'vitest';
import {
  normalizeWrappedCategoryPercentages,
  type WrappedCategorySlice,
} from './wrappedData';
import { buildWrappedDonutSegments } from './WrappedPrimitives';

const slice = (category: string, amount: number): WrappedCategorySlice => ({
  category,
  label: category,
  amount,
  percentage: 0,
  color: '#000000',
});

describe('Wrapped category percentages and donut arcs', () => {
  it.each([
    { amounts: [0, 100], percentages: [0, 100] },
    { amounts: [15, 85], percentages: [15, 85] },
    { amounts: [50, 50], percentages: [50, 50] },
    { amounts: [85, 15], percentages: [85, 15] },
    { amounts: [100], percentages: [100] },
  ])('normalizes $amounts to $percentages', ({ amounts, percentages }) => {
    const normalized = normalizeWrappedCategoryPercentages(
      amounts.map((amount, index) => slice(`category-${index}`, amount)),
    );

    expect(normalized.map((item) => item.percentage)).toEqual(percentages);
    expect(normalized.reduce((sum, item) => sum + item.percentage, 0)).toBe(100);
  });

  it('keeps zero-value and single-category datasets meaningful', () => {
    expect(normalizeWrappedCategoryPercentages([slice('zero', 0)])[0].percentage).toBe(0);
    expect(
      normalizeWrappedCategoryPercentages([slice('only-category', 240)])[0].percentage,
    ).toBe(100);
  });

  it('draws an 85/15 donut with proportional arcs and only segment gaps', () => {
    const segments = buildWrappedDonutSegments([
      slice('largest', 85),
      slice('smallest', 15),
    ]);
    const circumference = 2 * Math.PI * 64;
    const availableLength = circumference - 2 * segments.length;

    expect(segments.map((segment) => segment.percentage)).toEqual([85, 15]);
    expect(segments[0].dashLength / segments[1].dashLength).toBeCloseTo(85 / 15);
    expect(segments.reduce((sum, segment) => sum + segment.dashLength, 0) + 4)
      .toBeCloseTo(circumference);
    expect(segments[1].offset).toBeCloseTo(-(segments[0].dashLength + 2));
    expect(availableLength).toBeGreaterThan(0);
  });

  it('does not draw a solid segment for a zero-total dataset', () => {
    const segments = buildWrappedDonutSegments([slice('empty', 0)]);

    expect(segments[0].dashLength).toBe(0);
    expect(segments[0].percentage).toBe(0);
  });
});
