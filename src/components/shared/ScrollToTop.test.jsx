import { describe, it, expect, vi, afterEach } from 'vitest';
import { resetViewportScroll } from './ScrollToTop';

describe('resetViewportScroll', () => {
  afterEach(() => {
    delete globalThis.window;
    delete globalThis.document;
  });

  it('scrolls window, documentElement, and body back to top', () => {
    const scrollTo = vi.fn();
    const documentElement = { scrollTop: 420 };
    const body = { scrollTop: 420 };
    globalThis.window = { scrollTo };
    globalThis.document = { documentElement, body };

    resetViewportScroll();

    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(documentElement.scrollTop).toBe(0);
    expect(body.scrollTop).toBe(0);
  });

  it('handles missing globals gracefully', () => {
    expect(() => resetViewportScroll()).not.toThrow();
  });
});
