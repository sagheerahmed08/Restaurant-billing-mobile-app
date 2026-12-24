import Foundation
import AudioToolbox
import SwiftUI

@MainActor
@Observable
final class POSStore {
    // Dashboard Stats
    var todayPaidOrders: [Order] = []
    var yesterdayRevenue: Double = 0
    var openDineInOrdersCount = 0
    var openTakeawayOrdersCount = 0
    var openOrdersCount: Int { openDineInOrdersCount + openTakeawayOrdersCount }
    var isDashboardLoading = false

    // Menu
    var menuItems: [MenuItem] = []
    var categories: [MenuCategory] = []
    var isMenuLoading = false

    // Queues
    var dineInOpen: [Order] = []
    var dineInCompletedToday: [Order] = []
    var takeawayOpen: [Order] = []
    var takeawayCompletedToday: [Order] = []
    var isQueueLoading = false
    var lastSyncError: String?

    // Live Notifications
    var openAlerts: [Order] = []
    var dismissedAlertIds: Set<String> = []
    var isAlertsMuted: Bool {
        get { UserDefaults.standard.bool(forKey: "digibill.muteAlerts") }
        set { UserDefaults.standard.set(newValue, forKey: "digibill.muteAlerts") }
    }

    private var knownAlertIds: Set<String> = []
    private var hasSeededInitialAlerts = false
    private let dismissedKey = "digibill.dismissedNotifications"

    var visibleAlerts: [Order] {
        openAlerts.filter { !dismissedAlertIds.contains($0.id) }
    }

    var todayRevenue: Double {
        Formatters.roundMoney(todayPaidOrders.reduce(0) { $0 + $1.totalAmount })
    }

