import Foundation
import CoreBluetooth

@MainActor
@Observable
final class BluetoothPrinterService: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    static let shared = BluetoothPrinterService()

    var isScanning = false
    var isConnected = false
    var connectedAddress: String?
    var connectedName: String?
    var discoveredDevices: [DiscoveredPrinter] = []
    var lastError: String?

    private static let preferredServicePrefixes = ["18f0", "ff00", "49535343", "e7810a71"]

    private var centralManager: CBCentralManager?
    private var peripherals: [String: CBPeripheral] = [:]
    private var activePeripheral: CBPeripheral?
    private var activeCharacteristic: CBCharacteristic?

    private var scanTimer: Timer?
    private var connectTimeoutTimer: Timer?
    private var scanContinuation: CheckedContinuation<[DiscoveredPrinter], Error>?
    private var connectContinuation: CheckedContinuation<Void, Error>?
    private var printContinuation: CheckedContinuation<Void, Error>?
    private var pendingPrintData: Data?

    private override init() {
        super.init()
    }

    private func ensureCentral() -> CBCentralManager {
        if let centralManager { return centralManager }
        let central = CBCentralManager(delegate: self, queue: .main)
        centralManager = central
        return central
    }

    func refreshStatus() {
        let central = ensureCentral()
        if central.state != .poweredOn {
            isConnected = false
        }
    }

    func scanDevices() async throws -> [DiscoveredPrinter] {
        let central = ensureCentral()
        if central.state == .unauthorized {
            throw PrinterError.message("Bluetooth permission is denied. Enable Bluetooth access in iPhone Settings → digidine.")
        }
        if central.state == .unsupported {
            throw PrinterError.message("Bluetooth Low Energy is not supported on this device.")
        }

        scanTimer?.invalidate()
        peripherals.removeAll()
        discoveredDevices = []
        lastError = nil

        return try await withCheckedThrowingContinuation { continuation in
            if let old = scanContinuation {
                old.resume(throwing: PrinterError.message("Scan replaced by a newer scan."))
            }
            scanContinuation = continuation
            if central.state == .poweredOn {
                beginBleScan()
            } else {
                scanTimer = Timer.scheduledTimer(withTimeInterval: 3.5, repeats: false) { [weak self] _ in
                    Task { @MainActor [weak self] in
                        guard let self, let cont = self.scanContinuation else { return }
                        self.scanContinuation = nil
                        cont.resume(throwing: PrinterError.message("Bluetooth is turned off. Enable Bluetooth in Control Center or Settings."))
                    }
                }
            }
        }
    }

    func connect(address: String) async throws {
        let central = ensureCentral()
        guard central.state == .poweredOn else {
            throw PrinterError.message("Bluetooth is turned off.")
        }
        guard let uuid = UUID(uuidString: address) else {
            throw PrinterError.message("Invalid iOS BLE device identifier. Tap Detect Printers again.")
        }
        let target = peripherals[address] ?? central.retrievePeripherals(withIdentifiers: [uuid]).first
        guard let peripheral = target else {
            throw PrinterError.message("Printer not found nearby. Power on your BLE printer and tap Detect Printers.")
        }
        if activePeripheral?.identifier == peripheral.identifier,
           activePeripheral?.state == .connected,
           activeCharacteristic != nil {
            isConnected = true
            connectedAddress = peripheral.identifier.uuidString
            connectedName = peripheral.name ?? "BLE Printer"
            return
        }

        return try await withCheckedThrowingContinuation { continuation in
            if let old = connectContinuation {
                old.resume(throwing: PrinterError.message("Replaced by a new connection request."))
            }
            connectContinuation = continuation
            activePeripheral = peripheral
            activeCharacteristic = nil
            peripheral.delegate = self
            startConnectTimeout(for: peripheral)
            central.connect(peripheral, options: nil)
        }
    }

    private func startConnectTimeout(for peripheral: CBPeripheral) {
        connectTimeoutTimer?.invalidate()
        connectTimeoutTimer = Timer.scheduledTimer(withTimeInterval: 10.0, repeats: false) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self else { return }
                self.connectTimeoutTimer = nil
                guard self.connectContinuation != nil || self.printContinuation != nil else { return }
                self.centralManager?.cancelPeripheralConnection(peripheral)
                let err = PrinterError.message("Bluetooth printer connection timed out. Check printer power and range.")
                self.connectContinuation?.resume(throwing: err)
                self.connectContinuation = nil
                self.printContinuation?.resume(throwing: err)
                self.printContinuation = nil
                self.pendingPrintData = nil
            }
        }
    }

    func disconnect() {
        if let peripheral = activePeripheral {
            centralManager?.cancelPeripheralConnection(peripheral)
        }
        activePeripheral = nil
        activeCharacteristic = nil
        isConnected = false
        connectedAddress = nil
        connectedName = nil
    }

    func printData(_ data: Data, address: String) async throws {
        guard !data.isEmpty else {
            throw PrinterError.message("Empty print payload.")
        }
        let central = ensureCentral()
        guard central.state == .poweredOn else {
            throw PrinterError.message("Bluetooth is turned off.")
        }

        if let peripheral = activePeripheral,
           peripheral.identifier.uuidString == address,
           peripheral.state == .connected,
           let ch = activeCharacteristic {
            try await writeChunks(data, to: peripheral, characteristic: ch)
            return
        }

        guard let uuid = UUID(uuidString: address),
              let peripheral = peripherals[address] ?? central.retrievePeripherals(withIdentifiers: [uuid]).first else {
            throw PrinterError.message("Printer not reachable. Open Printer Settings and tap Detect Printers.")
        }

        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            if let old = printContinuation {
                old.resume(throwing: PrinterError.message("Superseded by a new print request."))
            }
            pendingPrintData = data
            printContinuation = continuation
            activePeripheral = peripheral
            activeCharacteristic = nil
            peripheral.delegate = self
            startConnectTimeout(for: peripheral)
            central.connect(peripheral, options: nil)
        }
    }

    private func beginBleScan() {
        isScanning = true
        centralManager?.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        scanTimer?.invalidate()
        scanTimer = Timer.scheduledTimer(withTimeInterval: 4.0, repeats: false) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self else { return }
                self.centralManager?.stopScan()
                self.isScanning = false
                if let cont = self.scanContinuation {
                    self.scanContinuation = nil
                    cont.resume(returning: self.discoveredDevices)
                }
            }
        }
    }

    private func writeChunks(_ data: Data, to peripheral: CBPeripheral, characteristic: CBCharacteristic) async throws {
        let writeType: CBCharacteristicWriteType = characteristic.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        let maxChunk = max(20, min(180, peripheral.maximumWriteValueLength(for: writeType)))
        var offset = 0
        while offset < data.count {
            let end = min(data.count, offset + maxChunk)
            let chunk = data.subdata(in: offset..<end)
            peripheral.writeValue(chunk, for: characteristic, type: writeType)
            offset = end
            try? await Task.sleep(nanoseconds: 20_000_000)
        }
        try? await Task.sleep(nanoseconds: 60_000_000)
    }

    // MARK: - CBCentralManagerDelegate

    nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) {
        Task { @MainActor in
            if central.state == .poweredOn, scanContinuation != nil {
                beginBleScan()
            } else if central.state == .unauthorized || central.state == .unsupported {
                isScanning = false
                scanTimer?.invalidate()
                if let cont = scanContinuation {
                    scanContinuation = nil
                    cont.resume(throwing: PrinterError.message("Bluetooth unavailable or permission denied."))
                }
            }
        }
    }

    nonisolated func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        let id = peripheral.identifier.uuidString
        let advName = advertisementData[CBAdvertisementDataLocalNameKey] as? String
        guard let name = peripheral.name ?? advName, !name.isEmpty else { return }
        Task { @MainActor in
            peripherals[id] = peripheral
            let lower = name.lowercased()
            let likely = lower.contains("print") || lower.contains("pos") || lower.contains("tm-")
                || lower.contains("xp-") || lower.contains("bt") || lower.contains("rp")
                || lower.contains("mtp") || lower.contains("epson") || lower.contains("star")
            if !discoveredDevices.contains(where: { $0.address == id }) {
                discoveredDevices.append(DiscoveredPrinter(address: id, name: name, isLikelyPrinter: likely))
            }
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.discoverServices(nil)
    }

    nonisolated func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        let msg = error?.localizedDescription ?? "Failed to connect to BLE printer."
        Task { @MainActor in
            connectTimeoutTimer?.invalidate()
            connectTimeoutTimer = nil
            isConnected = false
            connectContinuation?.resume(throwing: PrinterError.message(msg))
            connectContinuation = nil
            printContinuation?.resume(throwing: PrinterError.message(msg))
            printContinuation = nil
            pendingPrintData = nil
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        Task { @MainActor in
            if activePeripheral?.identifier == peripheral.identifier {
                activeCharacteristic = nil
                isConnected = false
            }
        }
    }

    // MARK: - CBPeripheralDelegate

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let error {
            Task { @MainActor in
                connectContinuation?.resume(throwing: error)
                connectContinuation = nil
                printContinuation?.resume(throwing: error)
                printContinuation = nil
                pendingPrintData = nil
            }
            return
        }
        guard let services = peripheral.services, !services.isEmpty else {
            let err = PrinterError.message("No BLE services found on printer.")
            Task { @MainActor in
                connectContinuation?.resume(throwing: err)
                connectContinuation = nil
                printContinuation?.resume(throwing: err)
                printContinuation = nil
                pendingPrintData = nil
            }
            return
        }
        for service in services {
            peripheral.discoverCharacteristics(nil, for: service)
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard error == nil, let chars = service.characteristics else { return }
        let serviceUuid = service.uuid.uuidString.lowercased()
        let isPreferred = Self.preferredServicePrefixes.contains { serviceUuid.contains($0) }

        Task { @MainActor in
            for ch in chars where ch.properties.contains(.writeWithoutResponse) || ch.properties.contains(.write) {
                if isPreferred || activeCharacteristic == nil {
                    activeCharacteristic = ch
                    if isPreferred { break }
                }
            }

            guard let readyChar = activeCharacteristic else { return }
            connectTimeoutTimer?.invalidate()
            connectTimeoutTimer = nil
            isConnected = true
            connectedAddress = peripheral.identifier.uuidString
            connectedName = peripheral.name ?? "BLE Printer"

            if let cont = connectContinuation {
                connectContinuation = nil
                cont.resume()
            }

            if let data = pendingPrintData, let pCont = printContinuation {
                pendingPrintData = nil
                printContinuation = nil
                do {
                    try await writeChunks(data, to: peripheral, characteristic: readyChar)
                    pCont.resume()
                } catch {
                    pCont.resume(throwing: error)
                }
            }
        }
    }
}

enum PrinterError: LocalizedError {
    case message(String)
    var errorDescription: String? {
        if case .message(let m) = self { return m }
        return nil
    }
}
