import { describe, expect, it } from 'vitest';
import { formatDisplayText } from './format';

describe('formatDisplayText', () => {
  it('normalizes lowercase names and titles without changing internal capitalization', () => {
    expect(formatDisplayText('Utsav sachan')).toBe('Utsav Sachan');
    expect(formatDisplayText('31 night')).toBe('31 Night');
    expect(formatDisplayText('Kaju katli')).toBe('Kaju Katli');
    expect(formatDisplayText('iPhone')).toBe('iPhone');
  });
});
