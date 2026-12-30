import SwiftUI

struct RestaurantSettingsView: View {
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    @State private var shopName = ""
    @State private var gstNo = ""
    @State private var address = ""
    @State private var phone = ""
    @State private var email = ""
    @State private var footerMessage = ShopSettings.defaultFooterMessage
    @State private var selectedCurrency: CurrencyConfig = .inr
    @State private var taxPercentText = "5"
    @State private var whatsappPhoneId = ""
    @State private var whatsappTemplate = "bill_notification"
    @State private var customFields: [(id: UUID, key: String, value: String)] = []

    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let statusMessage {
                        Label(statusMessage, systemImage: "checkmark.circle.fill")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.green)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .cardSurface(padding: 14, cornerRadius: 16)
                    }
                    if let errorMessage {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.red)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .cardSurface(padding: 14, cornerRadius: 16)
                    }

                    if sizeClass == .regular {
                        HStack(alignment: .top, spacing: 14) {
                            VStack(spacing: 14) {
                                businessProfileCard
                                customFieldsCard
                            }
                            .frame(maxWidth: .infinity)

                            VStack(spacing: 14) {
                                currencyTaxCard
                                whatsappCard
                                saveButton
                            }
                            .frame(maxWidth: .infinity)
                        }
                    } else {
                        businessProfileCard
                        currencyTaxCard
                        whatsappCard
                        customFieldsCard
                        saveButton
                    }

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 12)
                .frame(minHeight: geo.size.height)
            }
            .scrollIndicators(.hidden)
            .scrollDismissesKeyboard(.interactively)
        }
        .digiScreenBackground(accent: accentColor)
        .navigationTitle("Restaurant Details")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            let s = settingsStore.settings
            shopName = s.shopName
            gstNo = s.gstNo
            address = s.address
            phone = s.phone
            email = s.email
            footerMessage = s.footerMessage
            selectedCurrency = s.currency
            taxPercentText = String(format: "%g", s.taxRate * 100)
            whatsappPhoneId = s.whatsappPhoneNumberId
            whatsappTemplate = s.whatsappTemplateName
            customFields = s.customFields.sorted { $0.key < $1.key }.map { (UUID(), $0.key, $0.value) }
        }
    }

    private var businessProfileCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("BUSINESS PROFILE")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            labeledField("Restaurant Name *") {
                TextField("Restaurant Name (Required)", text: $shopName)
            }
            labeledField("GST / Tax Number") {
                TextField("Optional GST / Tax ID", text: $gstNo)
            }
            labeledField("Address") {
                TextField("Optional Address", text: $address, axis: .vertical)
                    .lineLimit(2...4)
            }
            labeledField("Phone") {
                TextField("Optional Phone", text: $phone)
                    .keyboardType(.phonePad)
            }
            labeledField("Email") {
                TextField("Optional Email", text: $email)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
            }
            labeledField("Invoice Footer Message") {
                TextField("Thank you for dining with us! (leave blank to hide)", text: $footerMessage)
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var currencyTaxCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("CURRENCY & TAX")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            HStack {
                Text("Currency")
                    .font(.subheadline.weight(.medium))
                Spacer()
                Picker("Currency", selection: $selectedCurrency) {
                    ForEach(CurrencyConfig.allSupported, id: \.name) { cur in
                        Text("\(cur.name) (\(cur.symbol))").tag(cur)
                    }
                }
                .pickerStyle(.menu)
                .tint(accentColor)
                .padding(.horizontal, 10)
                .frame(minHeight: 40)
                .background(DigiPalette.mutedSurface(colorScheme))
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }

            Divider()

            HStack {
                Text("Tax Rate (%)")
                    .font(.subheadline.weight(.medium))
                Spacer()
                TextField("5", text: $taxPercentText)
                    .keyboardType(.decimalPad)
                    .multilineTextAlignment(.trailing)
                    .padding(.horizontal, 12)
                    .frame(width: 96, height: 42)
                    .background(DigiPalette.mutedSurface(colorScheme))
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var whatsappCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("WHATSAPP RECEIPTS")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            labeledField("WhatsApp Phone Number ID") {
                TextField("Phone Number ID", text: $whatsappPhoneId)
                    .keyboardType(.numberPad)
            }
            labeledField("Template Name") {
                TextField("bill_notification", text: $whatsappTemplate)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var customFieldsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("CUSTOM RECEIPT HEADER FIELDS")
                    .font(.caption.weight(.bold))
                    .tracking(0.8)
                    .foregroundStyle(.secondary)
                Spacer()
                Button {
                    customFields.append((UUID(), "", ""))
                } label: {
                    Label("Add", systemImage: "plus.circle.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(accentColor)
                        .frame(minHeight: 36)
                }
                .buttonStyle(.plain)
            }

            if customFields.isEmpty {
                Text("No custom header fields yet.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            } else {
                ForEach($customFields, id: \.id) { $pair in
                    HStack(spacing: 8) {
                        TextField("Label", text: $pair.key)
                            .padding(.horizontal, 10)
                            .frame(minHeight: 42)
                            .background(DigiPalette.mutedSurface(colorScheme))
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                        TextField("Value", text: $pair.value)
                            .padding(.horizontal, 10)
                            .frame(minHeight: 42)
                            .background(DigiPalette.mutedSurface(colorScheme))
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                        Button(role: .destructive) {
                            customFields.removeAll { $0.id == pair.id }
                        } label: {
                            Image(systemName: "trash")
                                .font(.caption.bold())
                                .foregroundStyle(.red)
                                .frame(width: 40, height: 42)
                                .background(Color.red.opacity(0.12))
                                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Delete header field")
                    }
                }
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var saveButton: some View {
        Button {
            Task { await save() }
        } label: {
            HStack(spacing: 8) {
                if isSaving { ProgressView().tint(.white) }
                Text(isSaving ? "Saving..." : "Save Restaurant Details")
                    .font(.headline)
            }
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(accentColor)
            .foregroundStyle(.white)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .shadow(color: accentColor.opacity(0.3), radius: 10, y: 4)
            .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(isSaving)
    }

    private func labeledField<Content: View>(_ label: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(label)
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
            content()
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .background(DigiPalette.mutedSurface(colorScheme))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
    }

    private func save() async {
        let cleanName = shopName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanName.isEmpty else {
            errorMessage = "Restaurant name is required."
            return
        }
        let cleanAddress = address.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanPhone = phone.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanGstNo = gstNo.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanFooter = footerMessage.trimmingCharacters(in: .whitespacesAndNewlines)
        let taxPct = max(0, Double(taxPercentText) ?? 0)
        let customDict = Dictionary(uniqueKeysWithValues: customFields.compactMap { pair -> (String, String)? in
            let k = pair.key.trimmingCharacters(in: .whitespacesAndNewlines)
            let v = pair.value.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !k.isEmpty, !v.isEmpty else { return nil }
            return (k, v)
        })

        isSaving = true
        statusMessage = nil
        errorMessage = nil
        defer { isSaving = false }

        do {
            try await settingsStore.updateShopProfile(
                shopName: cleanName,
                address: cleanAddress,
                phone: cleanPhone,
                email: cleanEmail,
                gstNo: cleanGstNo,
                currency: selectedCurrency,
                taxRateDecimal: taxPct / 100.0,
                whatsappPhoneNumberId: whatsappPhoneId.filter(\.isNumber),
                whatsappTemplateName: whatsappTemplate,
                customFields: customDict,
                footerMessage: cleanFooter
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
    @Environment(\.colorScheme) private var colorScheme

    @State private var config: PaymentMethodsConfig = .allEnabled
    @State private var errorMessage: String?

    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("ACCEPTED METHODS AT CHECKOUT")
                            .font(.caption.weight(.bold))
                            .tracking(0.8)
                            .foregroundStyle(.secondary)

                        Toggle(isOn: binding(for: \.cash)) {
                            Label("Cash", systemImage: "banknote")
                                .font(.subheadline.weight(.semibold))
                        }
                        .tint(accentColor)
                        .frame(minHeight: 44)

                        Divider()

                        Toggle(isOn: binding(for: \.upi)) {
                            Label("UPI / QR", systemImage: "iphone.gen3")
                                .font(.subheadline.weight(.semibold))
                        }
                        .tint(accentColor)
                        .frame(minHeight: 44)

                        Divider()

                        Toggle(isOn: binding(for: \.split)) {
                            Label("Split (Cash + UPI)", systemImage: "square.split.2x1")
                                .font(.subheadline.weight(.semibold))
                        }
                        .tint(accentColor)
                        .frame(minHeight: 44)
                    }
                    .cardSurface(padding: AppSpacing.md, cornerRadius: 20)

                    Text("At least one payment method must remain active.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 4)

                    if let errorMessage {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.red)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .cardSurface(padding: 14, cornerRadius: 16)
                    }

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 12)
                .frame(minHeight: geo.size.height)
            }
            .scrollIndicators(.hidden)
        }
        .digiScreenBackground(accent: accentColor)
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
                let activeCount = [updated.cash, updated.upi, updated.split].filter { $0 }.count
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
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    @State private var bluetooth = BluetoothPrinterService.shared
    @State private var isTesting = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let statusMessage {
                        Label(statusMessage, systemImage: "checkmark.circle.fill")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.green)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .cardSurface(padding: 14, cornerRadius: 16)
                    }
                    if let errorMessage {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.red)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .cardSurface(padding: 14, cornerRadius: 16)
                    }

                    if sizeClass == .regular {
                        HStack(alignment: .top, spacing: 14) {
                            VStack(spacing: 14) {
                                printMethodCard
                                if settingsStore.printerSettings.printMethod == .bluetooth {
                                    bluetoothCard
                                }
                            }
                            .frame(maxWidth: .infinity)

                            VStack(spacing: 14) {
                                receiptFormatCard
                                printerActionsCard
                            }
                            .frame(maxWidth: .infinity)
                        }
                    } else {
                        printMethodCard
                        if settingsStore.printerSettings.printMethod == .bluetooth {
                            bluetoothCard
                        }
                        receiptFormatCard
                        printerActionsCard
                    }

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 12)
                .frame(minHeight: geo.size.height)
            }
            .scrollIndicators(.hidden)
        }
        .digiScreenBackground(accent: accentColor)
        .navigationTitle("Printer Settings")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var printMethodCard: some View {
        @Bindable var store = settingsStore
        return VStack(alignment: .leading, spacing: 10) {
            Text("PRINT METHOD")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            HStack {
                Label("Method", systemImage: "printer.dotmatrix")
                    .font(.subheadline.weight(.medium))
                Spacer()
                Picker("Method", selection: $store.printerSettings.printMethod) {
                    ForEach(PrintMethod.allCases) { m in
                        Text(m.displayName).tag(m)
                    }
                }
                .pickerStyle(.menu)
                .tint(accentColor)
                .padding(.horizontal, 10)
                .frame(minHeight: 40)
                .background(DigiPalette.mutedSurface(colorScheme))
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                .onChange(of: store.printerSettings.printMethod) { _, _ in
                    settingsStore.savePrinterSettings()
                }
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var bluetoothCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("BLUETOOTH THERMAL PRINTER (BLE ESC/POS)")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            if let savedName = settingsStore.printerSettings.bluetoothDeviceName {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(savedName).font(.subheadline.weight(.bold))
                        Text(bluetooth.isConnected ? "Connected" : "Saved printer")
                            .font(.caption)
                            .foregroundStyle(bluetooth.isConnected ? .green : .secondary)
                    }
                    Spacer()
                    Button("Forget", role: .destructive) {
                        bluetooth.disconnect()
                        settingsStore.printerSettings.bluetoothDeviceAddress = nil
                        settingsStore.printerSettings.bluetoothDeviceName = nil
                        settingsStore.savePrinterSettings()
                    }
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 12)
                    .frame(minHeight: 36)
                    .background(Color.red.opacity(0.14))
                    .foregroundStyle(.red)
                    .clipShape(Capsule())
                    .buttonStyle(.plain)
                }
                Divider()
            }

            Button {
                Task { await scanPrinters() }
            } label: {
                HStack(spacing: 8) {
                    if bluetooth.isScanning { ProgressView() }
                    Label(bluetooth.isScanning ? "Scanning BLE Printers..." : "Detect Printers", systemImage: "dot.radiowaves.left.and.right")
                        .font(.subheadline.weight(.semibold))
                }
                .frame(maxWidth: .infinity, minHeight: 46)
                .background(accentColor.opacity(0.14))
                .foregroundStyle(accentColor)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(bluetooth.isScanning)

            ForEach(bluetooth.discoveredDevices) { device in
                Button {
                    Task { await connectPrinter(device) }
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(device.name).foregroundStyle(.primary).font(.subheadline.weight(.medium))
                            if device.isLikelyPrinter {
                                Text("Thermal Printer").font(.caption2).foregroundStyle(.green)
                            }
                        }
                        Spacer()
                        if settingsStore.printerSettings.bluetoothDeviceAddress == device.address {
                            Image(systemName: "checkmark.circle.fill").foregroundStyle(accentColor)
                        }
                    }
                    .padding(10)
                    .frame(minHeight: 44)
                    .background(DigiPalette.mutedSurface(colorScheme))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var receiptFormatCard: some View {
        @Bindable var store = settingsStore
        return VStack(alignment: .leading, spacing: 12) {
            Text("RECEIPT FORMAT")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            HStack {
                Text("Paper Size").font(.subheadline.weight(.medium))
                Spacer()
                Picker("Paper Size", selection: $store.printerSettings.paperSize) {
                    ForEach(PaperSize.allCases) { p in Text(p.displayName).tag(p) }
                }
                .pickerStyle(.menu)
                .tint(accentColor)
                .onChange(of: store.printerSettings.paperSize) { _, _ in settingsStore.savePrinterSettings() }
            }
            .frame(minHeight: 40)

            Divider()

            HStack {
                Text("Text Size").font(.subheadline.weight(.medium))
                Spacer()
                Picker("Text Size", selection: $store.printerSettings.textSize) {
                    ForEach(PrinterTextSize.allCases) { t in Text(t.displayName).tag(t) }
                }
                .pickerStyle(.menu)
                .tint(accentColor)
                .onChange(of: store.printerSettings.textSize) { _, _ in settingsStore.savePrinterSettings() }
            }
            .frame(minHeight: 40)

            Divider()

            HStack {
                Text("Copies").font(.subheadline.weight(.medium))
                Spacer()
                Picker("Copies", selection: $store.printerSettings.copies) {
                    ForEach(1...3, id: \.self) { n in Text("\(n)").tag(n) }
                }
                .pickerStyle(.segmented)
                .frame(width: 150)
                .onChange(of: store.printerSettings.copies) { _, _ in settingsStore.savePrinterSettings() }
            }
            .frame(minHeight: 40)

            Divider()

            Toggle("Auto-print on settle", isOn: $store.printerSettings.autoPrint)
                .font(.subheadline.weight(.medium))
                .tint(accentColor)
                .frame(minHeight: 44)
                .onChange(of: store.printerSettings.autoPrint) { _, _ in settingsStore.savePrinterSettings() }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var printerActionsCard: some View {
        HStack(spacing: 10) {
            Button(role: .destructive) {
                settingsStore.resetPrinterDefaults()
                statusMessage = "Printer settings reset to defaults."
            } label: {
                Text("Reset to Defaults")
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .padding(.horizontal, 10)
                    .frame(maxWidth: .infinity, minHeight: 50)
                    .background(Color.red.opacity(0.12))
                    .foregroundStyle(.red)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)

            Button {
                Task { await printTestReceipt() }
            } label: {
                HStack(spacing: 8) {
                    if isTesting { ProgressView().tint(.white) }
                    Label(isTesting ? "Printing..." : "Print Test", systemImage: "printer.fill")
                        .font(.subheadline.weight(.bold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                .padding(.horizontal, 10)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background(accentColor)
                .foregroundStyle(.white)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .shadow(color: accentColor.opacity(0.28), radius: 8, y: 3)
                .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(isTesting)
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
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
