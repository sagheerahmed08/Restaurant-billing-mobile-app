export const REMEMBER_ME_KEY = 'digibill.rememberMe';
export const LAST_EMAIL_KEY = 'digibill.lastEmail';

/**
 * Wraps localStorage / sessionStorage access with an automatic in-memory Map
 * fallback when storage is unavailable or throws (e.g. private browsing / tests).
 */
export const createSafeStorage = (getTarget) => {
  const memory = new Map();

  const readTarget = () => {
    try {
      const target = typeof getTarget === 'function' ? getTarget() : getTarget;
      if (!target) return null;
      return target;
    } catch {
      return null;
    }
  };

  return {
    getItem(key) {
      const target = readTarget();
      if (target) {
        try {
          const val = target.getItem(key);
          if (val !== null) return val;
        } catch {
          // Fall through to in-memory Map
        }
      }
      return memory.has(key) ? memory.get(key) : null;
    },
    setItem(key, value) {
      const target = readTarget();
      if (target) {
        try {
          target.setItem(key, value);
          memory.delete(key);
          return;
        } catch {
          // Fall through to in-memory Map
        }
      }
      memory.set(key, String(value));
    },
    removeItem(key) {
      const target = readTarget();
      if (target) {
        try {
          target.removeItem(key);
        } catch {
          // Ignore storage removal errors
        }
      }
      memory.delete(key);
    },
    clearMemory() {
      memory.clear();
    },
  };
};

export const createRememberStorage = ({
  getLocalStorage = () => (typeof window !== 'undefined' ? window.localStorage : null),
  getSessionStorage = () => (typeof window !== 'undefined' ? window.sessionStorage : null),
} = {}) => {
  const local = createSafeStorage(getLocalStorage);
  const session = createSafeStorage(getSessionStorage);

  const isRemembered = () => local.getItem(REMEMBER_ME_KEY) !== 'false';

  const setRememberMe = (remember) => {
    local.setItem(REMEMBER_ME_KEY, remember ? 'true' : 'false');
    if (!remember) {
      local.removeItem(LAST_EMAIL_KEY);
    }
  };

  const getLastEmail = () => {
    if (!isRemembered()) return '';
    return local.getItem(LAST_EMAIL_KEY) || '';
  };

  const setLastEmail = (email, remember = isRemembered()) => {
    const trimmed = String(email || '').trim();
    if (remember && trimmed) {
      local.setItem(LAST_EMAIL_KEY, trimmed);
    } else if (!remember) {
      local.removeItem(LAST_EMAIL_KEY);
    }
  };

  const storageAdapter = {
    getItem(key) {
      const fromLocal = local.getItem(key);
      if (fromLocal !== null) return fromLocal;
      return session.getItem(key);
    },
    setItem(key, value) {
      const remember = isRemembered();
      if (remember) {
        local.setItem(key, value);
        session.removeItem(key);
      } else {
        session.setItem(key, value);
        local.removeItem(key);
      }
    },
    removeItem(key) {
      local.removeItem(key);
      session.removeItem(key);
    },
  };

  return {
    storageAdapter,
    isRemembered,
    setRememberMe,
    getLastEmail,
    setLastEmail,
    _localFallback: local,
    _sessionFallback: session,
  };
};

export const rememberManager = createRememberStorage();
export const rememberStorage = rememberManager.storageAdapter;
