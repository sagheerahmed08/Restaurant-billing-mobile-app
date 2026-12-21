import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AppLoadingScreen from './AppLoadingScreen';

describe('AppLoadingScreen', () => {
  it('renders pre-baked 3D sprites with left-to-right fill and bottom product attribution', () => {
    const html = renderToStaticMarkup(<AppLoadingScreen isLoading progressHint={45} />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="45"');
    expect(html).toContain('clip-path:inset(0 55% 0 0)');
    expect(html).toContain('digidine-3d-unfilled.webp');
    expect(html).toContain('digidine-3d-filled.webp');
    expect(html).toContain('digitize-3d.webp');
    expect(html).not.toContain('Loading 45%');
    expect(html).toContain('a product of');
  });

  it('renders 100% filled state once loading finishes', () => {
    const html = renderToStaticMarkup(<AppLoadingScreen isLoading={false} progressHint={100} />);
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('clip-path:inset(0 0% 0 0)');
  });
});
