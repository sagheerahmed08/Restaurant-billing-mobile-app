import SwiftUI

struct OrderDetailView: View {
    let invoiceNumber: String

    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.dismiss) private var dismiss

    @State private var order: Order?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var showEditSheet = false
    @State private var isPrinting = false
    @State private var isSharingWhatsApp = false
    @State private var whatsAppSuccessMessage: String?
    @State private var shareSheetText: String?
    @State private var showDeleteConfirm = false
    @State private var holdProgress: CGFloat = 0
    @State private var holdTimer: Timer?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        Group {
            if isLoading {
                VStack(spacing: 12) {
                    DigiSkeletonBox(height: 110, cornerRadius: 20)
                    DigiSkeletonBox(height: 90, cornerRadius: 20)
                    DigiSkeletonBox(height: 180, cornerRadius: 20)
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 12)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            } else if let order {
                GeometryReader { geo in
                    ScrollView {
                        VStack(spacing: 14) {
                            if sizeClass == .regular {
                                HStack(alignment: .top, spacing: 16) {
                                    VStack(spacing: 14) {
                                        summaryCard(order)
                                        customerCard(order)
                                        totalsCard(order)
                                        if order.status != "cancelled" {
                                            whatsAppShareButton(order)
                                        }
                                    }
                                    .frame(maxWidth: .infinity)

                                    VStack(spacing: 14) {
                                        itemsCard(order, twoColumns: (order.orderItems?.count ?? 0) > 1)
                                        if authStore.can(.invoiceDelete) && authStore.isOwner {
                                            deleteCard(order)
                                        }
                                    }
                                    .frame(maxWidth: .infinity)
                                }
                            } else {
                                summaryCard(order)
                                customerCard(order)
                                itemsCard(order, twoColumns: false)
                                totalsCard(order)
                                if order.status != "cancelled" {
                                    whatsAppShareButton(order)
                                }
                                if authStore.can(.invoiceDelete) && authStore.isOwner {
                                    deleteCard(order)
                                }
                            }

                            Spacer(minLength: 0)

                            PoweredByWatermark()
                                .padding(.bottom, AppSpacing.sm)
                        }
                        .padding(.horizontal, AppSpacing.md)
                        .padding(.top, 8)
                        .frame(width: geo.size.width)
                        .frame(minHeight: geo.size.height)
                    }
                    .scrollIndicators(.hidden)
                }
            } else {
                ContentUnavailableView(
                    "Invoice Not Found",
                    systemImage: "doc.questionmark",
                    description: Text(errorMessage ?? "Could not find invoice \(invoiceNumber).")
                )
            }
        }
        .digiScreenBackground(accent: accentColor)
        .navigationTitle(invoiceNumber)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let order {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if authStore.can(.invoiceEdit) {
                        Button {
                            showEditSheet = true
                        } label: {
                            Image(systemName: "pencil")
                                .frame(minWidth: 44, minHeight: 44)
                        }
                        .accessibilityLabel("Edit invoice")
                    }
                    Button {
                        Task { await shareWhatsApp(order) }
                    } label: {
                        if isSharingWhatsApp {
                            ProgressView()
                        } else {
                            Image(systemName: "message.fill")
                                .foregroundStyle(Color.green)
                                .frame(minWidth: 44, minHeight: 44)
                        }
                    }
                    .disabled(isSharingWhatsApp)
                    .accessibilityLabel("Share invoice on WhatsApp")

                    Button {
                        Task { await printOrder(order) }
                    } label: {
                        if isPrinting {
                            ProgressView()
                        } else {
                            Image(systemName: "printer")
                                .frame(minWidth: 44, minHeight: 44)
                        }
                    }
                    .disabled(isPrinting)
                    .accessibilityLabel("Print invoice")
                }
            }
        }
        .sheet(isPresented: $showEditSheet) {
            if let order {
                EditOrderSheet(order: order) {
                    Task { await fetchOrder() }
                }
            }
        }
        .sheet(isPresented: Binding(get: { shareSheetText != nil }, set: { if !$0 { shareSheetText = nil } })) {
            if let text = shareSheetText {
                ActivityShareSheet(items: [text])
            }
        }
        .alert("WhatsApp", isPresented: Binding(get: { whatsAppSuccessMessage != nil }, set: { if !$0 { whatsAppSuccessMessage = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(whatsAppSuccessMessage ?? "")
        }
        .confirmationDialog("Delete Invoice Permanently?", isPresented: $showDeleteConfirm, titleVisibility: .visible) {
            Button("Delete Invoice", role: .destructive) {
                if let order {
                    Task { await deleteInvoice(order) }
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Deleting \(invoiceNumber) removes it permanently and logs an audit entry.")
        }
        .task {
            await fetchOrder()
        }
        .onDisappear {
            cancelHoldTimer()
        }
    }

    private func summaryCard(_ order: Order) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(order.status == "cancelled" ? "Not Charged" : "Total Paid")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.secondary)
                    CountingMoneyText(target: order.totalAmount, currency: currency, appearDuration: 0.55)
                        .font(.system(size: 32, weight: .bold))
                        .strikethrough(order.status == "cancelled", color: .red)
                        .foregroundStyle(order.status == "cancelled" ? .secondary : .primary)
                }
                Spacer()
                StatusStageBadge(order: order)
            }

            Divider()

            Group {
                LabeledContent("Order Type", value: order.tableName?.nilIfEmpty ?? order.resolvedOrderType.displayName)
                LabeledContent("Date", value: Formatters.shortDateTime(from: order.closedAt ?? order.createdAt))
                if order.paymentBreakdown.isSplit {
                    LabeledContent("Payment", value: "Split (Cash + UPI)")
                    LabeledContent("Cash Paid", value: Formatters.formatMoney(order.paymentBreakdown.cashAmount, currency: currency))
                    LabeledContent("UPI Paid", value: Formatters.formatMoney(order.paymentBreakdown.upiAmount, currency: currency))
                } else if let pm = order.paymentMethod?.nilIfEmpty {
                    LabeledContent("Payment", value: pm.uppercased())
                }
            }
            .font(.subheadline)

            if order.isEditedAfterClose {
                Label("Edited \(Formatters.shortDateTime(from: order.updatedAt))", systemImage: "pencil.circle.fill")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.orange)
            }
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private func customerCard(_ order: Order) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Customer", systemImage: "person")
                .font(.caption.weight(.bold))
                .foregroundStyle(.secondary)

            if let customer = order.customer {
                NavigationLink {
                    CustomerDetailView(customerId: customer.id)
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(customer.name)
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(.primary)
                            Text(customer.phone)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .frame(minHeight: 36)
                }
                .buttonStyle(.plain)
            } else {
                LabeledContent("Guest", value: order.displayGuestName)
                    .font(.subheadline)
                if let ph = order.customerPhone?.nilIfEmpty {
                    LabeledContent("Phone", value: ph)
                        .font(.subheadline)
                }
            }
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private func itemsCard(_ order: Order, twoColumns: Bool) -> some View {
        let lines = order.orderItems ?? []
        let count = lines.reduce(0) { $0 + $1.quantity }
        let cols = twoColumns
            ? [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]
            : [GridItem(.flexible())]

        return VStack(alignment: .leading, spacing: 10) {
            Label("Items (\(count))", systemImage: "cart")
                .font(.caption.weight(.bold))
                .foregroundStyle(.secondary)

            LazyVGrid(columns: cols, spacing: 8) {
                ForEach(lines) { item in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.displayTitle)
                                .font(.subheadline.weight(.semibold))
                                .lineLimit(2)
                            Text("\(item.quantity) × \(Formatters.formatMoney(item.unitPrice, currency: currency))")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Text(Formatters.formatMoney(item.totalPrice, currency: currency))
                            .font(.subheadline.bold())
                            .monospacedDigit()
                    }
                    .padding(10)
                    .background(DigiPalette.mutedSurface(colorScheme))
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private func totalsCard(_ order: Order) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Group {
                LabeledContent("Subtotal", value: Formatters.formatMoney(order.subtotal ?? order.totalAmount, currency: currency))
                if let disc = order.discountAmount, disc > 0 {
                    LabeledContent("Discount", value: "-\(Formatters.formatMoney(disc, currency: currency))")
                        .foregroundStyle(.orange)
                }
                LabeledContent("Tax", value: Formatters.formatMoney(order.taxAmount ?? 0, currency: currency))
            }
            .font(.subheadline)

            Divider()

            LabeledContent("Grand Total", value: Formatters.formatMoney(order.totalAmount, currency: currency))
                .font(.headline.bold())
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private func whatsAppShareButton(_ order: Order) -> some View {
        Button {
            Task { await shareWhatsApp(order) }
        } label: {
            HStack(spacing: 8) {
                if isSharingWhatsApp { ProgressView().tint(.green) }
                Label("Share via WhatsApp", systemImage: "message.fill")
                    .font(.subheadline.weight(.semibold))
            }
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(Color.green.opacity(0.16))
            .foregroundStyle(Color.green)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Color.green.opacity(0.30), lineWidth: 1)
                    .allowsHitTesting(false)
            )
            .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(isSharingWhatsApp)
    }

    private func deleteCard(_ order: Order) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Spacer()
                Label(holdProgress > 0 ? "Keep Holding to Delete..." : "Hold 1.5s to Delete Invoice", systemImage: "trash")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.red)
                Spacer()
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background {
                ZStack(alignment: .leading) {
                    Color.red.opacity(0.10)
                    GeometryReader { geo in
                        Rectangle()
                            .fill(Color.red.opacity(0.28))
                            .frame(width: geo.size.width * holdProgress)
                    }
                }
                .allowsHitTesting(false)
            }
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Color.red.opacity(0.32), lineWidth: 1)
                    .allowsHitTesting(false)
            )
            .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .onLongPressGesture(minimumDuration: 1.5, pressing: { pressing in
                if pressing {
                    startHoldTimer()
                } else {
                    cancelHoldTimer()
                }
            }, perform: {
                cancelHoldTimer()
                Task { await deleteInvoice(order) }
            })
            .accessibilityAction(named: "Delete Invoice") {
                showDeleteConfirm = true
            }
            .onTapGesture {
                showDeleteConfirm = true
            }

            Text("Owner-only action. Hold for 1.5 seconds or tap for confirmation.")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    private func fetchOrder() async {
        isLoading = order == nil
        defer { isLoading = false }
        do {
            let rows: [Order] = try await SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: "*,customer:customers(*),order_items(*)"),
                    URLQueryItem(name: "invoice_number", value: "eq.\(invoiceNumber)"),
                    URLQueryItem(name: "limit", value: "1")
                ]
            )
            order = rows.first
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func shareWhatsApp(_ order: Order) async {
        isSharingWhatsApp = true
        defer { isSharingWhatsApp = false }
        do {
            let outcome = try await posStore.shareBillOnWhatsApp(order: order, shop: settingsStore.settings)
            switch outcome {
            case .sentCloudAPI:
                whatsAppSuccessMessage = "Bill sent to \(order.customerPhone ?? "customer") via WhatsApp."
                HapticService.notification(.success)
            case .openedWhatsApp:
                HapticService.notification(.success)
            case .needsSystemShare(let text):
                shareSheetText = text
                HapticService.selection()
            }
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }

    private func printOrder(_ order: Order) async {
        isPrinting = true
        defer { isPrinting = false }
        do {
            try await ReceiptPrinterCoordinator.printOrder(
                order,
                shop: settingsStore.settings,
                printer: settingsStore.printerSettings
            )
            HapticService.notification(.success)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }

    private func deleteInvoice(_ order: Order) async {
        do {
            try await SupabaseClient.shared.delete(
                table: "orders",
                query: [URLQueryItem(name: "id", value: "eq.\(order.id)")]
            )
            await posStore.refreshLiveOperationalData()
            HapticService.notification(.warning)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func startHoldTimer() {
        holdTimer?.invalidate()
        holdProgress = 0
        holdTimer = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { _ in
            Task { @MainActor in
                holdProgress = min(1, holdProgress + (0.05 / 1.5))
            }
        }
    }

    private func cancelHoldTimer() {
        holdTimer?.invalidate()
        holdTimer = nil
        holdProgress = 0
    }
}

struct EditOrderSheet: View {
    let order: Order
    let onSaved: () -> Void

    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.dismiss) private var dismiss

    @State private var customerName: String
    @State private var customerPhone: String
    @State private var items: [CartItem]
    @State private var discountType: DiscountType
    @State private var discountValueText: String
    @State private var paymentMethod: PaymentMethod
    @State private var splitCashText: String
    @State private var splitUpiText: String
    @State private var showAddItemPicker = false
    @State private var isSaving = false
    @State private var errorMessage: String?

    init(order: Order, onSaved: @escaping () -> Void) {
        self.order = order
        self.onSaved = onSaved
        _customerName = State(initialValue: order.customerName ?? "")
        _customerPhone = State(initialValue: order.customerPhone ?? "")
        _items = State(initialValue: (order.orderItems ?? []).map {
            CartItem(
                menuItemId: $0.menuItemId ?? $0.id,
                itemName: $0.itemName,
                variantName: $0.variantName,
                unitPrice: $0.unitPrice,
                quantity: $0.quantity
            )
        })
        _discountType = State(initialValue: DiscountType(rawValue: order.discountType ?? "flat") ?? .flat)
        let dv = order.discountValue ?? 0
        _discountValueText = State(initialValue: dv > 0 ? String(format: "%.2f", dv) : "")
        let pb = order.paymentBreakdown
        let posix = Locale(identifier: "en_US_POSIX")
        _paymentMethod = State(initialValue: pb.isSplit ? .split : (PaymentMethod(rawValue: pb.primaryMethod) ?? .cash))
        _splitCashText = State(initialValue: pb.isSplit ? String(format: "%.2f", locale: posix, pb.cashAmount) : "")
        _splitUpiText = State(initialValue: pb.isSplit ? String(format: "%.2f", locale: posix, pb.upiAmount) : "")
    }

    private var currency: CurrencyConfig { settingsStore.settings.currency }

    private var totals: ComputedOrderTotals {
        Formatters.computeOrderTotals(
            itemTotals: items.map(\.totalPrice),
            discountType: discountType,
            discountValue: Double(discountValueText) ?? 0,
            taxRate: settingsStore.settings.taxRate
        )
    }

    private var selectablePaymentMethods: [PaymentMethod] {
        var set = settingsStore.settings.paymentMethods.enabledMethods
        let resolved: PaymentMethod? = order.paymentBreakdown.isSplit ? .split : PaymentMethod(rawValue: order.paymentBreakdown.primaryMethod)
        if let orig = resolved, !set.contains(orig) {
            set.append(orig)
        }
        return set
    }

    private var editSplitValid: Bool {
        guard paymentMethod == .split else { return true }
        let c = Formatters.roundMoney(Double(splitCashText) ?? -1)
        let u = Formatters.roundMoney(Double(splitUpiText) ?? -1)
        let total = Formatters.roundMoney(totals.totalAmount)
        return c > 0 && u > 0 && total > 0 && abs((c + u) - total) <= 0.01
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Customer") {
                    TextField("Name", text: $customerName)
                    TextField("Phone", text: $customerPhone)
                        .keyboardType(.phonePad)
                }

                Section {
                    ForEach(items) { item in
                        HStack {
                            VStack(alignment: .leading) {
                                Text(item.itemName).font(.subheadline.weight(.medium))
                                if let v = item.variantName { Text(v).font(.caption).foregroundStyle(.secondary) }
                            }
                            Spacer()
                            HStack(spacing: 8) {
                                Button {
                                    adjust(item.id, -1)
                                } label: {
                                    Image(systemName: item.quantity <= 1 ? "trash" : "minus.circle")
                                }
                                .tint(item.quantity <= 1 ? .red : .accentColor)
                                Text("\(item.quantity)").monospacedDigit()
                                Button {
                                    adjust(item.id, 1)
                                } label: {
                                    Image(systemName: "plus.circle.fill")
                                }
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    DisclosureGroup("Add Menu Item", isExpanded: $showAddItemPicker) {
                        ForEach(posStore.menuItems.filter(\.isAvailable)) { menuItem in
                            let variants = menuItem.sortedVariants
                            if variants.isEmpty {
                                Button {
                                    addItem(menuItem, variant: nil)
                                } label: {
                                    HStack {
                                        Text(menuItem.name)
                                        Spacer()
                                        Text(Formatters.formatMoney(menuItem.price, currency: currency))
                                            .foregroundStyle(.secondary)
                                    }
                                }
                            } else {
                                ForEach(variants) { variant in
                                    Button {
                                        addItem(menuItem, variant: variant)
                                    } label: {
                                        HStack {
                                            Text("\(menuItem.name) (\(variant.name))")
                                            Spacer()
                                            Text(Formatters.formatMoney(variant.price, currency: currency))
                                                .foregroundStyle(.secondary)
                                        }
                                    }
                                }
                            }
                        }
                    }
                } header: {
                    Text("Order Items")
                }

                Section("Payment & Discount") {
                    Picker("Payment Method", selection: $paymentMethod) {
                        ForEach(selectablePaymentMethods) { m in
                            Text(m.displayName).tag(m)
                        }
                    }
                    if paymentMethod == .split {
                        HStack {
                            Text("Cash (\(currency.symbol))")
                            Spacer()
                            TextField("0.00", text: $splitCashText)
                                .keyboardType(.decimalPad)
                                .multilineTextAlignment(.trailing)
                        }
                        HStack {
                            Text("UPI (\(currency.symbol))")
                            Spacer()
                            TextField("0.00", text: $splitUpiText)
                                .keyboardType(.decimalPad)
                                .multilineTextAlignment(.trailing)
                        }
                        if !editSplitValid {
                            Text("Cash and UPI must both be > 0 and equal \(Formatters.formatMoney(totals.totalAmount, currency: currency)).")
                                .font(.caption)
                                .foregroundStyle(.red)
                        }
                    }
                    HStack {
                        Picker("Discount", selection: $discountType) {
                            Text(currency.symbol).tag(DiscountType.flat)
                            Text("%").tag(DiscountType.percent)
                        }
                        .pickerStyle(.segmented)
                        .frame(width: 110)
                        Spacer()
                        TextField("0", text: $discountValueText)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    LabeledContent("New Total", value: Formatters.formatMoney(totals.totalAmount, currency: currency))
                        .font(.headline)
                }

                if let errorMessage {
                    Section {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("Edit \(order.invoiceNumber ?? "Invoice")")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task { await save() }
                    }
                    .disabled(items.isEmpty || isSaving || !editSplitValid)
                }
            }
        }
    }

    private func adjust(_ id: String, _ delta: Int) {
        guard let idx = items.firstIndex(where: { $0.id == id }) else { return }
        let next = items[idx].quantity + delta
        if next <= 0 { items.remove(at: idx) } else { items[idx].quantity = next }
    }

    private func addItem(_ menu: MenuItem, variant: MenuItemVariant? = nil) {
        let key = "\(menu.id)__\(variant?.name ?? "")"
        if let idx = items.firstIndex(where: { $0.id == key }) {
            items[idx].quantity += 1
        } else {
            items.append(CartItem(menuItemId: menu.id, itemName: menu.name, variantName: variant?.name, unitPrice: variant?.price ?? menu.price, quantity: 1))
        }
    }

    private func save() async {
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }

        do {
            let customerId = try await posStore.upsertCustomerIfNeeded(name: customerName, phone: customerPhone)
            let pItems: [[String: Any]] = items.map {
                [
                    "menu_item_id": $0.menuItemId,
                    "item_name": $0.itemName,
                    "variant_name": $0.variantName as Any? ?? NSNull(),
                    "unit_price": $0.unitPrice,
                    "quantity": $0.quantity,
                    "total_price": $0.totalPrice
                ]
            }
            let discVal = Double(discountValueText) ?? 0
            let pmString: String
            let recValue: Any
            if paymentMethod == .split {
                let c = Formatters.roundMoney(Double(splitCashText) ?? 0)
                let u = Formatters.roundMoney(Double(splitUpiText) ?? 0)
                pmString = PaymentMethod.formatSplit(cash: c, upi: u)
                recValue = c
            } else {
                pmString = paymentMethod.rawValue
                recValue = paymentMethod == .cash ? (order.amountReceived ?? totals.totalAmount) : NSNull()
            }
            let params: [String: Any] = [
                "p_order_id": order.id,
                "p_customer_id": customerId as Any? ?? NSNull(),
                "p_customer_name": customerName.nilIfEmpty as Any? ?? NSNull(),
                "p_customer_phone": customerPhone.nilIfEmpty as Any? ?? NSNull(),
                "p_table_name": order.tableName ?? order.resolvedOrderType.displayName,
                "p_payment_method": pmString,
                "p_discount_type": discountType.rawValue,
                "p_discount_value": discVal,
                "p_subtotal": totals.subtotal,
                "p_discount_amount": totals.discountAmount,
                "p_tax_amount": totals.taxAmount,
                "p_total_amount": totals.totalAmount,
                "p_amount_received": recValue,
                "p_items": pItems
            ]
            let _: EmptyJSON = try await SupabaseClient.shared.rpc(name: "update_settled_invoice", params: params)
            await posStore.refreshLiveOperationalData()
            HapticService.notification(.success)
            onSaved()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }
}
