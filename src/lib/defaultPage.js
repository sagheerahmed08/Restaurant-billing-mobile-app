export const DEFAULT_PAGE_STORAGE_KEY = 'digibill.defaultPage';

export const DEFAULT_OPENING_PAGES = [
  {
    value: 'dashboard',
    path: '/',
    label: 'Dashboard',
    description: 'Today’s revenue, charts & recent orders',
  },
  {
    value: 'dine_in',
    path: '/dine-in',
    label: 'Dine In',
    description: 'Floor queue & dine-in ordering screen',
  },
  {
    value: 'takeaway',
    path: '/takeaway',
    label: 'Take Away',
    description: 'Counter queue & takeaway ordering screen',
  },
];

const VALID_VALUES = new Set(DEFAULT_OPENING_PAGES.map((p) => p.value));

const scopedKey = (userId) => (userId ? `${DEFAULT_PAGE_STORAGE_KEY}.${userId}` : DEFAULT_PAGE_STORAGE_KEY);

export const normalizeDefaultPage = (value) => (VALID_VALUES.has(value) ? value : 'dashboard');

export const getDefaultPagePath = (value) => {
  const normalized = normalizeDefaultPage(value);
  return DEFAULT_OPENING_PAGES.find((p) => p.value === normalized)?.path || '/';
};

export const getDefaultPageOption = (value) => {
  const normalized = normalizeDefaultPage(value);
  return DEFAULT_OPENING_PAGES.find((p) => p.value === normalized) || DEFAULT_OPENING_PAGES[0];
};

export const readLocalDefaultPage = (userId = null) => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'dashboard';
    if (userId) {
      return normalizeDefaultPage(window.localStorage.getItem(scopedKey(userId)));
    }
    return normalizeDefaultPage(window.localStorage.getItem(DEFAULT_PAGE_STORAGE_KEY));
  } catch {
    return 'dashboard';
  }
};

export const writeLocalDefaultPage = (value, userId = null) => {
  const normalized = normalizeDefaultPage(value);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return normalized;
    window.localStorage.setItem(scopedKey(userId), normalized);
  } catch {
    // Ignore blocked storage errors.
  }
  return normalized;
};
