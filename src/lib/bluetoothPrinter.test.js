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

  it('enables native Bluetooth printer on Android', async () => {
    mockPlatform = 'android';
    const { isBluetoothPrintingSupported, getBluetoothStatus } = await import('./bluetoothPrinter');
    expect(isBluetoothPrintingSupported()).toBe(true);
    const status = await getBluetoothStatus();
    expect(status.supported).toBe(true);
  });

  it('disables Android-only Bluetooth printer plugin on iOS and guides user to System Print', async () => {
    mockPlatform = 'ios';
    const { isBluetoothPrintingSupported, getBluetoothStatus, scanBluetoothPrinters } = await import('./bluetoothPrinter');
    expect(isBluetoothPrintingSupported()).toBe(false);
    const status = await getBluetoothStatus();
    expect(status.supported).toBe(false);
    await expect(scanBluetoothPrinters()).rejects.toThrow(/System Print/i);
  });
});
