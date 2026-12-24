import { describe, it, expect } from 'vitest';
import { sortMenuCategories, compareCategoryNames } from './menuCategories';

describe('menuCategories', () => {
  it('sorts categories A-Z case-insensitively and puts Other at the end', () => {
    const input = [
      { name: 'briyani' },
      { name: 'Noodles' },
      { name: 'other' },
      { name: 'Pizza' },
      { name: 'bbq' },
      { name: 'water' },
    ];
    expect(sortMenuCategories(input).map((c) => c.name)).toEqual([
      'bbq',
      'briyani',
      'Noodles',
      'Pizza',
      'water',
      'other',
    ]);
  });

  it('always places any casing of Other after Z', () => {
    expect(compareCategoryNames('Other', 'Zebra')).toBeGreaterThan(0);
    expect(compareCategoryNames('other', 'apple')).toBeGreaterThan(0);
    expect(compareCategoryNames('apple', 'Other')).toBeLessThan(0);
  });
});
