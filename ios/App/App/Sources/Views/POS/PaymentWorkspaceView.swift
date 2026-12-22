import SwiftUI

struct PaymentWorkspaceView: View {
    let orderType: OrderType
    let queuedOrderId: String?
    @Binding var cart: [CartItem]
    @Binding var customerName: String
    @Binding var customerPhone: String
    @Binding var discountType: DiscountType
    @Binding var discountValueString: String
    let onBack: () -> Void
    let onCompleted: (Order) -> Void

    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore

    @State private var selectedMethod: PaymentMethod = .cash
    @State private var cashReceivedText = ""
    @State private var showItems = false
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var taxRate: Double { settingsStore.settings.taxRate }
    private var enabledMethods: [PaymentMethod] { settingsStore.settings.paymentMethods.enabledMethods }

    private var totals: ComputedOrderTotals {
        Formatters.computeOrderTotals(
            itemTotals: cart.map(\.totalPrice),
            discountType: discountType,
            discountValue: Double(discountValueString) ?? 0,
            taxRate: taxRate
        )
    }

    private var parsedCashTendered: Double? {
        let trimmed = cashReceivedText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, let val = Double(trimmed) else { return nil }
        return val
    }

    private var cashDelta: Double? {
        guard selectedMethod == .cash, let tendered = parsedCashTendered else { return nil }
        return Formatters.roundMoney(tendered - totals.totalAmount)
    }

    var body: some View {
        Form {
            // Customer Section
            Section("Customer (Optional)") {
                TextField("Guest name", text: $customerName)
                    .textContentType(.name)
                TextField("WhatsApp / Phone number", text: $customerPhone)
                    .keyboardType(.phonePad)
                    .textContentType(.telephoneNumber)
            }

            // Discount & Totals
            Section("Bill Summary") {
                DisclosureGroup("Items (\(cart.reduce(0) { $0 + $1.quantity }))", isExpanded: $showItems) {
                    ForEach(cart) { item in
                        HStack {
                            Text("\(item.quantity)x \(item.itemName)\(item.variantName.map { " (\($0))" } ?? "")")
                                .font(.subheadline)
                            Spacer()
                            Text(Formatters.formatMoney(item.totalPrice, currency: currency))
                                .font(.subheadline.weight(.medium))
                        }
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

                    TextField("0", text: $discountValueString)
                        .keyboardType(.decimalPad)
                        .multilineTextAlignment(.trailing)
                        .frame(width: 90)
                }

                LabeledContent("Subtotal", value: Formatters.formatMoney(totals.subtotal, currency: currency))
                if totals.discountAmount > 0 {
                    LabeledContent("Discount", value: "-\(Formatters.formatMoney(totals.discountAmount, currency: currency))")
                        .foregroundStyle(.orange)
                }
                LabeledContent("Tax (\(Int((taxRate * 100).rounded()))%)", value: Formatters.formatMoney(totals.taxAmount, currency: currency))
                LabeledContent("Grand Total") {
                    Text(Formatters.formatMoney(totals.totalAmount, currency: currency))
                        .font(.title3.bold())
                        .foregroundStyle(Color.accentColor)
                }
            }

            // Payment Method (if user has settle capability)
            if authStore.can(.ordersSettle) {
                Section("Payment Method") {
                    Picker("Method", selection: $selectedMethod) {
                        ForEach(enabledMethods) { method in
                            Label(method.displayName, systemImage: method.iconName).tag(method)
                        }
                    }
                    .pickerStyle(.segmented)

                    if selectedMethod == .cash {
                        TextField("Cash tendered (leave blank for exact)", text: $cashReceivedText)
                            .keyboardType(.decimalPad)

                        let fills = Formatters.cashQuickFills(total: totals.totalAmount, currency: currency)
                        if !fills.isEmpty {
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(fills, id: \.self) { amount in
                                        Button(Formatters.formatMoney(amount, currency: currency)) {
                                            cashReceivedText = String(format: "%.0f", amount)
                                            HapticService.selection()
                                        }
                                        .buttonStyle(.bordered)
                                    }
                                }
                            }
                        }

                        if let delta = cashDelta {
                            HStack {
                                Text(delta >= 0 ? "Change to Return" : "Short By")
                                    .font(.subheadline.weight(.medium))
                                Spacer()
                                Text(Formatters.formatMoney(abs(delta), currency: currency))
                                    .font(.headline.bold())
                                    .foregroundStyle(delta >= 0 ? .green : .red)
                            }
                        }
                    }
                }
            }

            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                }
            }

            // Primary Actions
            Section {
                if authStore.can(.ordersSettle) {
                    Button {
                        Task { await submitOrder(settleNow: true) }
                    } label: {
                        HStack {
                            Spacer()
                            if isSubmitting {
                                ProgressView()
                            } else {
                                Label("Confirm Payment · \(Formatters.formatMoney(totals.totalAmount, currency: currency))", systemImage: "checkmark.circle.fill")
                                    .font(.headline)
                            }
                            Spacer()
                        }
                    }
                    .listRowBackground(Color.accentColor)
                    .foregroundStyle(.white)
                    .disabled(isSubmitting || (cashDelta ?? 0) < 0)
                }

                Button {
                    Task { await submitOrder(settleNow: false) }
                } label: {
                    HStack {
                        Spacer()
                        Text(queuedOrderId == nil ? "Send to Kitchen (Pay Later)" : "Save Changes & Keep Open")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                    }
                }
                .disabled(isSubmitting)

                Button("Back to Menu Items", action: onBack)
                    .foregroundStyle(.secondary)
            }
        }
        .onAppear {
            if !enabledMethods.contains(selectedMethod), let first = enabledMethods.first {
                selectedMethod = first
            }
        }
    }

    private func submitOrder(settleNow: Bool) async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let discVal = Double(discountValueString) ?? 0
        let methodToSend: PaymentMethod? = settleNow ? selectedMethod : nil
        let receivedToSend: Double? = settleNow && selectedMethod == .cash ? (parsedCashTendered ?? totals.totalAmount) : nil

        do {
            let result: Order
            if let queuedOrderId {
                result = try await posStore.updateQueuedOrder(
                    orderId: queuedOrderId,
                    cart: cart,
                    customerName: customerName,
                    customerPhone: customerPhone,
                    discountType: discountType,
                    discountValue: discVal,
                    taxRate: taxRate,
                    paymentMethod: methodToSend,
                    amountReceived: receivedToSend
                )
            } else {
                result = try await posStore.createCounterOrder(
                    orderType: orderType,
                    cart: cart,
                    customerName: customerName,
                    customerPhone: customerPhone,
                    discountType: discountType,
                    discountValue: discVal,
                    taxRate: taxRate,
                    paymentMethod: methodToSend,
                    amountReceived: receivedToSend
                )
            }
            HapticService.notification(.success)
            onCompleted(result)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }
}
