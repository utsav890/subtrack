import { describe, expect, it } from 'vitest';
import { computeCropRect, validateImageFile } from './avatarCrop';

describe('avatarCrop helpers', () => {
  it('validates image type and the 5 MB limit', () => {
    expect(validateImageFile({ type: 'image/png', size: 1024 })).toBeNull();
    expect(validateImageFile({ type: 'image/webp', size: 5 * 1024 * 1024 })).toBeNull();
    expect(validateImageFile({ type: 'image/gif', size: 1024 })).toMatch(/PNG, JPG or WebP/);
    expect(validateImageFile({ type: 'image/jpeg', size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/);
  });

  it('computes a square crop inside the image for a landscape photo', () => {
    const base = computeCropRect(1000, 500, {
      viewport: 256,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
      outputSize: 512,
    });
    expect(base.sw).toBe(500);
    expect(base.sh).toBe(500);
    expect(base.sy).toBe(0);
    expect(base.sx).toBe(250);

    const zoomed = computeCropRect(1000, 500, {
      viewport: 256,
      zoom: 2,
      offsetX: 0,
      offsetY: 0,
      outputSize: 512,
    });
    expect(zoomed.sw).toBe(250);
    expect(zoomed.sx).toBe(375);
  });

  it('clamps the crop when panned past the edge', () => {
    const rect = computeCropRect(1000, 500, {
      viewport: 256,
      zoom: 1,
      offsetX: 100000,
      offsetY: 0,
      outputSize: 512,
    });
    expect(rect.sx).toBeGreaterThanOrEqual(0);
    expect(rect.sx + rect.sw).toBeLessThanOrEqual(1000);
    expect(rect.sy).toBe(0);
  });
});