    var revenueDeltaPercent: Double? {
        guard yesterdayRevenue > 0 else { return nil }
        return ((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100.0
    }

    var availableMenuItemsCount: Int {
        menuItems.filter(\.isAvailable).count
    }

    init() {
        if let saved = UserDefaults.standard.array(forKey: dismissedKey) as? [String] {
            dismissedAlertIds = Set(saved)
        }
        if let snapshot = AppCacheService.shared.loadMenuSnapshot() {
            menuItems = snapshot.items
            categories = MenuCategory.sortedAZOtherLast(snapshot.categories)
        }
    }

    func wireRealtime() {
        RealtimeService.shared.onOrdersChanged = { [weak self] in
            Task { @MainActor [weak self] in
                await self?.refreshLiveOperationalData()
            }
        }
        RealtimeService.shared.onMenuChanged = { [weak self] in
            Task { @MainActor [weak self] in
                await self?.fetchMenu()
            }
        }
    }

    func refreshAll() async {
        await withTaskGroup(of: Void.self) { group in
            group.addTask { await self.fetchDashboardStats() }
            group.addTask { await self.fetchMenu() }
            group.addTask { await self.fetchQueue(for: .dineIn) }
            group.addTask { await self.fetchQueue(for: .takeaway) }
            group.addTask { await self.fetchOpenAlerts() }
        }
    }

    func refreshLiveOperationalData() async {
        await withTaskGroup(of: Void.self) { group in
            group.addTask { await self.fetchDashboardStats() }
            group.addTask { await self.fetchQueue(for: .dineIn) }
            group.addTask { await self.fetchQueue(for: .takeaway) }
            group.addTask { await self.fetchOpenAlerts() }
        }
    }

    // MARK: - Dashboard Stats

    func fetchDashboardStats() async {
        isDashboardLoading = todayPaidOrders.isEmpty
        defer { isDashboardLoading = false }

        let now = Date()
        let today = Formatters.dayBounds(for: now)
        let yesterdayDate = Calendar.current.date(byAdding: .day, value: -1, to: now) ?? now
        let yest = Formatters.dayBounds(for: yesterdayDate)

        do {
            async let paidTodayReq: [Order] = SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: "id,invoice_number,table_name,order_type,customer_name,payment_method,amount_received,total_amount,closed_at,created_at,status,order_items(count)"),
                    URLQueryItem(name: "status", value: "eq.paid"),
                    URLQueryItem(name: "closed_at", value: "gte.\(Formatters.isoString(from: today.start))"),
                    URLQueryItem(name: "closed_at", value: "lte.\(Formatters.isoString(from: today.end))"),
                    URLQueryItem(name: "order", value: "closed_at.desc")
                ]
            )
            async let paidYestReq: [Order] = SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: "id,status,total_amount"),
                    URLQueryItem(name: "status", value: "eq.paid"),
                    URLQueryItem(name: "closed_at", value: "gte.\(Formatters.isoString(from: yest.start))"),
                    URLQueryItem(name: "closed_at", value: "lte.\(Formatters.isoString(from: yest.end))")
                ]
            )
            async let openReq: [Order] = SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: "id,order_type,status,total_amount"),
                    URLQueryItem(name: "status", value: "eq.open")
                ]
            )

            let (todayOrders, yestOrders, openOrders) = try await (paidTodayReq, paidYestReq, openReq)
            todayPaidOrders = todayOrders
            yesterdayRevenue = Formatters.roundMoney(yestOrders.reduce(0) { $0 + $1.totalAmount })
            openTakeawayOrdersCount = openOrders.filter { $0.resolvedOrderType == .takeaway }.count
            openDineInOrdersCount = openOrders.count - openTakeawayOrdersCount
            lastSyncError = nil
        } catch {
            // Retain existing cached dashboard state on transient network failure
            lastSyncError = error.localizedDescription
        }
    }

    // MARK: - Open Alerts

    func fetchOpenAlerts() async {
        do {
            let alerts: [Order] = try await SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: "id,invoice_number,order_type,table_name,customer_name,total_amount,fulfillment_status,created_at,status"),
                    URLQueryItem(name: "status", value: "eq.open"),
                    URLQueryItem(name: "order", value: "created_at.desc")
                ]
            )
            let incomingIds = Set(alerts.map(\.id))
            if hasSeededInitialAlerts {
                let brandNew = incomingIds.subtracting(knownAlertIds).subtracting(dismissedAlertIds)
                if !brandNew.isEmpty && !isAlertsMuted {
                    AudioServicesPlaySystemSound(1007)
                }
            }
            knownAlertIds = incomingIds
            hasSeededInitialAlerts = true
            openAlerts = alerts
        } catch {
            lastSyncError = error.localizedDescription
        }
    }

    func dismissAlert(_ id: String) {
        dismissedAlertIds.insert(id)
        UserDefaults.standard.set(Array(dismissedAlertIds), forKey: dismissedKey)
    }

    func dismissAllAlerts() {
        for alert in openAlerts {
            dismissedAlertIds.insert(alert.id)
        }
        UserDefaults.standard.set(Array(dismissedAlertIds), forKey: dismissedKey)
    }

    // MARK: - Queues

    func fetchQueue(for orderType: OrderType) async {
        isQueueLoading = true
        defer { isQueueLoading = false }

        let dayStart = Formatters.isoString(from: Calendar.current.startOfDay(for: Date()))
        let typeFilter: URLQueryItem = orderType == .dineIn
            ? URLQueryItem(name: "or", value: "(order_type.eq.dine_in,order_type.is.null)")
            : URLQueryItem(name: "order_type", value: "eq.takeaway")

        let selectCols = "id,invoice_number,order_type,table_name,customer_name,customer_phone,total_amount,subtotal,discount_amount,tax_amount,payment_method,status,fulfillment_status,created_at,closed_at,order_items(count)"

        do {
            async let activeReq: [Order] = SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: selectCols),
                    typeFilter,
                    URLQueryItem(name: "status", value: "eq.open"),
                    URLQueryItem(name: "order", value: "created_at.desc")
                ]
            )
            async let completedReq: [Order] = SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: selectCols),
                    typeFilter,
                    URLQueryItem(name: "status", value: "eq.paid"),
                    URLQueryItem(name: "or", value: "(closed_at.gte.\(dayStart),and(closed_at.is.null,created_at.gte.\(dayStart)))"),
                    URLQueryItem(name: "order", value: "created_at.desc")
                ]
            )
            let (active, completed) = try await (activeReq, completedReq)
            if orderType == .dineIn {
                dineInOpen = active
                dineInCompletedToday = completed
            } else {
                takeawayOpen = active
                takeawayCompletedToday = completed
            }
            lastSyncError = nil
        } catch {
            lastSyncError = error.localizedDescription
        }
    }

    func advanceFulfillmentStage(order: Order) async throws {
        let current = order.resolvedFulfillment
        let next: FulfillmentStatus
        switch current {
        case .pending: next = .preparing
        case .preparing: next = .ready
        default: return
        }
        let updated: [Order] = try await SupabaseClient.shared.patch(
            table: "orders",
            query: [
                URLQueryItem(name: "id", value: "eq.\(order.id)"),
                URLQueryItem(name: "status", value: "eq.open")
            ],
            body: ["fulfillment_status": next.rawValue]
        )
        if updated.isEmpty {
            throw SupabaseError.postgrest(code: nil, statusCode: 409, message: "Order was already settled.")
        }
        HapticService.impact(.light)
        await refreshLiveOperationalData()
    }

    func closeOrderWithoutCharge(order: Order) async throws {
        let now = Formatters.isoString(from: Date())
        let updated: [Order] = try await SupabaseClient.shared.patch(
            table: "orders",
            query: [
                URLQueryItem(name: "id", value: "eq.\(order.id)"),
                URLQueryItem(name: "status", value: "eq.open")
            ],
            body: [
                "status": "cancelled",
                "fulfillment_status": "cancelled",
                "closed_at": now
            ]
        )
        if updated.isEmpty {
            throw SupabaseError.postgrest(code: nil, statusCode: 409, message: "Order was already settled.")
        }
        HapticService.notification(.warning)
        await refreshLiveOperationalData()
    }

    // MARK: - Counter Order Creation / Settlement

    private func isMissingRPCError(_ error: Error) -> Bool {
        if case let SupabaseError.postgrest(code, statusCode, message) = error {
            return code == "PGRST202"
                || code == "42883"
                || statusCode == 404
                || message.localizedCaseInsensitiveContains("Could not find the function")
        }
        return false
    }

    private func resolvePaymentRPCParams(
        paymentMethod: PaymentMethod?,
        amountReceived: Double?,
        totalAmount: Double,
        splitCashAmount: Double?,
        splitUpiAmount: Double?
    ) -> (method: String?, received: Double?) {
        guard let paymentMethod else { return (nil, nil) }
        switch paymentMethod {
        case .split:
            let cashPart = Formatters.roundMoney(splitCashAmount ?? 0)
            let upiPart = Formatters.roundMoney(splitUpiAmount ?? max(0, totalAmount - cashPart))
            return (PaymentMethod.formatSplit(cash: cashPart, upi: upiPart), cashPart)
        case .cash:
            return (paymentMethod.rawValue, amountReceived ?? totalAmount)
        case .upi:
            return (paymentMethod.rawValue, nil)
        }
    }

    private func saveOrderViaRPC(
        orderId: String?,
        orderType: OrderType,
        cart: [CartItem],
        customerName: String,
        customerPhone: String,
        discountType: DiscountType,
        discountValue: Double,
        estimatedTotal: Double,
        paymentMethod: PaymentMethod?,
        amountReceived: Double?,
        splitCashAmount: Double?,
        splitUpiAmount: Double?
    ) async throws -> Order? {
        let payment = resolvePaymentRPCParams(
            paymentMethod: paymentMethod,
            amountReceived: amountReceived,
            totalAmount: estimatedTotal,
            splitCashAmount: splitCashAmount,
            splitUpiAmount: splitUpiAmount
        )
        let rpcItems: [[String: Any]] = cart.map { item in
            [
                "menu_item_id": item.menuItemId,
                "item_name": item.itemName,
                "variant_name": item.variantName?.nilIfEmpty as Any? ?? NSNull(),
                "quantity": item.quantity
            ]
        }
        let params: [String: Any] = [
            "p_order_id": orderId as Any? ?? NSNull(),
            "p_order_type": orderType.rawValue,
            "p_customer_name": customerName.nilIfEmpty as Any? ?? NSNull(),
            "p_customer_phone": customerPhone.nilIfEmpty as Any? ?? NSNull(),
            "p_discount_type": discountType.rawValue,
            "p_discount_value": discountValue,
            "p_payment_method": payment.method as Any? ?? NSNull(),
            "p_amount_received": payment.received as Any? ?? NSNull(),
            "p_items": rpcItems
        ]
        do {
            let saved: Order = try await SupabaseClient.shared.rpc(name: "save_pos_order", params: params)
            await refreshLiveOperationalData()
            return saved
        } catch {
            if isMissingRPCError(error) {
                return nil
            }
            throw error
        }
    }

    func createCounterOrder(
        orderType: OrderType,
        cart: [CartItem],
        customerName: String,
        customerPhone: String,
        discountType: DiscountType,
        discountValue: Double,
        taxRate: Double,
        paymentMethod: PaymentMethod?,
        amountReceived: Double?,
        splitCashAmount: Double? = nil,
        splitUpiAmount: Double? = nil
    ) async throws -> Order {
        let totals = Formatters.computeOrderTotals(
            itemTotals: cart.map(\.totalPrice),
            discountType: discountType,
            discountValue: discountValue,
            taxRate: taxRate
        )
        if let atomicOrder = try await saveOrderViaRPC(
            orderId: nil,
            orderType: orderType,
            cart: cart,
            customerName: customerName,
            customerPhone: customerPhone,
            discountType: discountType,
            discountValue: discountValue,
            estimatedTotal: totals.totalAmount,
            paymentMethod: paymentMethod,
            amountReceived: amountReceived,
            splitCashAmount: splitCashAmount,
            splitUpiAmount: splitUpiAmount
        ) {
            return atomicOrder
        }

        let customerId = try await upsertCustomerIfNeeded(name: customerName, phone: customerPhone)
        let invoiceNumber = (try? await SupabaseClient.shared.rpc(name: "next_invoice_number") as String)
            ?? "INV-\(Int(Date().timeIntervalSince1970 * 1000))"

        var orderPayload: [String: Any] = [
            "order_type": orderType.rawValue,
            "table_name": orderType.displayName,
            "status": "open",
            "fulfillment_status": "pending",
            "invoice_number": invoiceNumber,
            "subtotal": totals.subtotal,
            "discount_type": discountType.rawValue,
            "discount_value": discountValue,
            "discount_amount": totals.discountAmount,
            "tax_amount": totals.taxAmount,
            "total_amount": totals.totalAmount
        ]
        if let customerId { orderPayload["customer_id"] = customerId }
        if let n = customerName.nilIfEmpty { orderPayload["customer_name"] = n }
        if let p = customerPhone.nilIfEmpty { orderPayload["customer_phone"] = p }

        let createdOrders: [Order] = try await SupabaseClient.shared.insert(table: "orders", body: [orderPayload])
        guard let created = createdOrders.first else {
            throw SupabaseError.invalidResponse
        }

        let itemRows: [[String: Any]] = cart.map { item in
            [
                "order_id": created.id,
                "menu_item_id": item.menuItemId,
                "item_name": item.itemName,
                "variant_name": item.variantName?.nilIfEmpty as Any? ?? NSNull(),
                "unit_price": item.unitPrice,
                "quantity": item.quantity,
                "total_price": item.totalPrice
            ]
        }

        do {
            let _: [OrderItem] = try await SupabaseClient.shared.insert(table: "order_items", body: itemRows)
        } catch {
            try? await SupabaseClient.shared.delete(table: "orders", query: [URLQueryItem(name: "id", value: "eq.\(created.id)")])
            throw error
        }

        if let paymentMethod {
            let settledAt = Formatters.isoString(from: Date())
            var settlePayload: [String: Any] = [
                "status": "paid",
                "fulfillment_status": "completed",
                "closed_at": settledAt
            ]
            if paymentMethod == .split {
                let cashPart = Formatters.roundMoney(splitCashAmount ?? 0)
                let upiPart = Formatters.roundMoney(splitUpiAmount ?? max(0, totals.totalAmount - cashPart))
                settlePayload["payment_method"] = PaymentMethod.formatSplit(cash: cashPart, upi: upiPart)
                settlePayload["amount_received"] = cashPart
            } else {
                settlePayload["payment_method"] = paymentMethod.rawValue
                if paymentMethod == .cash {
                    settlePayload["amount_received"] = amountReceived ?? totals.totalAmount
                }
            }
            do {
                let updated: [Order] = try await SupabaseClient.shared.patch(
                    table: "orders",
                    query: [URLQueryItem(name: "id", value: "eq.\(created.id)")],
                    body: settlePayload
                )
                let finalOrder = updated.first ?? created
                let full = try await fetchFullOrder(id: finalOrder.id)
                await refreshLiveOperationalData()
                return full
            } catch {
                try? await SupabaseClient.shared.delete(table: "order_items", query: [URLQueryItem(name: "order_id", value: "eq.\(created.id)")])
                try? await SupabaseClient.shared.delete(table: "orders", query: [URLQueryItem(name: "id", value: "eq.\(created.id)")])
                throw error
            }
        }

        let full = try await fetchFullOrder(id: created.id)
        await refreshLiveOperationalData()
        return full
    }

    func updateQueuedOrder(
        orderId: String,
        cart: [CartItem],
        customerName: String,
        customerPhone: String,
        discountType: DiscountType,
        discountValue: Double,
        taxRate: Double,
        paymentMethod: PaymentMethod?,
        amountReceived: Double?,
        splitCashAmount: Double? = nil,
        splitUpiAmount: Double? = nil
    ) async throws -> Order {
        let totals = Formatters.computeOrderTotals(
            itemTotals: cart.map(\.totalPrice),
            discountType: discountType,
            discountValue: discountValue,
            taxRate: taxRate
        )
        if let atomicOrder = try await saveOrderViaRPC(
            orderId: orderId,
            orderType: .takeaway,
            cart: cart,
            customerName: customerName,
            customerPhone: customerPhone,
            discountType: discountType,
            discountValue: discountValue,
            estimatedTotal: totals.totalAmount,
            paymentMethod: paymentMethod,
            amountReceived: amountReceived,
            splitCashAmount: splitCashAmount,
            splitUpiAmount: splitUpiAmount
        ) {
            return atomicOrder
        }

        let existing: [Order] = try await SupabaseClient.shared.get(
            table: "orders",
            query: [
                URLQueryItem(name: "select", value: "id,status,invoice_number"),
                URLQueryItem(name: "id", value: "eq.\(orderId)")
            ]
        )
        guard existing.first?.status == "open" else {
            throw SupabaseError.postgrest(code: nil, statusCode: 409, message: "This order has already been settled.")
        }

        let customerId = try await upsertCustomerIfNeeded(name: customerName, phone: customerPhone)

        try await SupabaseClient.shared.delete(table: "order_items", query: [URLQueryItem(name: "order_id", value: "eq.\(orderId)")])
        let itemRows: [[String: Any]] = cart.map { item in
            [
                "order_id": orderId,
                "menu_item_id": item.menuItemId,
                "item_name": item.itemName,
                "variant_name": item.variantName?.nilIfEmpty as Any? ?? NSNull(),
                "unit_price": item.unitPrice,
                "quantity": item.quantity,
                "total_price": item.totalPrice
            ]
        }
        let _: [OrderItem] = try await SupabaseClient.shared.insert(table: "order_items", body: itemRows)

        var patch: [String: Any] = [
            "customer_id": customerId as Any? ?? NSNull(),
            "customer_name": customerName.nilIfEmpty as Any? ?? NSNull(),
            "customer_phone": customerPhone.nilIfEmpty as Any? ?? NSNull(),
            "subtotal": totals.subtotal,
            "discount_type": discountType.rawValue,
            "discount_value": discountValue,
            "discount_amount": totals.discountAmount,
            "tax_amount": totals.taxAmount,
            "total_amount": totals.totalAmount
        ]
        if let paymentMethod {
            patch["status"] = "paid"
            patch["fulfillment_status"] = "completed"
            patch["closed_at"] = Formatters.isoString(from: Date())
            if paymentMethod == .split {
                let cashPart = Formatters.roundMoney(splitCashAmount ?? 0)
                let upiPart = Formatters.roundMoney(splitUpiAmount ?? max(0, totals.totalAmount - cashPart))
                patch["payment_method"] = PaymentMethod.formatSplit(cash: cashPart, upi: upiPart)
                patch["amount_received"] = cashPart
            } else {
                patch["payment_method"] = paymentMethod.rawValue
                if paymentMethod == .cash {
                    patch["amount_received"] = amountReceived ?? totals.totalAmount
                }
            }
        }
        let _: [Order] = try await SupabaseClient.shared.patch(
            table: "orders",
            query: [
                URLQueryItem(name: "id", value: "eq.\(orderId)"),
                URLQueryItem(name: "status", value: "eq.open")
            ],
            body: patch
        )

        let full = try await fetchFullOrder(id: orderId)
        await refreshLiveOperationalData()
        return full
    }

    func fetchFullOrder(id: String) async throws -> Order {
        let rows: [Order] = try await SupabaseClient.shared.get(
            table: "orders",
            query: [
                URLQueryItem(name: "select", value: "*,customer:customers(*),order_items(*)"),
                URLQueryItem(name: "id", value: "eq.\(id)"),
                URLQueryItem(name: "limit", value: "1")
            ]
        )
        guard let first = rows.first else {
            throw SupabaseError.invalidResponse
        }
        return first
    }

    func upsertCustomerIfNeeded(name: String, phone: String) async throws -> String? {
        guard let cleanPhone = phone.nilIfEmpty else { return nil }
        let cleanName = name.nilIfEmpty ?? "Customer"
        let existing: [Customer] = try await SupabaseClient.shared.get(
            table: "customers",
            query: [
                URLQueryItem(name: "select", value: "id,name,phone"),
                URLQueryItem(name: "phone", value: "eq.\(cleanPhone)"),
                URLQueryItem(name: "limit", value: "1")
            ]
        )
        if let first = existing.first {
            let _: EmptyJSON = try await SupabaseClient.shared.patch(
                table: "customers",
                query: [URLQueryItem(name: "id", value: "eq.\(first.id)")],
                body: ["name": cleanName, "updated_at": Formatters.isoString(from: Date())],
                returning: false
            )
            return first.id
        } else {
            let inserted: [Customer] = try await SupabaseClient.shared.insert(
                table: "customers",
                body: [["name": cleanName, "phone": cleanPhone]]
            )
            return inserted.first?.id
        }
    }

    enum WhatsAppShareOutcome {
        case sentCloudAPI
        case openedWhatsApp
        case needsSystemShare(String)
    }

    func formatWhatsAppReceiptText(order: Order, shop: ShopSettings) -> String {
        var lines: [String] = [
            "*\(shop.shopName)*",
            "Bill No: \(order.invoiceNumber ?? "-")",
            "Date: \(Formatters.shortDateTime(from: order.closedAt ?? order.createdAt))",
            "Order: \(order.tableName?.nilIfEmpty ?? order.resolvedOrderType.displayName)",
            "Guest: \(order.displayGuestName)",
            ""
        ]

        let items = order.orderItems ?? []
        if !items.isEmpty {
            lines.append("Items:")
            for item in items {
                lines.append("• \(item.displayTitle) × \(item.quantity) — \(Formatters.formatMoney(item.totalPrice, currency: shop.currency))")
            }
            lines.append("")
        }

        lines.append("Subtotal: \(Formatters.formatMoney(order.subtotal ?? order.totalAmount, currency: shop.currency))")
        if let disc = order.discountAmount, disc > 0 {
            lines.append("Discount: -\(Formatters.formatMoney(disc, currency: shop.currency))")
        }
        lines.append("Tax: \(Formatters.formatMoney(order.taxAmount ?? 0, currency: shop.currency))")
        lines.append("*Grand Total: \(Formatters.formatMoney(order.totalAmount, currency: shop.currency))*")

        let pb = order.paymentBreakdown
        if pb.isSplit {
            lines.append("Payment: Split (Cash \(Formatters.formatMoney(pb.cashAmount, currency: shop.currency)) + UPI \(Formatters.formatMoney(pb.upiAmount, currency: shop.currency)))")
        } else if let pm = order.paymentMethod?.nilIfEmpty {
            lines.append("Payment: \(pm.uppercased())")
        }

        lines.append("")
        lines.append("_Powered by Digitize_")
        return lines.joined(separator: "\n")
    }

    func normalizedWhatsAppDigits(from phone: String?) -> String? {
        guard let raw = phone?.nilIfEmpty else { return nil }
        let digits = raw.filter(\.isNumber)
        guard !digits.isEmpty else { return nil }
        if digits.count == 10 {
            return "91" + digits
        }
        return digits
    }

    func shareBillOnWhatsApp(order: Order, shop: ShopSettings) async throws -> WhatsAppShareOutcome {
        if let phone = order.customerPhone?.nilIfEmpty,
           !shop.whatsappPhoneNumberId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            try await sendWhatsAppBill(order: order, shop: shop)
            return .sentCloudAPI
        }

        let text = formatWhatsAppReceiptText(order: order, shop: shop)
        var components = URLComponents(string: "whatsapp://send")!
        var items: [URLQueryItem] = []
        if let digits = normalizedWhatsAppDigits(from: order.customerPhone) {
            items.append(URLQueryItem(name: "phone", value: digits))
        }
        items.append(URLQueryItem(name: "text", value: text))
        components.queryItems = items

        if let waURL = components.url, UIApplication.shared.canOpenURL(waURL) {
            await UIApplication.shared.open(waURL)
            if order.customerPhone?.nilIfEmpty != nil {
                let _: EmptyJSON? = try? await SupabaseClient.shared.patch(
                    table: "orders",
                    query: [URLQueryItem(name: "id", value: "eq.\(order.id)")],
                    body: ["whatsapp_status": "sent"],
                    returning: false
                )
            }
            return .openedWhatsApp
        }

        return .needsSystemShare(text)
    }

    func sendWhatsAppBill(order: Order, shop: ShopSettings) async throws {
        guard let phone = order.customerPhone?.nilIfEmpty else {
            throw PrinterError.message("Customer phone number is missing.")
        }
        let itemsPayload: [[String: Any]] = (order.orderItems ?? []).map {
            [
                "name": $0.itemName,
                "variant": $0.variantName ?? "",
                "qty": $0.quantity,
                "price": $0.totalPrice
            ]
        }
        do {
            _ = try await SupabaseClient.shared.invokeFunction(
                name: "send-whatsapp-bill",
                body: [
                    "phone": phone,
                    "customerName": order.displayGuestName,
                    "invoiceNumber": order.invoiceNumber ?? "",
                    "tableName": order.tableName ?? order.resolvedOrderType.displayName,
                    "items": itemsPayload,
                    "subtotal": order.subtotal ?? order.totalAmount,
                    "discount": order.discountAmount ?? 0,
                    "tax": order.taxAmount ?? 0,
                    "total": order.totalAmount,
                    "paymentMethod": order.paymentMethod ?? "CASH",
                    "shopName": shop.shopName,
                    "phoneNumberId": shop.whatsappPhoneNumberId,
                    "templateName": shop.whatsappTemplateName
                ]
            )
            let _: EmptyJSON = try await SupabaseClient.shared.patch(
                table: "orders",
                query: [URLQueryItem(name: "id", value: "eq.\(order.id)")],
                body: ["whatsapp_status": "sent"],
                returning: false
            )
        } catch {
            let _: EmptyJSON? = try? await SupabaseClient.shared.patch(
                table: "orders",
                query: [URLQueryItem(name: "id", value: "eq.\(order.id)")],
                body: ["whatsapp_status": "failed"],
                returning: false
            )
            throw error
        }
    }

    // MARK: - Menu CRUD

    func fetchMenu() async {
        isMenuLoading = menuItems.isEmpty
        defer { isMenuLoading = false }
        do {
            async let itemsReq: [MenuItem] = SupabaseClient.shared.get(
                table: "menu_items",
                query: [
                    URLQueryItem(name: "select", value: "*,menu_item_variants(id,name,price)"),
                    URLQueryItem(name: "order", value: "name.asc")
                ]
            )
            async let catsReq: [MenuCategory] = SupabaseClient.shared.get(
                table: "menu_categories",
                query: [
                    URLQueryItem(name: "select", value: "*"),
                    URLQueryItem(name: "order", value: "sort_order.asc")
                ]
            )
            let (items, cats) = try await (itemsReq, catsReq)
            let sortedCats = MenuCategory.sortedAZOtherLast(cats)
            menuItems = items
            categories = sortedCats
            lastSyncError = nil
            AppCacheService.shared.saveMenuSnapshot(items: items, categories: sortedCats)
            AppCacheService.shared.prefetchMenuImages(for: items)
        } catch {
            lastSyncError = error.localizedDescription
        }
    }

    func toggleMenuItemAvailability(_ item: MenuItem) async throws {
        let _: [MenuItem] = try await SupabaseClient.shared.patch(
            table: "menu_items",
            query: [URLQueryItem(name: "id", value: "eq.\(item.id)")],
            body: ["is_available": !item.isAvailable]
        )
        await fetchMenu()
    }

    func saveMenuItem(
        editingId: String?,
        name: String,
        category: String,
        price: Double,
        description: String?,
        imageUrl: String?,
        isAvailable: Bool,
        variants: [(name: String, price: Double)]
    ) async throws {
        let payload: [String: Any] = [
            "name": name,
            "category": category,
            "price": price,
            "description": description?.nilIfEmpty as Any? ?? NSNull(),
            "image_url": imageUrl?.nilIfEmpty as Any? ?? NSNull(),
            "is_available": isAvailable
        ]

        let savedId: String
        if let editingId {
            let updated: [MenuItem] = try await SupabaseClient.shared.patch(
                table: "menu_items",
                query: [URLQueryItem(name: "id", value: "eq.\(editingId)")],
                body: payload
            )
            savedId = updated.first?.id ?? editingId
            try await SupabaseClient.shared.delete(
                table: "menu_item_variants",
                query: [URLQueryItem(name: "menu_item_id", value: "eq.\(savedId)")]
            )
        } else {
            let inserted: [MenuItem] = try await SupabaseClient.shared.insert(
                table: "menu_items",
                body: [payload]
            )
            guard let id = inserted.first?.id else { throw SupabaseError.invalidResponse }
            savedId = id
        }

        if !variants.isEmpty {
            let variantPayload: [[String: Any]] = variants.map {
                ["menu_item_id": savedId, "name": $0.name, "price": $0.price]
            }
            let _: [MenuItemVariant] = try await SupabaseClient.shared.insert(table: "menu_item_variants", body: variantPayload)
        }
        await fetchMenu()
    }

    func deleteMenuItem(_ item: MenuItem) async throws {
        struct IdOnly: Decodable { let id: String }
        let refs: [IdOnly] = try await SupabaseClient.shared.get(
            table: "order_items",
            query: [
                URLQueryItem(name: "select", value: "id"),
                URLQueryItem(name: "menu_item_id", value: "eq.\(item.id)"),
                URLQueryItem(name: "limit", value: "1")
            ]
        )
        if !refs.isEmpty {
            throw PrinterError.message("Cannot delete \(item.name) because it appears in past orders. Mark it inactive instead.")
        }
        try await SupabaseClient.shared.delete(
            table: "menu_items",
            query: [URLQueryItem(name: "id", value: "eq.\(item.id)")]
        )
        await fetchMenu()
    }

    func addCategory(name: String) async throws {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let _: [MenuCategory] = try await SupabaseClient.shared.insert(
            table: "menu_categories",
            body: [["name": trimmed, "sort_order": categories.count]]
        )
        await fetchMenu()
    }

    func deleteCategory(name: String) async throws {
        if menuItems.contains(where: { $0.category == name }) {
            throw PrinterError.message("Cannot delete category '\(name)' while menu items belong to it.")
        }
        try await SupabaseClient.shared.delete(
            table: "menu_categories",
            query: [URLQueryItem(name: "name", value: "eq.\(name)")]
        )
        await fetchMenu()
    }
}
