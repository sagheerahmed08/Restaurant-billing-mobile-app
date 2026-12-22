import Foundation
import CoreBluetooth
import Capacitor

@objc(IosBluetoothPrinterPlugin)
public class IosBluetoothPrinterPlugin: CAPPlugin, CAPBridgedPlugin, CBCentralManagerDelegate, CBPeripheralDelegate {
    public let identifier = "IosBluetoothPrinterPlugin"
    public let jsName = "BluetoothPrinter"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scanDevices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "printBytes", returnType: CAPPluginReturnPromise)
    ]

    private static let preferredServicePrefixes = ["18f0", "ff00", "49535343", "e7810a71"]

    private var centralManager: CBCentralManager?
    private var discoveredPeripherals: [String: CBPeripheral] = [:]
    private var discoveredOrder: [String] = []
    private var activePeripheral: CBPeripheral?
    private var activeCharacteristic: CBCharacteristic?

    private var pendingScanCall: CAPPluginCall?
    private var pendingConnectCall: CAPPluginCall?
    private var pendingPrintData: Data?
    private var pendingPrintCall: CAPPluginCall?
    private var scanTimer: Timer?

    private func ensureCentral() -> CBCentralManager {
        if let central = centralManager {
            return central
        }
        let central = CBCentralManager(delegate: self, queue: .main)
        centralManager = central
        return central
    }

    private func bluetoothStatusPayload() -> [String: Any] {
        let state = centralManager?.state ?? .unknown
        let auth = CBCentralManager.authorization
        let hasPerm = (auth == .allowedAlways || auth == .notDetermined)
        return [
            "supported": state != .unsupported,
            "enabled": state == .poweredOn,
            "hasPermission": hasPerm,
            "connectedAddress": activePeripheral?.identifier.uuidString as Any? ?? NSNull(),
            "connectedName": activePeripheral?.name as Any? ?? NSNull()
        ]
    }

    @objc public func getStatus(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            _ = self.ensureCentral()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                call.resolve(self.bluetoothStatusPayload())
            }
        }
    }

    @objc public func scanDevices(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let central = self.ensureCentral()
            if central.state == .unauthorized {
                call.reject("Bluetooth permission is denied. Enable Bluetooth access in iPhone Settings → digidine.")
                return
            }
            if central.state == .unsupported {
                call.reject("Bluetooth Low Energy is not supported on this device.")
                return
            }

            self.scanTimer?.invalidate()
            self.discoveredPeripherals.removeAll()
            self.discoveredOrder.removeAll()
            self.pendingScanCall?.reject("Scan replaced by a newer scan.")
            self.pendingScanCall = call

            if central.state == .poweredOn {
                self.beginBleScan()
            } else {
                // Wait briefly for CBCentralManager to transition from .unknown to .poweredOn.
                self.scanTimer = Timer.scheduledTimer(withTimeInterval: 3.5, repeats: false) { [weak self] _ in
                    guard let self = self, let scanCall = self.pendingScanCall else { return }
                    self.pendingScanCall = nil
                    if self.centralManager?.state != .poweredOn {
                        scanCall.reject("Bluetooth is turned off. Enable Bluetooth in Control Center or Settings.")
                    }
                }
            }
        }
    }

    private func beginBleScan() {
        centralManager?.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        scanTimer?.invalidate()
        scanTimer = Timer.scheduledTimer(withTimeInterval: 4.0, repeats: false) { [weak self] _ in
            guard let self = self else { return }
            self.centralManager?.stopScan()
            guard let call = self.pendingScanCall else { return }
            self.pendingScanCall = nil

            let devices: [[String: Any]] = self.discoveredOrder.compactMap { id in
                guard let peripheral = self.discoveredPeripherals[id] else { return nil }
                let name = peripheral.name ?? "BLE Thermal Printer"
                let lower = name.lowercased()
                let isPrinter = lower.contains("print") || lower.contains("pos") || lower.contains("tm-")
                    || lower.contains("xp-") || lower.contains("bt") || lower.contains("rp")
                    || lower.contains("mtp") || lower.contains("epson") || lower.contains("star")
                return [
                    "address": id,
                    "name": name,
                    "bonded": false,
                    "isLikelyPrinter": isPrinter,
                    "type": "ble"
                ]
            }
            call.resolve(["devices": devices])
        }
    }

    @objc public func connect(_ call: CAPPluginCall) {
        guard let address = call.getString("address"), !address.isEmpty else {
            call.reject("Missing printer address.")
            return
        }
        DispatchQueue.main.async {
            let central = self.ensureCentral()
            guard central.state == .poweredOn else {
                call.reject("Bluetooth is turned off.")
                return
            }
            guard let uuid = UUID(uuidString: address) else {
                call.reject("Invalid iOS BLE device identifier. Tap Detect Printers again.")
                return
            }

            let target = self.discoveredPeripherals[address]
                ?? central.retrievePeripherals(withIdentifiers: [uuid]).first
            guard let peripheral = target else {
                call.reject("Printer not found nearby. Power on the BLE printer and tap Detect Printers.")
                return
            }

            if self.activePeripheral?.identifier == peripheral.identifier && self.activePeripheral?.state == .connected && self.activeCharacteristic != nil {
                call.resolve([
                    "connected": true,
                    "address": peripheral.identifier.uuidString,
                    "name": peripheral.name ?? "BLE Printer"
                ])
                return
            }

            self.pendingConnectCall?.reject("Replaced by a new connection request.")
            self.pendingConnectCall = call
            self.activePeripheral = peripheral
            self.activeCharacteristic = nil
            peripheral.delegate = self
            central.connect(peripheral, options: nil)
        }
    }

    @objc public func disconnect(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let peripheral = self.activePeripheral {
                self.centralManager?.cancelPeripheralConnection(peripheral)
            }
            self.activePeripheral = nil
            self.activeCharacteristic = nil
            call.resolve(["disconnected": true])
        }
    }

    @objc public func printBytes(_ call: CAPPluginCall) {
        guard let address = call.getString("address"), !address.isEmpty else {
            call.reject("No Bluetooth printer selected.")
            return
        }
        guard let base64 = call.getString("dataBase64"),
              let data = Data(base64Encoded: base64),
              !data.isEmpty else {
            call.reject("Invalid or empty print payload.")
            return
        }

        DispatchQueue.main.async {
            let central = self.ensureCentral()
            guard central.state == .poweredOn else {
                call.reject("Bluetooth is turned off.")
                return
            }

            if let peripheral = self.activePeripheral,
               peripheral.identifier.uuidString == address,
               peripheral.state == .connected,
               let ch = self.activeCharacteristic {
                self.writeChunks(data, to: peripheral, characteristic: ch, call: call)
                return
            }

            guard let uuid = UUID(uuidString: address),
                  let peripheral = self.discoveredPeripherals[address] ?? central.retrievePeripherals(withIdentifiers: [uuid]).first else {
                call.reject("Printer not reachable. Open Printer Settings and tap Detect Printers.")
                return
            }

            self.pendingPrintData = data
            self.pendingPrintCall = call
            self.activePeripheral = peripheral
            self.activeCharacteristic = nil
            peripheral.delegate = self
            central.connect(peripheral, options: nil)
        }
    }

    // MARK: - CBCentralManagerDelegate

    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state == .poweredOn && pendingScanCall != nil {
            beginBleScan()
        } else if central.state == .unauthorized || central.state == .unsupported {
            if let call = pendingScanCall {
                pendingScanCall = nil
                scanTimer?.invalidate()
                call.reject("Bluetooth unavailable or permission denied on iPhone.")
            }
        }
    }

    public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let id = peripheral.identifier.uuidString
        let advName = advertisementData[CBAdvertisementDataLocalNameKey] as? String
        if peripheral.name == nil && advName == nil {
            return
        }
        if discoveredPeripherals[id] == nil {
            discoveredOrder.append(id)
        }
        discoveredPeripherals[id] = peripheral
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.discoverServices(nil)
    }

    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        let msg = error?.localizedDescription ?? "Failed to connect to BLE printer."
        pendingConnectCall?.reject(msg)
        pendingConnectCall = nil
        pendingPrintCall?.reject(msg)
        pendingPrintCall = nil
        pendingPrintData = nil
    }

    public func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if activePeripheral?.identifier == peripheral.identifier {
            activeCharacteristic = nil
        }
    }

    // MARK: - CBPeripheralDelegate

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let error = error {
            pendingConnectCall?.reject(error.localizedDescription)
            pendingConnectCall = nil
            pendingPrintCall?.reject(error.localizedDescription)
            pendingPrintCall = nil
            pendingPrintData = nil
            return
        }
        guard let services = peripheral.services, !services.isEmpty else {
            let msg = "No BLE services found on printer."
            pendingConnectCall?.reject(msg)
            pendingConnectCall = nil
            pendingPrintCall?.reject(msg)
            pendingPrintCall = nil
            pendingPrintData = nil
            return
        }
        for service in services {
            peripheral.discoverCharacteristics(nil, for: service)
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard error == nil, let chars = service.characteristics else { return }
        let serviceUuid = service.uuid.uuidString.lowercased()
        let isPreferredService = Self.preferredServicePrefixes.contains { serviceUuid.contains($0) }

        for ch in chars where ch.properties.contains(.writeWithoutResponse) || ch.properties.contains(.write) {
            if isPreferredService || activeCharacteristic == nil {
                activeCharacteristic = ch
                if isPreferredService { break }
            }
        }

        guard let readyChar = activeCharacteristic else { return }

        if let connectCall = pendingConnectCall {
            pendingConnectCall = nil
            connectCall.resolve([
                "connected": true,
                "address": peripheral.identifier.uuidString,
                "name": peripheral.name ?? "BLE Printer"
            ])
        }

        if let data = pendingPrintData, let printCall = pendingPrintCall {
            pendingPrintData = nil
            pendingPrintCall = nil
            writeChunks(data, to: peripheral, characteristic: readyChar, call: printCall)
        }
    }

    private func writeChunks(_ data: Data, to peripheral: CBPeripheral, characteristic: CBCharacteristic, call: CAPPluginCall) {
        let writeType: CBCharacteristicWriteType = characteristic.properties.contains(.writeWithoutResponse)
            ? .withoutResponse
            : .withResponse
        let maxChunk = max(20, min(180, peripheral.maximumWriteValueLength(for: writeType)))

        var offset = 0
        var delay: TimeInterval = 0
        while offset < data.count {
            let end = min(data.count, offset + maxChunk)
            let chunk = data.subdata(in: offset..<end)
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                peripheral.writeValue(chunk, for: characteristic, type: writeType)
            }
            offset = end
            delay += 0.02
        }

        DispatchQueue.main.asyncAfter(deadline: .now() + delay + 0.05) {
            call.resolve(["printed": true, "bytes": data.count])
        }
    }
}
