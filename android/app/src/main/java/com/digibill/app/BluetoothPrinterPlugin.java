package com.digibill.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothSocket;
import android.bluetooth.BluetoothStatusCodes;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.IOException;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(
    name = "BluetoothPrinter",
    permissions = {
        @Permission(
            alias = BluetoothPrinterPlugin.ALIAS_BT_MODERN,
            strings = {
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN
            }
        ),
        @Permission(
            alias = BluetoothPrinterPlugin.ALIAS_BT_LEGACY,
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION
            }
        )
    }
)
public class BluetoothPrinterPlugin extends Plugin {
    static final String ALIAS_BT_MODERN = "btModern";
    static final String ALIAS_BT_LEGACY = "btLegacy";

    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private static final long DISCOVERY_TIMEOUT_MS = 5000L;
    private static final int SPP_CHUNK_BYTES = 1024;
    private static final int DEFAULT_BLE_CHUNK_BYTES = 20;
    private static final int REQUESTED_BLE_MTU = 247;
    private static final int MAX_BLE_CHUNK_BYTES = 244;
    private static final long BLE_MTU_TIMEOUT_MS = 1500L;
    private static final long BLE_WRITE_TIMEOUT_MS = 3000L;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Object connectionLock = new Object();

    private BluetoothSocket activeSocket;
    private BluetoothGatt activeGatt;
    private BluetoothGattCharacteristic activeBleChar;
    private volatile int activeBleChunkBytes = DEFAULT_BLE_CHUNK_BYTES;
    private volatile CountDownLatch activeMtuLatch;
    private volatile CountDownLatch activeBleWriteLatch;
    private volatile int activeBleWriteStatus = BluetoothGatt.GATT_FAILURE;
    private String connectedAddress;
    private String connectedName;
    private String pendingAction;
    private BroadcastReceiver activeDiscoveryReceiver;

