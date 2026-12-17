import { describe, expect, it } from 'vitest';
import {
  createRememberStorage,
  LAST_EMAIL_KEY,
  REMEMBER_ME_KEY,
} from './rememberStorage';

const createMockWebStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
};

const createThrowingStorage = () => ({
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('QuotaExceededError'); },
  removeItem: () => { throw new Error('SecurityError'); },
});

describe('rememberStorage', () => {
  it('defaults rememberMe to true and persists flag + lastEmail', () => {
    const localMock = createMockWebStorage();
    const sessionMock = createMockWebStorage();
    const mgr = createRememberStorage({
      getLocalStorage: () => localMock,
      getSessionStorage: () => sessionMock,
    });

    expect(mgr.isRemembered()).toBe(true);
    mgr.setRememberMe(true);
    mgr.setLastEmail('  chef@digitize.in  ', true);
    expect(localMock.getItem(REMEMBER_ME_KEY)).toBe('true');
    expect(mgr.getLastEmail()).toBe('chef@digitize.in');

    mgr.setRememberMe(false);
    expect(mgr.isRemembered()).toBe(false);
    expect(localMock.getItem(REMEMBER_ME_KEY)).toBe('false');
    expect(localMock.getItem(LAST_EMAIL_KEY)).toBeNull();
    expect(mgr.getLastEmail()).toBe('');
  });

  it('routes session tokens to localStorage when checked and sessionStorage when unchecked', () => {
    const localMock = createMockWebStorage();
    const sessionMock = createMockWebStorage();
    const { storageAdapter, setRememberMe } = createRememberStorage({
      getLocalStorage: () => localMock,
      getSessionStorage: () => sessionMock,
    });

    const tokenKey = 'sb-proj-auth-token';

    // Checked: save in localStorage, remove from sessionStorage
    sessionMock.setItem(tokenKey, 'stale-session');
    setRememberMe(true);
    storageAdapter.setItem(tokenKey, 'persist-jwt');
    expect(localMock.getItem(tokenKey)).toBe('persist-jwt');
    expect(sessionMock.getItem(tokenKey)).toBeNull();
    expect(storageAdapter.getItem(tokenKey)).toBe('persist-jwt');

    // Simulates tab close & reopen when checked: sessionStorage cleared, localStorage survives
    sessionMock.clear();
    expect(storageAdapter.getItem(tokenKey)).toBe('persist-jwt');

    // Unchecked on next sign-in: save in sessionStorage, remove from localStorage
    setRememberMe(false);
    storageAdapter.setItem(tokenKey, 'temp-jwt');
    expect(sessionMock.getItem(tokenKey)).toBe('temp-jwt');
    expect(localMock.getItem(tokenKey)).toBeNull();
    expect(storageAdapter.getItem(tokenKey)).toBe('temp-jwt');

    // Tab reload while unchecked: same sessionStorage still exists -> still signed in
    expect(storageAdapter.getItem(tokenKey)).toBe('temp-jwt');

    // Tab close while unchecked: sessionStorage wiped -> returns null (logged out)
    sessionMock.clear();
    expect(storageAdapter.getItem(tokenKey)).toBeNull();
  });

  it('clears auth tokens from both storages on removeItem without erasing rememberMe or lastEmail', () => {
    const localMock = createMockWebStorage({
      [REMEMBER_ME_KEY]: 'true',
      [LAST_EMAIL_KEY]: 'owner@digitize.in',
      'sb-proj-auth-token': 'jwt-1',
    });
    const sessionMock = createMockWebStorage({
      'sb-proj-auth-token': 'jwt-2',
    });
    const { storageAdapter, isRemembered, getLastEmail } = createRememberStorage({
      getLocalStorage: () => localMock,
      getSessionStorage: () => sessionMock,
    });

    storageAdapter.removeItem('sb-proj-auth-token');
    expect(localMock.getItem('sb-proj-auth-token')).toBeNull();
    expect(sessionMock.getItem('sb-proj-auth-token')).toBeNull();
    expect(isRemembered()).toBe(true);
    expect(getLastEmail()).toBe('owner@digitize.in');
  });

  it('falls back to in-memory Map without throwing when storage is unavailable or throws', () => {
    const mgr = createRememberStorage({
      getLocalStorage: createThrowingStorage,
      getSessionStorage: () => null,
    });

    expect(mgr.isRemembered()).toBe(true);
    mgr.setRememberMe(true);
    mgr.setLastEmail('private@digitize.in', true);
    expect(mgr.getLastEmail()).toBe('private@digitize.in');

    mgr.storageAdapter.setItem('sb-token', 'mem-persisted');
    expect(mgr.storageAdapter.getItem('sb-token')).toBe('mem-persisted');

    mgr.setRememberMe(false);
    expect(mgr.isRemembered()).toBe(false);
    expect(mgr.getLastEmail()).toBe('');

    mgr.storageAdapter.setItem('sb-token', 'mem-session');
    expect(mgr.storageAdapter.getItem('sb-token')).toBe('mem-session');

    mgr.storageAdapter.removeItem('sb-token');
    expect(mgr.storageAdapter.getItem('sb-token')).toBeNull();
  });
});
