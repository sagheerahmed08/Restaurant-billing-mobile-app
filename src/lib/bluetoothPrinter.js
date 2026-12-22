import { Capacitor, registerPlugin } from '@capacitor/core';
import { uint8ToBase64 } from '@/lib/escpos';

const NativeBluetoothPrinter = Capacitor.getPlatform() === 'android'
  ? registerPlugin('BluetoothPrinter')
  : null;

const WEB_BLE_OPTIONAL_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
];

let webBleDevice = null;
let webBleChar = null;

const isWebBluetoothSupported = () =>
  typeof navigator !== 'undefined' && Boolean(navigator.bluetooth?.requestDevice);

const findWebWritableCharacteristic = async (server) => {
  const services = await server.getPrimaryServices();
  let fallback = null;
  for (const service of services) {
    const chars = await service.getCharacteristics();
    for (const ch of chars) {
      if (ch.properties.writeWithoutResponse || ch.properties.write) {
        const uuid = service.uuid.toLowerCase();
        if (uuid.includes('18f0') || uuid.includes('ff00') || uuid.includes('49535343') || uuid.includes('e7810a71')) {
          return ch;
        }
        if (!fallback) fallback = ch;
      }
    }
  }
  return fallback;
};

export const isBluetoothPrintingSupported = () =>
  Capacitor.getPlatform() === 'android' || isWebBluetoothSupported();

export const getBluetoothStatus = async () => {
  if (NativeBluetoothPrinter) {
    return NativeBluetoothPrinter.getStatus();
  }
  return {
    supported: isWebBluetoothSupported(),
    enabled: isWebBluetoothSupported(),
    hasPermission: isWebBluetoothSupported(),
    connectedAddress: webBleDevice?.id || null,
    connectedName: webBleDevice?.name || null,
  };
};

export const scanBluetoothPrinters = async () => {
  if (NativeBluetoothPrinter) {
    const res = await NativeBluetoothPrinter.scanDevices();
    return res?.devices || [];
  }

  if (!isWebBluetoothSupported()) {
    throw new Error('Direct Bluetooth printing is supported in the Android app or Chrome/Edge (BLE printers). On iPhone/iPad, use System Print.');
  }

  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: WEB_BLE_OPTIONAL_SERVICES,
  });

  const server = await device.gatt.connect();
  const writable = await findWebWritableCharacteristic(server);
  if (!writable) {
    device.gatt.disconnect();
    throw new Error('No writable print service found on this Bluetooth device.');
  }

  webBleDevice = device;
  webBleChar = writable;

  return [{
    address: device.id,
    name: device.name || 'Bluetooth BLE Printer',
    bonded: true,
    isLikelyPrinter: true,
    type: 'ble',
  }];
};

export const connectBluetoothPrinter = async (address) => {
  if (!address) throw new Error('No Bluetooth printer selected.');

  if (NativeBluetoothPrinter) {
    return NativeBluetoothPrinter.connect({ address });
  }

  if (!webBleDevice || webBleDevice.id !== address) {
    throw new Error('Web Bluetooth requires re-selecting the printer in Printer Settings after reloading the page.');
  }
  if (!webBleDevice.gatt.connected || !webBleChar) {
    const server = await webBleDevice.gatt.connect();
    webBleChar = await findWebWritableCharacteristic(server);
  }
  return { connected: true, address: webBleDevice.id, name: webBleDevice.name || 'BLE Printer' };
};

export const disconnectBluetoothPrinter = async () => {
  if (NativeBluetoothPrinter) {
    return NativeBluetoothPrinter.disconnect();
  }
  if (webBleDevice?.gatt?.connected) {
    webBleDevice.gatt.disconnect();
  }
  webBleDevice = null;
  webBleChar = null;
  return { disconnected: true };
};

export const printBluetoothBytes = async (bytes, { address } = {}) => {
  if (!bytes || bytes.length === 0) throw new Error('Nothing to print.');

  if (NativeBluetoothPrinter) {
    if (!address) throw new Error('No Bluetooth printer selected. Choose one in Printer Settings.');
    return NativeBluetoothPrinter.printBytes({
      address,
      dataBase64: uint8ToBase64(bytes),
    });
  }

  await connectBluetoothPrinter(address);
  if (!webBleChar) throw new Error('Bluetooth printer is not connected.');

  const chunkSize = 20;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.slice(offset, offset + chunkSize);
    if (webBleChar.properties.writeWithoutResponse && webBleChar.writeValueWithoutResponse) {
      await webBleChar.writeValueWithoutResponse(chunk);
    } else {
      await webBleChar.writeValue(chunk);
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  return { printed: true, bytes: bytes.length };
};
