import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  DEFAULT_OPENING_PAGES,
  getDefaultPagePath,
  normalizeDefaultPage,
  readLocalDefaultPage,
  writeLocalDefaultPage,
} from './defaultPage';

const createMemoryStorage = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
};

describe('defaultPage helper', () => {
  beforeEach(() => {
    globalThis.window = { localStorage: createMemoryStorage() };
  });

  afterEach(() => {
    delete globalThis.window;
  });

  it('exposes Dashboard, Dine In, and Take Away routes and falls back to dashboard cleanly', () => {
    expect(DEFAULT_OPENING_PAGES.map((p) => p.value)).toEqual(['dashboard', 'dine_in', 'takeaway']);
    expect(getDefaultPagePath('dashboard')).toBe('/');
    expect(getDefaultPagePath('dine_in')).toBe('/dine-in');
    expect(getDefaultPagePath('takeaway')).toBe('/takeaway');
    expect(getDefaultPagePath('unknown')).toBe('/');
    expect(normalizeDefaultPage('invalid')).toBe('dashboard');
  });

  it('stores default opening page per user account on the device without cross-user leakage', () => {
    expect(readLocalDefaultPage('staff-1')).toBe('dashboard');

    writeLocalDefaultPage('takeaway', 'staff-1');
    expect(readLocalDefaultPage('staff-1')).toBe('takeaway');
    expect(readLocalDefaultPage('staff-2')).toBe('dashboard');

    writeLocalDefaultPage('dine_in', 'staff-2');
    expect(readLocalDefaultPage('staff-1')).toBe('takeaway');
    expect(readLocalDefaultPage('staff-2')).toBe('dine_in');
  });
});
