package com.digibill.app;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class BluetoothPrinterChunkTest {
    @Test
    public void clampBleChunkSize_handlesStandardNegotiatedAndMinimumMtus() {
        assertEquals(20, BluetoothPrinterPlugin.clampBleChunkSize(0));
        assertEquals(20, BluetoothPrinterPlugin.clampBleChunkSize(23));
        assertEquals(182, BluetoothPrinterPlugin.clampBleChunkSize(185));
        assertEquals(244, BluetoothPrinterPlugin.clampBleChunkSize(247));
        assertEquals(244, BluetoothPrinterPlugin.clampBleChunkSize(512));
    }
}