    private BluetoothAdapter getAdapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager != null ? manager.getAdapter() : null;
    }

    private String requiredPermissionAlias() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? ALIAS_BT_MODERN : ALIAS_BT_LEGACY;
    }

    private boolean hasBluetoothPermissions() {
        return getPermissionState(requiredPermissionAlias()) == PermissionState.GRANTED;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        BluetoothAdapter adapter = getAdapter();
        JSObject res = new JSObject();
        res.put("supported", adapter != null);
        res.put("enabled", adapter != null && adapter.isEnabled());
        res.put("hasPermission", hasBluetoothPermissions());
        res.put("connectedAddress", connectedAddress);
        res.put("connectedName", connectedName);
        call.resolve(res);
    }

    @PluginMethod
    public void scanDevices(PluginCall call) {
        if (!hasBluetoothPermissions()) {
            pendingAction = "scan";
            requestPermissionForAlias(requiredPermissionAlias(), call, "onBluetoothPermissionResult");
            return;
        }
        runScan(call);
    }

    @PluginMethod
    public void connect(PluginCall call) {
        String address = call.getString("address");
        if (address == null || address.trim().isEmpty()) {
            call.reject("Printer address is required.");
            return;
        }
        if (!hasBluetoothPermissions()) {
            pendingAction = "connect";
            requestPermissionForAlias(requiredPermissionAlias(), call, "onBluetoothPermissionResult");
            return;
        }
        runConnect(call, address.trim());
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        executor.execute(() -> {
            closeConnection();
            call.resolve(new JSObject().put("disconnected", true));
        });
    }

    @PluginMethod
    public void printBytes(PluginCall call) {
        String address = call.getString("address");
        String dataBase64 = call.getString("dataBase64");
        if (address == null || address.trim().isEmpty()) {
            call.reject("No Bluetooth printer selected.");
            return;
        }
        if (dataBase64 == null || dataBase64.isEmpty()) {
            call.reject("Nothing to print.");
            return;
        }
        if (!hasBluetoothPermissions()) {
            pendingAction = "print";
            requestPermissionForAlias(requiredPermissionAlias(), call, "onBluetoothPermissionResult");
            return;
        }
        runPrint(call, address.trim(), dataBase64);
    }

    @PermissionCallback
    private void onBluetoothPermissionResult(PluginCall call) {
        String action = pendingAction;
        pendingAction = null;
        if (!hasBluetoothPermissions()) {
            call.reject("Bluetooth permission is required to detect and print to Bluetooth printers.");
            return;
        }
        if ("scan".equals(action)) {
            runScan(call);
        } else if ("connect".equals(action)) {
            runConnect(call, call.getString("address", "").trim());
        } else if ("print".equals(action)) {
            runPrint(call, call.getString("address", "").trim(), call.getString("dataBase64", ""));
        } else {
            call.resolve();
        }
    }

    @SuppressLint("MissingPermission")
    private void runScan(PluginCall call) {
        BluetoothAdapter adapter = getAdapter();
        if (adapter == null) {
            call.reject("Bluetooth is not available on this device.");
            return;
        }
        if (!adapter.isEnabled()) {
            call.reject("Bluetooth is turned off. Please enable Bluetooth and try again.");
            return;
        }

        final Map<String, JSObject> found = new LinkedHashMap<>();
        try {
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice device : bonded) {
                    putDevice(found, device, true);
                }
            }
        } catch (SecurityException se) {
            call.reject("Bluetooth permission denied.");
            return;
        }

        final Object finishLock = new Object();
        final boolean[] resolved = {false};

        final Runnable finish = () -> {
            synchronized (finishLock) {
                if (resolved[0]) return;
                resolved[0] = true;
            }
            cleanupDiscoveryReceiver(adapter);
            List<JSObject> list = new ArrayList<>(found.values());
            Collections.sort(list, new Comparator<JSObject>() {
                @Override
                public int compare(JSObject a, JSObject b) {
                    int printerCmp = Boolean.compare(b.optBoolean("isLikelyPrinter"), a.optBoolean("isLikelyPrinter"));
                    if (printerCmp != 0) return printerCmp;
                    int bondedCmp = Boolean.compare(b.optBoolean("bonded"), a.optBoolean("bonded"));
                    if (bondedCmp != 0) return bondedCmp;
                    return a.optString("name", "").compareToIgnoreCase(b.optString("name", ""));
                }
            });
            JSArray array = new JSArray();
            for (JSObject item : list) array.put(item);
            call.resolve(new JSObject().put("devices", array));
        };

        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                String action = intent.getAction();
                if (BluetoothDevice.ACTION_FOUND.equals(action)) {
                    BluetoothDevice device = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                        ? intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class)
                        : intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                    if (device != null) {
                        synchronized (finishLock) {
                            if (!resolved[0]) {
                                putDevice(found, device, device.getBondState() == BluetoothDevice.BOND_BONDED);
                            }
                        }
                    }
                } else if (BluetoothAdapter.ACTION_DISCOVERY_FINISHED.equals(action)) {
                    finish.run();
                }
            }
        };

        cleanupDiscoveryReceiver(adapter);
        activeDiscoveryReceiver = receiver;
        IntentFilter filter = new IntentFilter();
        filter.addAction(BluetoothDevice.ACTION_FOUND);
        filter.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                getContext().registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                getContext().registerReceiver(receiver, filter);
            }
            if (adapter.isDiscovering()) {
                adapter.cancelDiscovery();
            }
            adapter.startDiscovery();
            mainHandler.postDelayed(finish, DISCOVERY_TIMEOUT_MS);
        } catch (Exception e) {
            finish.run();
        }
    }

    @SuppressLint("MissingPermission")
    private void cleanupDiscoveryReceiver(BluetoothAdapter adapter) {
        if (activeDiscoveryReceiver != null) {
            try {
                getContext().unregisterReceiver(activeDiscoveryReceiver);
            } catch (IllegalArgumentException ignored) {
                // Already unregistered
            }
            activeDiscoveryReceiver = null;
        }
        try {
            if (adapter != null && adapter.isDiscovering()) {
                adapter.cancelDiscovery();
            }
        } catch (SecurityException ignored) {
            // Permission revoked mid-scan
        }
    }

    @SuppressLint("MissingPermission")
    private void putDevice(Map<String, JSObject> found, BluetoothDevice device, boolean bonded) {
        String address = device.getAddress();
        if (address == null || address.isEmpty()) return;

        String name = device.getName();
        if (name == null || name.trim().isEmpty()) {
            // Skip unnamed ambient BLE beacons unless they were explicitly bonded.
            if (!bonded) return;
            name = "Bluetooth Device";
        }

        int deviceType = device.getType();
        String type = deviceType == BluetoothDevice.DEVICE_TYPE_LE ? "ble" : "classic";

        boolean isLikelyPrinter = false;
        BluetoothClass btClass = device.getBluetoothClass();
        if (btClass != null && btClass.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING) {
            isLikelyPrinter = true;
        }
        String lower = name.toLowerCase(Locale.US);
        if (lower.contains("print") || lower.contains("pos") || lower.contains("thermal")
            || lower.contains("mtp") || lower.contains("xprinter") || lower.contains("epson")
            || lower.contains("star") || lower.contains("bixolon") || lower.contains("tvs")
            || lower.contains("rugg") || lower.contains("everycom") || lower.contains("retsol")
            || lower.contains("hoin") || lower.contains("goojprt") || lower.contains("rp-")
            || lower.contains("pt-") || lower.contains("bt-")) {
            isLikelyPrinter = true;
        }

        JSObject existing = found.get(address);
        if (existing != null) {
            if (bonded) existing.put("bonded", true);
            return;
        }

        JSObject obj = new JSObject();
        obj.put("address", address);
        obj.put("name", name.trim());
        obj.put("bonded", bonded);
        obj.put("isLikelyPrinter", isLikelyPrinter);
        obj.put("type", type);
        found.put(address, obj);
    }

    private void runConnect(PluginCall call, String address) {
        executor.execute(() -> {
            try {
                ensureConnected(address);
                JSObject res = new JSObject();
                res.put("connected", true);
                res.put("address", connectedAddress);
                res.put("name", connectedName);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Could not connect to printer.");
            }
        });
    }

    private void runPrint(PluginCall call, String address, String dataBase64) {
        executor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(dataBase64, Base64.DEFAULT);
                writeToPrinter(address, bytes);
                call.resolve(new JSObject()
                    .put("printed", true)
                    .put("bytes", bytes.length)
                    .put("address", address));
            } catch (Exception e) {
                // Drop stale socket so next attempt reconnects cleanly.
                closeConnection();
                call.reject(e.getMessage() != null ? e.getMessage() : "Failed to print to Bluetooth printer.");
            }
        });
    }

    @SuppressLint("MissingPermission")
    private void ensureConnected(String address) throws Exception {
        BluetoothAdapter adapter = getAdapter();
        if (adapter == null) throw new IllegalStateException("Bluetooth is not available on this device.");
        if (!adapter.isEnabled()) throw new IllegalStateException("Bluetooth is turned off.");
        if (!BluetoothAdapter.checkBluetoothAddress(address)) {
            throw new IllegalArgumentException("Invalid Bluetooth printer address.");
        }

        synchronized (connectionLock) {
            if (address.equals(connectedAddress)) {
                if (activeSocket != null && activeSocket.isConnected()) {
                    return;
                }
                if (activeGatt != null && activeBleChar != null) {
                    return;
                }
            }
            closeConnection();

            if (adapter.isDiscovering()) {
                adapter.cancelDiscovery();
            }

            BluetoothDevice device = adapter.getRemoteDevice(address);
            String devName = device.getName();
            if (devName == null || devName.trim().isEmpty()) devName = address;

            if (device.getType() == BluetoothDevice.DEVICE_TYPE_LE) {
                connectBle(device, devName);
                return;
            }

            BluetoothSocket socket = null;
            try {
                socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
                socket.connect();
            } catch (IOException primaryEx) {
                if (socket != null) {
                    try { socket.close(); } catch (IOException ignored) {}
                }
                // Fallback for printers whose SDP record is missing or non-standard:
                // connect directly to RFCOMM channel 1 via createRfcommSocket.
                try {
                    Method m = device.getClass().getMethod("createRfcommSocket", int.class);
                    socket = (BluetoothSocket) m.invoke(device, 1);
                    socket.connect();
                } catch (Exception fallbackEx) {
                    if (socket != null) {
                        try { socket.close(); } catch (IOException ignored) {}
                    }
                    // Last chance: some dual-mode printers only expose BLE GATT printing.
                    if (device.getType() == BluetoothDevice.DEVICE_TYPE_DUAL) {
                        connectBle(device, devName);
                        return;
                    }
                    throw new IOException("Could not reach printer \"" + devName + "\". Make sure it is turned on, paired, and in range.", primaryEx);
                }
            }

            activeSocket = socket;
            connectedAddress = address;
            connectedName = devName;
        }
    }

    @SuppressLint("MissingPermission")
    private void connectBle(BluetoothDevice device, String devName) throws Exception {
        final CountDownLatch latch = new CountDownLatch(1);
        final BluetoothGattCharacteristic[] foundChar = new BluetoothGattCharacteristic[1];
        final String[] errorMsg = new String[1];
        activeBleChunkBytes = DEFAULT_BLE_CHUNK_BYTES;

        BluetoothGatt gatt = device.connectGatt(getContext(), false, new BluetoothGattCallback() {
            @Override
            public void onConnectionStateChange(BluetoothGatt g, int status, int newState) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    errorMsg[0] = "BLE connection failed (status " + status + ").";
                    failPendingBleOperations(BluetoothGatt.GATT_FAILURE);
                    latch.countDown();
                    return;
                }
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    g.discoverServices();
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    errorMsg[0] = "BLE printer disconnected.";
                    failPendingBleOperations(BluetoothGatt.GATT_FAILURE);
                    if (g == activeGatt) {
                        activeGatt = null;
                        activeBleChar = null;
                        connectedAddress = null;
                        connectedName = null;
                        try { g.close(); } catch (Exception ignored) {}
                    }
                    latch.countDown();
                }
            }

            @Override
            public void onMtuChanged(BluetoothGatt g, int mtu, int status) {
                if (status == BluetoothGatt.GATT_SUCCESS && mtu > 23) {
                    activeBleChunkBytes = clampBleChunkSize(mtu);
                }
                CountDownLatch mtuLatch = activeMtuLatch;
                if (mtuLatch != null) {
                    mtuLatch.countDown();
                }
            }

            @Override
            public void onServicesDiscovered(BluetoothGatt g, int status) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    errorMsg[0] = "Could not discover BLE printer services.";
                    latch.countDown();
                    return;
                }
                BluetoothGattCharacteristic fallback = null;
                for (BluetoothGattService service : g.getServices()) {
                    for (BluetoothGattCharacteristic ch : service.getCharacteristics()) {
                        int props = ch.getProperties();
                        boolean writable = (props & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0
                            || (props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0;
                        if (!writable) continue;
                        String svcUuid = service.getUuid().toString().toLowerCase(Locale.US);
                        if (svcUuid.contains("18f0") || svcUuid.contains("ff00")
                            || svcUuid.contains("49535343") || svcUuid.contains("e7810a71")) {
                            foundChar[0] = ch;
                            latch.countDown();
                            return;
                        }
                        if (fallback == null) fallback = ch;
                    }
                }
                foundChar[0] = fallback;
                if (fallback == null) {
                    errorMsg[0] = "No writable print characteristic found on BLE device.";
                }
                latch.countDown();
            }

            @Override
            public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic ch, int status) {
                activeBleWriteStatus = status;
                CountDownLatch writeLatch = activeBleWriteLatch;
                if (writeLatch != null) {
                    writeLatch.countDown();
                }
            }
        });

        boolean completed = latch.await(8, TimeUnit.SECONDS);
        if (!completed || foundChar[0] == null) {
            if (gatt != null) {
                try { gatt.disconnect(); gatt.close(); } catch (Exception ignored) {}
            }
            throw new IOException(errorMsg[0] != null ? errorMsg[0] : "Timed out connecting to BLE printer.");
        }

        // Negotiate higher ATT MTU when supported so receipts stream in larger chunks;
        // falls back cleanly to 20-byte chunks if the printer ignores requestMtu.
        CountDownLatch mtuLatch = new CountDownLatch(1);
        activeMtuLatch = mtuLatch;
        try {
            if (gatt.requestMtu(REQUESTED_BLE_MTU)) {
                mtuLatch.await(BLE_MTU_TIMEOUT_MS, TimeUnit.MILLISECONDS);
            }
        } finally {
            activeMtuLatch = null;
        }

        activeGatt = gatt;
        activeBleChar = foundChar[0];
        connectedAddress = device.getAddress();
        connectedName = devName;
    }

    static int clampBleChunkSize(int negotiatedMtu) {
        if (negotiatedMtu <= 23) return DEFAULT_BLE_CHUNK_BYTES;
        return Math.max(DEFAULT_BLE_CHUNK_BYTES, Math.min(MAX_BLE_CHUNK_BYTES, negotiatedMtu - 3));
    }

    private void failPendingBleOperations(int status) {
        activeBleWriteStatus = status;
        CountDownLatch mtuLatch = activeMtuLatch;
        if (mtuLatch != null) mtuLatch.countDown();
        CountDownLatch writeLatch = activeBleWriteLatch;
        if (writeLatch != null) writeLatch.countDown();
    }

    @SuppressLint("MissingPermission")
    private void writeToPrinter(String address, byte[] bytes) throws Exception {
        ensureConnected(address);

        synchronized (connectionLock) {
            if (activeSocket != null) {
                OutputStream out = activeSocket.getOutputStream();
                for (int offset = 0; offset < bytes.length; offset += SPP_CHUNK_BYTES) {
                    int len = Math.min(SPP_CHUNK_BYTES, bytes.length - offset);
                    out.write(bytes, offset, len);
                    out.flush();
                }
                return;
            }

            if (activeGatt != null && activeBleChar != null) {
                int writeType = (activeBleChar.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0
                    ? BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
                    : BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;
                activeBleChar.setWriteType(writeType);
                int chunkSize = Math.max(DEFAULT_BLE_CHUNK_BYTES, activeBleChunkBytes);

                for (int offset = 0; offset < bytes.length; offset += chunkSize) {
                    int len = Math.min(chunkSize, bytes.length - offset);
                    byte[] chunk = new byte[len];
                    System.arraycopy(bytes, offset, chunk, 0, len);

                    CountDownLatch writeLatch = new CountDownLatch(1);
                    activeBleWriteStatus = BluetoothGatt.GATT_FAILURE;
                    activeBleWriteLatch = writeLatch;

                    boolean initiated;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        initiated = activeGatt.writeCharacteristic(activeBleChar, chunk, writeType)
                            == BluetoothStatusCodes.SUCCESS;
                    } else {
                        activeBleChar.setValue(chunk);
                        initiated = activeGatt.writeCharacteristic(activeBleChar);
                    }

                    if (!initiated) {
                        activeBleWriteLatch = null;
                        throw new IOException("BLE printer rejected packet at offset " + offset + ".");
                    }

                    boolean acked = writeLatch.await(BLE_WRITE_TIMEOUT_MS, TimeUnit.MILLISECONDS);
                    activeBleWriteLatch = null;
                    if (!acked) {
                        throw new IOException("Timed out waiting for BLE printer acknowledgment.");
                    }
                    if (activeBleWriteStatus != BluetoothGatt.GATT_SUCCESS) {
                        throw new IOException("BLE write failed (status " + activeBleWriteStatus + ").");
                    }
                    if (writeType == BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE && offset + len < bytes.length) {
                        Thread.sleep(4);
                    }
                }
                return;
            }
        }
        throw new IOException("No active connection to Bluetooth printer.");
    }

    @SuppressLint("MissingPermission")
    private void closeConnection() {
        failPendingBleOperations(BluetoothGatt.GATT_FAILURE);
        activeBleChunkBytes = DEFAULT_BLE_CHUNK_BYTES;
        synchronized (connectionLock) {
            if (activeSocket != null) {
                try { activeSocket.close(); } catch (IOException ignored) {}
                activeSocket = null;
            }
            if (activeGatt != null) {
                try { activeGatt.disconnect(); activeGatt.close(); } catch (Exception ignored) {}
                activeGatt = null;
            }
            activeBleChar = null;
            connectedAddress = null;
            connectedName = null;
        }
    }

    @Override
    protected void handleOnDestroy() {
        cleanupDiscoveryReceiver(getAdapter());
        closeConnection();
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
