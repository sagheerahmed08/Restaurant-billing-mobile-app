import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/settings/appearance', key: 'test' }),
}));

vi.mock('@/contexts/ShopSettingsContext', () => ({
  useShopSettings: () => ({
    settings: {
      darkMode: true,
      theme: 'default',
      defaultPage: 'takeaway',
    },
    updateSetting: vi.fn(),
  }),
}));

vi.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/components/shared/BackButton', () => ({
  default: () => <button type="button">Back</button>,
}));

import AppearanceSettings from './AppearanceSettings';

describe('AppearanceSettings', () => {
  it('renders Default Opening Page options with active state for Dashboard, Dine In, and Take Away', () => {
    const html = renderToStaticMarkup(<AppearanceSettings />);

    expect(html).toContain('Default Opening Page');
    expect(html).toContain('Dashboard');
    expect(html).toContain('Dine In');
    expect(html).toContain('Take Away');
    expect(html).toContain('aria-pressed="true"');
  });
});
