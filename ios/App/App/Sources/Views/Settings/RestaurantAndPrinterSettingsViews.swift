import SwiftUI

struct RestaurantSettingsView: View {
    @Environment(ShopSettingsStore.self) private var settingsStore

    @State private var shopName = ""
    @State private var gstNo = ""
    @State private var address = ""
    @State private var phone = ""
    @State private var email = ""
    @State private var selectedCurrency: CurrencyConfig = .inr
    @State private var taxPercentText = "5"
    @State private var whatsappPhoneId = ""
    @State private var whatsappTemplate = "bill_notification"
    @State private var customFields: [(id: UUID, key: String, value: String)] = []

    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        Form {
            Section("Business Profile") {
                TextField("Restaurant Name", text: $shopName)
                TextField("GST / Tax Number", text: $gstNo)
                TextField("Address", text: $address, axis: .vertical).lineLimit(2...4)
                TextField("Phone", text: $phone).keyboardType(.phonePad)
                TextField("Email", text: $email).keyboardType(.emailAddress).textInputAutocapitalization(.never)
            }

            Section("Currency & Tax") {
                Picker("Currency", selection: $selectedCurrency) {
                    ForEach(CurrencyConfig.allSupported, id: \.name) { cur in
                        Text("\(cur.name) (\(cur.symbol))").tag(cur)
                    }
                }
                HStack {
                    Text("Tax Rate (%)")
                    Spacer()
                    TextField("5", text: $taxPercentText)
                        .keyboardType(.decimalPad)
                        .multilineTextAlignment(.trailing)
                        .frame(width: 80)
                }
            }

            Section("WhatsApp Receipts") {
                TextField("WhatsApp Phone Number ID", text: $whatsappPhoneId)
                    .keyboardType(.numberPad)
                TextField("Template Name", text: $whatsappTemplate)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }

            Section("Custom Receipt Header Fields") {
                ForEach($customFields, id: \.id) { $pair in
                    HStack {
                        TextField("Label", text: $pair.key)
                        TextField("Value", text: $pair.value)
                            .multilineTextAlignment(.trailing)
                    }
                }
                .onDelete { idx in
                    customFields.remove(atOffsets: idx)
                }

                Button {
                    customFields.append((UUID(), "", ""))
                } label: {
                    Label("Add Header Field", systemImage: "plus.circle")
                }
            }

            if let statusMessage {
                Section {
                    Label(statusMessage, systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                }
            }
            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
                }
            }

            Section {
                Button {
                    Task { await save() }
                } label: {
                    HStack {
                        Spacer()
                        if isSaving { ProgressView() } else { Text("Save Restaurant Details").font(.headline) }
                        Spacer()
                    }
                }
                .disabled(isSaving)
            }
        }
        .navigationTitle("Restaurant Details")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            let s = settingsStore.settings
            shopName = s.shopName
            gstNo = s.gstNo
            address = s.address
            phone = s.phone
            email = s.email
            selectedCurrency = s.currency
            taxPercentText = String(format: "%g", s.taxRate * 100)
            whatsappPhoneId = s.whatsappPhoneNumberId
            whatsappTemplate = s.whatsappTemplateName
            customFields = s.customFields.sorted { $0.key < $1.key }.map { (UUID(), $0.key, $0.value) }
        }
    }

    private func save() async {
        let cleanName = shopName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanName.isEmpty else {
            errorMessage = "Restaurant name is required."
            return
        }
        let taxPct = max(0, Double(taxPercentText) ?? 0)
        let customDict = Dictionary(uniqueKeysWithValues: customFields.compactMap { pair -> (String, String)? in
            let k = pair.key.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !k.isEmpty else { return nil }
            return (k, pair.value.trimmingCharacters(in: .whitespacesAndNewlines))
        })

        isSaving = true
        statusMessage = nil
        errorMessage = nil
        defer { isSaving = false }

        do {
            try await settingsStore.updateShopProfile(
                shopName: cleanName,
                address: address,
                phone: phone,
                email: email,
                gstNo: gstNo,
                currency: selectedCurrency,
                taxRateDecimal: taxPct / 100.0,
                whatsappPhoneNumberId: whatsappPhoneId.filter(\.isNumber),
                whatsappTemplateName: whatsappTemplate,
                customFields: customDict
            )
            statusMessage = "Restaurant settings saved."
            HapticService.notification(.success)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }
}

struct PaymentMethodSettingsView: View {
    @Environment(ShopSettingsStore.self) private var settingsStore

    @State private var config: PaymentMethodsConfig = .allEnabled
    @State private var errorMessage: String?

    var body: some View {
        Form {
            Section {
                Toggle(isOn: binding(for: \.cash)) {
                    Label("Cash", systemImage: "banknote")
                }
                Toggle(isOn: binding(for: \.upi)) {
                    Label("UPI / QR", systemImage: "iphone.gen3")
                }
                Toggle(isOn: binding(for: \.card)) {
                    Label("Card", systemImage: "creditcard")
                }
            } header: {
                Text("Accepted Methods at Checkout")
            } footer: {
                Text("At least one payment method must remain active.")
            }

            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Payment Methods")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            config = settingsStore.settings.paymentMethods
        }
    }

