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
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme
    @Namespace private var discNamespace
    @Namespace private var pmNamespace

    @State private var selectedMethod: PaymentMethod = .upi
    @State private var cashReceivedText = ""
    @State private var splitCashText = ""
    @State private var splitUpiText = ""
    @State private var showItems = true
    @State private var showCustomerDetails = false
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var taxRate: Double { settingsStore.settings.taxRate }
    private var enabledMethods: [PaymentMethod] { settingsStore.settings.paymentMethods.enabledMethods }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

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

    private var splitValidation: (cash: Double, upi: Double, sum: Double, isValid: Bool, message: String?, isError: Bool) {
        let total = Formatters.roundMoney(totals.totalAmount)
        let cashTrim = splitCashText.trimmingCharacters(in: .whitespacesAndNewlines)
        let upiTrim = splitUpiText.trimmingCharacters(in: .whitespacesAndNewlines)

        let rawCash = cashTrim.isEmpty ? 0 : Double(cashTrim)
        let rawUpi = upiTrim.isEmpty ? 0 : Double(upiTrim)

        guard let cashVal = rawCash, let upiVal = rawUpi, cashVal >= 0, upiVal >= 0 else {
            return (0, 0, 0, false, "Enter valid positive numbers for Cash and UPI.", true)
        }

        let cash = Formatters.roundMoney(cashVal)
        let upi = Formatters.roundMoney(upiVal)
        let sum = Formatters.roundMoney(cash + upi)

        if total <= 0 {
            return (cash, upi, sum, false, "Order total must be greater than zero.", true)
        }
        if cash > total + 0.009 {
            return (cash, upi, sum, false, "Cash exceeds bill total (\(Formatters.formatMoney(total, currency: currency))).", true)
        }
        if upi > total + 0.009 {
            return (cash, upi, sum, false, "UPI exceeds bill total (\(Formatters.formatMoney(total, currency: currency))).", true)
        }
        if sum > total + 0.01 {
            let excess = Formatters.roundMoney(sum - total)
            return (cash, upi, sum, false, "Split total exceeds bill by \(Formatters.formatMoney(excess, currency: currency)).", true)
        }
        if cash <= 0 || upi <= 0 {
            if cashTrim.isEmpty && upiTrim.isEmpty {
                return (cash, upi, sum, false, "Enter Cash and UPI amounts totaling \(Formatters.formatMoney(total, currency: currency)).", false)
            }
            return (cash, upi, sum, false, "Both Cash and UPI must be greater than \(currency.symbol)0.", true)
        }
        if total - sum > 0.01 {
            let remaining = Formatters.roundMoney(total - sum)
            return (cash, upi, sum, false, "Remaining \(Formatters.formatMoney(remaining, currency: currency)) to match \(Formatters.formatMoney(total, currency: currency)).", true)
        }
        return (cash, upi, sum, true, "Matched: Cash \(Formatters.formatMoney(cash, currency: currency)) + UPI \(Formatters.formatMoney(upi, currency: currency))", false)
    }

    private var canConfirmPayment: Bool {
        guard !isSubmitting, totals.totalAmount > 0 else { return false }
        switch selectedMethod {
        case .cash:
            return (cashDelta ?? 0) >= 0
        case .upi:
            return true
        case .split:
            return splitValidation.isValid
        }
    }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    // Header
                    HStack(spacing: 10) {
                        Button(action: onBack) {
                            Image(systemName: "arrow.left")
                                .font(.body.weight(.semibold))
                                .frame(width: 40, height: 40)
                                .background(DigiPalette.card(colorScheme))
                                .clipShape(Circle())
                                .overlay(Circle().stroke(DigiPalette.border(colorScheme), lineWidth: 1).allowsHitTesting(false))
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Back to order")

                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(orderType.displayName) Payment")
                                .font(.title2.bold())
                            Text("\(cart.reduce(0) { $0 + $1.quantity }) items · \(Formatters.formatMoney(totals.totalAmount, currency: currency))")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }

                    if sizeClass == .regular {
                        HStack(alignment: .top, spacing: 16) {
                            VStack(spacing: 14) {
                                customerDiscountCard
                                billCard
                            }
                            .frame(maxWidth: .infinity)

                            VStack(spacing: 14) {
                                paymentPanelCard
                                actionButtons
                            }
                            .frame(width: min(460, max(360, geo.size.width * 0.40)))
                        }
                    } else {
                        customerDiscountCard
                        billCard
                        paymentPanelCard
                        actionButtons
                    }

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 8)
                .padding(.bottom, AppSpacing.md)
                .frame(minHeight: geo.size.height)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .digiScreenBackground(accent: accentColor)
        .onAppear {
            if !enabledMethods.contains(selectedMethod) {
                selectedMethod = settingsStore.settings.paymentMethods.defaultMethod
            }
        }
    }

    private var customerSummaryText: String {
        let name = customerName.trimmingCharacters(in: .whitespacesAndNewlines)
        let phone = customerPhone.trimmingCharacters(in: .whitespacesAndNewlines)
        if !name.isEmpty && !phone.isEmpty { return "\(name) · \(phone)" }
        if !name.isEmpty { return name }
        if !phone.isEmpty { return phone }
        return "Optional"
    }

    private var customerDiscountCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button {
                withAnimation(.easeInOut(duration: 0.2)) {
                    showCustomerDetails.toggle()
                }
            } label: {
                HStack(spacing: 8) {
                    Label("Customer & Phone", systemImage: "person.crop.circle")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.primary)
                    Spacer()
                    if !showCustomerDetails {
                        Text(customerSummaryText)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                    Image(systemName: showCustomerDetails ? "chevron.up" : "chevron.down")
                        .font(.caption.bold())
                        .foregroundStyle(.secondary)
                }
                .frame(minHeight: 36)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityValue(showCustomerDetails ? "Expanded" : "Collapsed")

            if showCustomerDetails {
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 6) {
                        Label("Customer name", systemImage: "person")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                        TextField("Walk-in customer", text: $customerName)
                            .textContentType(.name)
                            .padding(.horizontal, 12)
                            .frame(minHeight: 44)
                            .background(DigiPalette.mutedSurface(colorScheme))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }

                    VStack(alignment: .leading, spacing: 6) {
                        Label("Phone (for WhatsApp bill)", systemImage: "phone")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                        TextField("Optional", text: $customerPhone)
                            .keyboardType(.phonePad)
                            .textContentType(.telephoneNumber)
                            .padding(.horizontal, 12)
                            .frame(minHeight: 44)
                            .background(DigiPalette.mutedSurface(colorScheme))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
            }

            Divider()

            VStack(alignment: .leading, spacing: 6) {
                Label("Discount", systemImage: "percent")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                HStack(spacing: 10) {
                    HStack(spacing: 0) {
                        ForEach([(DiscountType.flat, currency.symbol), (.percent, "%")], id: \.0) { option, title in
                            let active = discountType == option
                            Button {
                                withAnimation(.spring(response: 0.25, dampingFraction: 0.8)) {
                                    discountType = option
                                }
                            } label: {
                                Text(title)
                                    .font(.subheadline.weight(.bold))
                                    .frame(width: 44, height: 42)
                                    .foregroundStyle(active ? .white : .secondary)
                                    .background {
                                        if active {
                                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                                .fill(accentColor)
                                                .matchedGeometryEffect(id: "discPill", in: discNamespace)
                                        }
                                    }
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .background(DigiPalette.mutedSurface(colorScheme))
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                    TextField("0", text: $discountValueString)
                        .keyboardType(.decimalPad)
                        .padding(.horizontal, 12)
                        .frame(height: 44)
                        .background(DigiPalette.mutedSurface(colorScheme))
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
        }
        .cardSurface(padding: 14, cornerRadius: 20)
    }

    private var billCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                withAnimation(.easeInOut(duration: 0.2)) {
                    showItems.toggle()
                }
            } label: {
                HStack {
                    Label("Bill Summary (\(cart.reduce(0) { $0 + $1.quantity }) items)", systemImage: "doc.text")
                        .font(.subheadline.weight(.bold))
                    Spacer()
                    Image(systemName: showItems ? "chevron.up" : "chevron.down")
                        .font(.caption.bold())
                        .foregroundStyle(.secondary)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            if showItems {
                Divider()
                ForEach(cart) { item in
                    HStack {
                        Text("\(item.quantity)× \(item.itemName)\(item.variantName.map { " (\($0))" } ?? "")")
                            .font(.subheadline)
                        Spacer()
                        Text(Formatters.formatMoney(item.totalPrice, currency: currency))
                            .font(.subheadline.weight(.semibold))
                            .monospacedDigit()
                    }
                }
            }

            Divider()

            Group {
                HStack {
                    Text("Subtotal").foregroundStyle(.secondary)
                    Spacer()
                    CountingMoneyText(target: totals.subtotal, currency: currency, countFromZeroOnAppear: false, changeDuration: 0.30)
                }
                if totals.discountAmount > 0 {
                    HStack {
                        Text("Discount").foregroundStyle(.orange)
                        Spacer()
                        CountingMoneyText(target: totals.discountAmount, currency: currency, prefix: "-", countFromZeroOnAppear: false, changeDuration: 0.30)
                            .foregroundStyle(.orange)
                    }
                }
                HStack {
                    Text("Tax (\(Int((taxRate * 100).rounded()))%)").foregroundStyle(.secondary)
                    Spacer()
                    CountingMoneyText(target: totals.taxAmount, currency: currency, countFromZeroOnAppear: false, changeDuration: 0.30)
                }
            }
            .font(.subheadline)

            Divider()

            HStack {
                Text("Grand Total")
                    .font(.headline.bold())
                Spacer()
                CountingMoneyText(target: totals.totalAmount, currency: currency, countFromZeroOnAppear: false, changeDuration: 0.30)
                    .font(.title3.bold())
                    .foregroundStyle(accentColor)
            }
        }
        .cardSurface(padding: 14, cornerRadius: 20)
    }

    @ViewBuilder
    private var paymentPanelCard: some View {
        if authStore.can(.ordersSettle) {
            VStack(alignment: .leading, spacing: 12) {
                Label("Payment Method", systemImage: "wallet.bifold")
                    .font(.subheadline.weight(.bold))

                HStack(spacing: 8) {
                    ForEach(enabledMethods) { method in
                        let selected = selectedMethod == method
                        Button {
                            selectedMethod = method
                            HapticService.selection()
                        } label: {
                            VStack(spacing: 6) {
                                Image(systemName: method.iconName)
                                    .font(.title3.weight(.semibold))
                                Text(method.displayName)
                                    .font(.caption.weight(.semibold))
                            }
                            .frame(maxWidth: .infinity, minHeight: 64)
                            .background(selected ? accentColor.opacity(0.15) : DigiPalette.mutedSurface(colorScheme))
                            .foregroundStyle(selected ? accentColor : .primary)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .stroke(selected ? accentColor : DigiPalette.border(colorScheme), lineWidth: selected ? 1.5 : 1)
                                    .allowsHitTesting(false)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }

                if selectedMethod == .cash {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Amount Received")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                        TextField("Exact amount (\(Formatters.formatMoney(totals.totalAmount, currency: currency)))", text: $cashReceivedText)
                            .keyboardType(.decimalPad)
                            .padding(.horizontal, 12)
                            .frame(minHeight: 46)
                            .background(DigiPalette.mutedSurface(colorScheme))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                        let fills = Formatters.cashQuickFills(total: totals.totalAmount, currency: currency)
                        if !fills.isEmpty {
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(fills, id: \.self) { amount in
                                        Button(Formatters.formatMoney(amount, currency: currency)) {
                                            cashReceivedText = String(format: "%.0f", amount)
                                            HapticService.selection()
                                        }
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 12)
                                        .frame(minHeight: 36)
                                        .background(DigiPalette.mutedSurface(colorScheme))
                                        .clipShape(Capsule())
                                    }
                                }
                            }
                        }

                        if let delta = cashDelta {
                            HStack {
                                Text(delta >= 0 ? "Change" : "Short by")
                                    .font(.subheadline.weight(.medium))
                                Spacer()
                                CountingMoneyText(target: abs(delta), currency: currency, countFromZeroOnAppear: false, changeDuration: 0.25)
                                    .font(.headline.bold())
                                    .foregroundStyle(delta >= 0 ? .green : .red)
                            }
                            .padding(.top, 2)
                        }
                    }
                }

                if selectedMethod == .split {
                    let v = splitValidation
                    let total = Formatters.roundMoney(totals.totalAmount)
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("Split Cash + UPI")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(.secondary)
                            Spacer()
                            Button("50 / 50") {
                                let half = Formatters.roundMoney(total / 2.0)
                                let rem = Formatters.roundMoney(max(0, total - half))
                                splitCashText = String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), half)
                                splitUpiText = String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), rem)
                                HapticService.selection()
                            }
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, 10)
                            .frame(minHeight: 32)
                            .background(accentColor.opacity(0.14))
                            .foregroundStyle(accentColor)
                            .clipShape(Capsule())
                            .buttonStyle(.plain)

                            if v.cash > 0 && v.cash < total && abs((v.cash + v.upi) - total) > 0.01 {
                                let rem = Formatters.roundMoney(total - v.cash)
                                Button("Fill UPI \(Formatters.formatMoney(rem, currency: currency))") {
                                    splitUpiText = String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), rem)
                                    HapticService.selection()
                                }
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 10)
                                .frame(minHeight: 32)
                                .background(DigiPalette.mutedSurface(colorScheme))
                                .foregroundStyle(.primary)
                                .clipShape(Capsule())
                                .buttonStyle(.plain)
                            } else if v.upi > 0 && v.upi < total && abs((v.cash + v.upi) - total) > 0.01 {
                                let rem = Formatters.roundMoney(total - v.upi)
                                Button("Fill Cash \(Formatters.formatMoney(rem, currency: currency))") {
                                    splitCashText = String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), rem)
                                    HapticService.selection()
                                }
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 10)
                                .frame(minHeight: 32)
                                .background(DigiPalette.mutedSurface(colorScheme))
                                .foregroundStyle(.primary)
                                .clipShape(Capsule())
                                .buttonStyle(.plain)
                            }
                        }

                        HStack(spacing: 10) {
                            VStack(alignment: .leading, spacing: 5) {
                                Label("Cash (\(currency.symbol))", systemImage: "banknote")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.secondary)
                                TextField("0.00", text: $splitCashText)
                                    .keyboardType(.decimalPad)
                                    .monospacedDigit()
                                    .padding(.horizontal, 12)
                                    .frame(minHeight: 46)
                                    .background(DigiPalette.mutedSurface(colorScheme))
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }

                            VStack(alignment: .leading, spacing: 5) {
                                Label("UPI (\(currency.symbol))", systemImage: "iphone.gen3")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.secondary)
                                TextField("0.00", text: $splitUpiText)
                                    .keyboardType(.decimalPad)
                                    .monospacedDigit()
                                    .padding(.horizontal, 12)
                                    .frame(minHeight: 46)
                                    .background(DigiPalette.mutedSurface(colorScheme))
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }
                        }

                        if let msg = v.message {
                            HStack(spacing: 6) {
                                Image(systemName: v.isValid ? "checkmark.circle.fill" : (v.isError ? "exclamationmark.triangle.fill" : "info.circle.fill"))
                                    .font(.caption.bold())
                                Text(msg)
                                    .font(.caption.weight(.medium))
                                Spacer()
                            }
                            .foregroundStyle(v.isValid ? Color.green : (v.isError ? Color.red : Color.secondary))
                            .padding(.horizontal, 10)
                            .padding(.vertical, 8)
                            .background((v.isValid ? Color.green : (v.isError ? Color.red : Color.secondary)).opacity(0.10))
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                    }
                }

                if let errorMessage {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                        .font(.footnote)
                        .foregroundStyle(.red)
                }
            }
            .cardSurface(padding: 14, cornerRadius: 20)
        }
    }

    private var actionButtons: some View {
        HStack(spacing: 10) {
            Button {
                Task { await submitOrder(settleNow: false) }
            } label: {
                Label(queuedOrderId == nil ? "Send to Kitchen" : "Save & Keep Open", systemImage: "flame")
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .padding(.horizontal, 10)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(DigiPalette.card(colorScheme))
                    .foregroundStyle(.primary)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                            .allowsHitTesting(false)
                    )
                    .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(isSubmitting)

            if authStore.can(.ordersSettle) {
                Button {
                    Task { await submitOrder(settleNow: true) }
                } label: {
                    HStack(spacing: 5) {
                        if isSubmitting { ProgressView().tint(.white) }
                        HStack(spacing: 4) {
                            Text("Confirm ·")
                            CountingMoneyText(target: totals.totalAmount, currency: currency, countFromZeroOnAppear: false, changeDuration: 0.30)
                        }
                        .font(.subheadline.weight(.bold))
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                    }
                    .padding(.horizontal, 10)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(canConfirmPayment ? accentColor : Color.secondary.opacity(0.35))
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .shadow(color: canConfirmPayment ? accentColor.opacity(0.30) : .clear, radius: 10, y: 4)
                    .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(!canConfirmPayment)
            }
        }
    }

    private func submitOrder(settleNow: Bool) async {
        if settleNow && selectedMethod == .split && !splitValidation.isValid {
            errorMessage = splitValidation.message ?? "Check Cash and UPI split amounts."
            HapticService.notification(.error)
            return
        }

        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }

        let discVal = Double(discountValueString) ?? 0
        let methodToSend: PaymentMethod? = settleNow ? selectedMethod : nil
        let splitVals = splitValidation
        let receivedToSend: Double? = {
            guard settleNow else { return nil }
            switch selectedMethod {
            case .cash: return parsedCashTendered ?? totals.totalAmount
            case .split: return splitVals.cash
            case .upi: return nil
            }
        }()
        let splitCashToSend: Double? = (settleNow && selectedMethod == .split) ? splitVals.cash : nil
        let splitUpiToSend: Double? = (settleNow && selectedMethod == .split) ? splitVals.upi : nil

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
                    amountReceived: receivedToSend,
                    splitCashAmount: splitCashToSend,
                    splitUpiAmount: splitUpiToSend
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
                    amountReceived: receivedToSend,
                    splitCashAmount: splitCashToSend,
                    splitUpiAmount: splitUpiToSend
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
