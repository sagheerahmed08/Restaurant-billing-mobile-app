import { describe, it, expect } from 'vitest';
import { getStartAndEndDatesForFilter } from './dateUtils';

describe('getStartAndEndDatesForFilter', () => {
  it('parses YYYY-MM-DD customDate in local calendar boundaries without throwing', () => {
    const { startDate, endDate } = getStartAndEndDatesForFilter('customDate', { customDate: '2026-12-19' });
    expect(startDate.getFullYear()).toBe(2026);
    expect(startDate.getMonth()).toBe(11);
    expect(startDate.getDate()).toBe(19);
    expect(startDate.getHours()).toBe(0);
    expect(endDate.getFullYear()).toBe(2026);
    expect(endDate.getMonth()).toBe(11);
    expect(endDate.getDate()).toBe(19);
    expect(endDate.getHours()).toBe(23);
  });

  it('returns null bounds when customDate is cleared or invalid', () => {
    expect(getStartAndEndDatesForFilter('customDate', { customDate: '' })).toEqual({ startDate: null, endDate: null });
    expect(getStartAndEndDatesForFilter('customDate', { customDate: '2026-02-31' })).toEqual({ startDate: null, endDate: null });
  });

  it('guards empty or malformed customMonth and customYear values', () => {
    expect(getStartAndEndDatesForFilter('customMonth', {})).toEqual({ startDate: null, endDate: null });
    expect(getStartAndEndDatesForFilter('customYear', { customYear: 'abc' })).toEqual({ startDate: null, endDate: null });
  });
});