    private func binding(for keyPath: WritableKeyPath<PaymentMethodsConfig, Bool>) -> Binding<Bool> {
        Binding(
            get: { config[keyPath: keyPath] },
            set: { next in
                var updated = config
                updated[keyPath: keyPath] = next
                let activeCount = [updated.cash, updated.upi, updated.card].filter { $0 }.count
                guard activeCount >= 1 else {
                    errorMessage = "Keep at least one payment method enabled."
                    HapticService.notification(.warning)
                    return
                }
                errorMessage = nil
                config = updated
                Task {
                    try? await settingsStore.updatePaymentMethods(updated)
                }
            }
        )
    }
}

struct PrinterSettingsView: View {
    @Environment(ShopSettingsStore.self) private var settingsStore

    @State private var bluetooth = BluetoothPrinterService.shared
    @State private var isTesting = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        @Bindable var store = settingsStore

        Form {
            Section("Print Method") {
                Picker("Method", selection: $store.printerSettings.printMethod) {
                    ForEach(PrintMethod.allCases) { m in
                        Text(m.displayName).tag(m)
                    }
                }
                .onChange(of: store.printerSettings.printMethod) { _, _ in
                    settingsStore.savePrinterSettings()
                }
            }

            if store.printerSettings.printMethod == .bluetooth {
                Section("Bluetooth Thermal Printer (BLE ESC/POS)") {
                    if let savedName = store.printerSettings.bluetoothDeviceName {
                        HStack {
                            VStack(alignment: .leading) {
                                Text(savedName).font(.headline)
                                Text(bluetooth.isConnected ? "Connected" : "Saved printer")
                                    .font(.caption)
                                    .foregroundStyle(bluetooth.isConnected ? .green : .secondary)
                            }
                            Spacer()
                            Button("Forget", role: .destructive) {
                                bluetooth.disconnect()
                                store.printerSettings.bluetoothDeviceAddress = nil
                                store.printerSettings.bluetoothDeviceName = nil
                                store.savePrinterSettings()
                            }
                        }
                    }

                    Button {
                        Task { await scanPrinters() }
                    } label: {
                        HStack {
                            if bluetooth.isScanning { ProgressView() }
                            Text(bluetooth.isScanning ? "Scanning BLE Printers..." : "Detect Printers")
                        }
                    }
                    .disabled(bluetooth.isScanning)

                    ForEach(bluetooth.discoveredDevices) { device in
                        Button {
                            Task { await connectPrinter(device) }
                        } label: {
                            HStack {
                                VStack(alignment: .leading) {
                                    Text(device.name).foregroundStyle(.primary)
                                    if device.isLikelyPrinter {
                                        Text("Thermal Printer").font(.caption2).foregroundStyle(.green)
                                    }
                                }
                                Spacer()
                                if store.printerSettings.bluetoothDeviceAddress == device.address {
                                    Image(systemName: "checkmark").foregroundStyle(Color.accentColor)
                                }
                            }
                        }
                    }
                }
            }

            Section("Receipt Format") {
                Picker("Paper Size", selection: $store.printerSettings.paperSize) {
                    ForEach(PaperSize.allCases) { p in Text(p.displayName).tag(p) }
                }
                .onChange(of: store.printerSettings.paperSize) { _, _ in settingsStore.savePrinterSettings() }

                Picker("Text Size", selection: $store.printerSettings.textSize) {
                    ForEach(PrinterTextSize.allCases) { t in Text(t.displayName).tag(t) }
                }
                .onChange(of: store.printerSettings.textSize) { _, _ in settingsStore.savePrinterSettings() }

                Picker("Copies", selection: $store.printerSettings.copies) {
                    ForEach(1...3, id: \.self) { n in Text("\(n)").tag(n) }
                }
                .onChange(of: store.printerSettings.copies) { _, _ in settingsStore.savePrinterSettings() }

                Toggle("Auto-print on settle", isOn: $store.printerSettings.autoPrint)
                    .onChange(of: store.printerSettings.autoPrint) { _, _ in settingsStore.savePrinterSettings() }
            }

            Section {
                Button {
                    Task { await printTestReceipt() }
                } label: {
                    HStack {
                        if isTesting { ProgressView() }
                        Label("Print Test Receipt", systemImage: "printer")
                    }
                }
                .disabled(isTesting)

                Button("Reset to Defaults", role: .destructive) {
                    settingsStore.resetPrinterDefaults()
                    statusMessage = "Printer settings reset to defaults."
                }
            }

            if let statusMessage {
                Section {
                    Label(statusMessage, systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                }
            }
            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Printer Settings")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func scanPrinters() async {
        errorMessage = nil
        do {
            _ = try await bluetooth.scanDevices()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func connectPrinter(_ device: DiscoveredPrinter) async {
        errorMessage = nil
        do {
            try await bluetooth.connect(address: device.address)
            settingsStore.printerSettings.bluetoothDeviceAddress = device.address
            settingsStore.printerSettings.bluetoothDeviceName = device.name
            settingsStore.savePrinterSettings()
            statusMessage = "Connected to \(device.name)."
            HapticService.notification(.success)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }

    private func printTestReceipt() async {
        isTesting = true
        statusMessage = nil
        errorMessage = nil
        defer { isTesting = false }
        do {
            let sample = ESCPOSBuilder.testOrder(shop: settingsStore.settings)
            try await ReceiptPrinterCoordinator.printOrder(
                sample,
                shop: settingsStore.settings,
                printer: settingsStore.printerSettings
            )
            statusMessage = "Test receipt sent."
            HapticService.notification(.success)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }
}
