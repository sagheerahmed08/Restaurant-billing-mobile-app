import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AppLoadingScreen from './AppLoadingScreen';

describe('AppLoadingScreen', () => {
  it('renders only the logo fill left-to-right and bottom product attribution without a bar or Loading % text', () => {
    const html = renderToStaticMarkup(<AppLoadingScreen isLoading progressHint={45} />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="45"');
    expect(html).toContain('clip-path:inset(0 55% 0 0)');
    expect(html).not.toContain('Loading 45%');
    expect(html).not.toContain('scaleX(');
    expect(html).toContain('digidin');
    expect(html).toContain('a product of');
    expect(html).toContain('digitiz');
  });

  it('renders 100% filled state once loading finishes', () => {
    const html = renderToStaticMarkup(<AppLoadingScreen isLoading={false} progressHint={100} />);
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('clip-path:inset(0 0% 0 0)');
    expect(html).not.toContain('Loading 100%');
  });
});
