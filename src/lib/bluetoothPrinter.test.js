import { describe, it, expect, vi, beforeEach } from 'vitest';

let mockPlatform = 'android';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => mockPlatform,
    isNativePlatform: () => mockPlatform !== 'web',
  },
  registerPlugin: () => ({
    getStatus: vi.fn(async () => ({ supported: true, enabled: true, hasPermission: true })),
    scanDevices: vi.fn(async () => ({ devices: [] })),
    connect: vi.fn(async () => ({})),
    disconnect: vi.fn(async () => ({})),
    printBytes: vi.fn(async () => ({})),
  }),
}));

describe('bluetoothPrinter platform guards', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('enables native Bluetooth printer on Android and iOS', async () => {
    for (const platform of ['android', 'ios']) {
      mockPlatform = platform;
      vi.resetModules();
      const { isBluetoothPrintingSupported, getBluetoothStatus } = await import('./bluetoothPrinter');
      expect(isBluetoothPrintingSupported()).toBe(true);
      const status = await getBluetoothStatus();
      expect(status.supported).toBe(true);
    }
  });

  it('falls back to Web Bluetooth guidance on unsupported web browsers', async () => {
    mockPlatform = 'web';
    const { isBluetoothPrintingSupported, scanBluetoothPrinters } = await import('./bluetoothPrinter');
    expect(isBluetoothPrintingSupported()).toBe(false);
    await expect(scanBluetoothPrinters()).rejects.toThrow(/digidine mobile app/i);
  });
});
