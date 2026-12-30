import Foundation

// MARK: - Auth & Staff Permissions

enum StaffRole: String, Codable, CaseIterable, Identifiable {
    case owner
    case manager
    case cashier
    case server

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .owner: return "Owner"
        case .manager: return "Manager"
        case .cashier: return "Cashier"
        case .server: return "Server"
        }
    }
}

enum Capability: String {
    case ordersTake = "orders.take"
    case ordersSettle = "orders.settle"
    case ordersCloseFree = "orders.close_free"
    case menuManage = "menu.manage"
    case settingsShop = "settings.shop"
    case customersManage = "customers.manage"
    case staffView = "staff.view"
    case staffManage = "staff.manage"
    case staffRoles = "staff.roles"
    case invoiceEdit = "invoice.edit"
    case invoiceDelete = "invoice.delete"
    case invoiceVoid = "invoice.void"
    case reportsView = "reports.view"
    case reportsExport = "reports.export"
    case auditView = "audit.view"
    case settingsAccess = "settings.access"
}

enum PermissionLevel {
    case full
    case limited
    case none
}

enum PermissionMatrix {
    static func level(for staff: StaffMember?, capability: Capability) -> PermissionLevel {
        guard let staff, staff.isActive == true, let role = staff.role else {
            return .none
        }
        if capability == .invoiceEdit, role != .owner, staff.canEditInvoices == true {
            return .full
        }
        switch (capability, role) {
        case (.ordersTake, _):
            return .full
        case (.ordersSettle, .owner), (.ordersSettle, .manager), (.ordersSettle, .cashier):
            return .full
        case (.ordersSettle, .server):
            return .none

        case (.ordersCloseFree, .owner), (.ordersCloseFree, .manager):
            return .full
        case (.ordersCloseFree, .cashier):
            return .limited
        case (.ordersCloseFree, .server):
            return .none

        case (.menuManage, .owner), (.menuManage, .manager), (.menuManage, .cashier):
            return .full
        case (.menuManage, .server):
            return .none

        case (.settingsShop, .owner), (.settingsShop, .manager):
            return .full
        case (.settingsShop, .cashier), (.settingsShop, .server):
            return .none

        case (.customersManage, .owner), (.customersManage, .manager), (.customersManage, .cashier):
            return .full
        case (.customersManage, .server):
            return .limited

        case (.staffView, .owner), (.staffView, .manager):
            return .full
        case (.staffView, .cashier), (.staffView, .server):
            return .none

        case (.staffManage, .owner), (.staffRoles, .owner), (.invoiceEdit, .owner), (.invoiceDelete, .owner):
            return .full
        case (.staffManage, _), (.staffRoles, _), (.invoiceEdit, _), (.invoiceDelete, _):
            return .none

        case (.invoiceVoid, .owner), (.invoiceVoid, .manager):
            return .full
        case (.invoiceVoid, .cashier):
            return .limited
        case (.invoiceVoid, .server):
            return .none

        case (.reportsView, .owner), (.reportsView, .manager), (.reportsView, .cashier):
            return .full
        case (.reportsView, .server):
            return .none

        case (.reportsExport, .owner), (.reportsExport, .manager),
             (.auditView, .owner), (.auditView, .manager):
            return .full
        case (.reportsExport, _), (.auditView, _):
            return .none

        case (.settingsAccess, .owner), (.settingsAccess, .manager):
            return .full
        case (.settingsAccess, .cashier), (.settingsAccess, .server):
            return .limited
        }
    }

    static func can(_ staff: StaffMember?, _ capability: Capability) -> Bool {
        level(for: staff, capability: capability) != .none
    }

    static func isLimited(_ staff: StaffMember?, _ capability: Capability) -> Bool {
        level(for: staff, capability: capability) == .limited
    }
}

struct AuthSession: Codable {
    var accessToken: String
    var refreshToken: String
    var tokenType: String?
    var expiresIn: Int?
    var expiresAt: TimeInterval?
    var user: AuthUser

    enum CodingKeys: String, CodingKey {
        case accessToken = "access_token"
        case refreshToken = "refresh_token"
        case tokenType = "token_type"
        case expiresIn = "expires_in"
        case expiresAt = "expires_at"
        case user
    }
}

struct AuthUser: Codable, Hashable {
    var id: String
    var email: String?
}

struct StaffMember: Codable, Identifiable, Hashable {
    static let safeSelectColumns = "id,email,full_name,role,is_active,must_change_password,has_pin,pin_failed_attempts,pin_locked_until,can_edit_invoices,created_at"
    static let safeLegacySelectColumns = "id,email,full_name,role,is_active,must_change_password,pin_failed_attempts,pin_locked_until,can_edit_invoices,created_at"

    var id: String
    var email: String
    var fullName: String?
    var role: StaffRole?
    var isActive: Bool?
    var mustChangePassword: Bool?
    var hasPinFlag: Bool?
    var pinFailedAttempts: Int?
    var pinLockedUntil: String?
    var canEditInvoices: Bool?
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id
        case email
        case fullName = "full_name"
        case role
        case isActive = "is_active"
        case mustChangePassword = "must_change_password"
        case hasPinFlag = "has_pin"
        case pinFailedAttempts = "pin_failed_attempts"
        case pinLockedUntil = "pin_locked_until"
        case canEditInvoices = "can_edit_invoices"
        case createdAt = "created_at"
    }

    var displayName: String {
        if let name = fullName?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
            return name
        }
        return email
    }

    var hasPin: Bool {
        hasPinFlag == true
    }
}

// MARK: - Shop & Printer Settings

struct CurrencyConfig: Codable, Hashable {
    var name: String
    var symbol: String

    static let inr = CurrencyConfig(name: "INR", symbol: "₹")
    static let allSupported: [CurrencyConfig] = [
        CurrencyConfig(name: "INR", symbol: "₹"),
        CurrencyConfig(name: "USD", symbol: "$"),
        CurrencyConfig(name: "EUR", symbol: "€"),
        CurrencyConfig(name: "GBP", symbol: "£"),
        CurrencyConfig(name: "JPY", symbol: "¥")
    ]
}

struct PaymentMethodsConfig: Codable, Hashable {
    var cash: Bool
    var upi: Bool
    var split: Bool

    static let allEnabled = PaymentMethodsConfig(cash: true, upi: true, split: true)

    init(cash: Bool, upi: Bool, split: Bool) {
        self.cash = cash
        self.upi = upi
        self.split = split
    }

    enum CodingKeys: String, CodingKey {
        case cash, upi, split, card
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.cash = try c.decodeIfPresent(Bool.self, forKey: .cash) ?? true
        self.upi = try c.decodeIfPresent(Bool.self, forKey: .upi) ?? true
        let fallbackCard = try c.decodeIfPresent(Bool.self, forKey: .card) ?? true
        self.split = try c.decodeIfPresent(Bool.self, forKey: .split) ?? fallbackCard
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(cash, forKey: .cash)
        try c.encode(upi, forKey: .upi)
        try c.encode(split, forKey: .split)
        try c.encode(split, forKey: .card)
    }

    var enabledMethods: [PaymentMethod] {
        var list: [PaymentMethod] = []
        if cash { list.append(.cash) }
        if upi { list.append(.upi) }
        if split { list.append(.split) }
        return list.isEmpty ? [.cash] : list
    }

    var defaultMethod: PaymentMethod {
        enabledMethods.contains(.upi) ? .upi : (enabledMethods.first ?? .upi)
    }
}

struct ShopSettingsRow: Codable {
    var id: String?
    var shopname: String?
    var address: String?
    var phone: String?
    var email: String?
    var ownerEmail: String?
    var gstno: String?
    var currency: CurrencyConfig?
    var taxrate: Double?
    var darkMode: Bool?
    var customFields: [String: String]?
    var theme: String?
    var whatsappPhoneNumberId: String?
    var whatsappTemplateName: String?
    var paymentMethods: PaymentMethodsConfig?

    enum CodingKeys: String, CodingKey {
        case id, shopname, address, phone, email, gstno, currency, taxrate, theme
        case ownerEmail = "owner_email"
        case darkMode = "dark_mode"
        case customFields = "custom_fields"
        case whatsappPhoneNumberId = "whatsapp_phone_number_id"
        case whatsappTemplateName = "whatsapp_template_name"
        case paymentMethods = "payment_methods"
    }
}

struct ShopSettings: Equatable {
    static let footerFieldKey = "__footer_message"
    static let defaultFooterMessage = "Thank you for dining with us!"

    var id: String?
    var shopName: String = "My Restaurant"
    var address: String = ""
    var phone: String = ""
    var email: String = ""
    var ownerEmail: String = ""
    var gstNo: String = ""
    var currency: CurrencyConfig = .inr
    var taxRate: Double = 0.05
    var darkMode: Bool = false
    var customFields: [String: String] = [:]
    var footerMessage: String = ShopSettings.defaultFooterMessage
    var theme: AppAccentTheme = .default
    var whatsappPhoneNumberId: String = ""
    var whatsappTemplateName: String = "bill_notification"
    var paymentMethods: PaymentMethodsConfig = .allEnabled

    init() {}

    init(from row: ShopSettingsRow) {
        self.id = row.id
        self.shopName = row.shopname?.nilIfEmpty ?? "My Restaurant"
        self.address = row.address?.nilIfEmpty ?? ""
        self.phone = row.phone?.nilIfEmpty ?? ""
        self.email = row.email?.nilIfEmpty ?? ""
        self.ownerEmail = row.ownerEmail?.nilIfEmpty ?? ""
        self.gstNo = row.gstno?.nilIfEmpty ?? ""
        self.currency = row.currency ?? .inr
        self.taxRate = row.taxrate ?? 0.05
        self.darkMode = row.darkMode ?? false
        let rawCustom = row.customFields ?? [:]
        if let storedFooter = rawCustom[Self.footerFieldKey] {
            self.footerMessage = storedFooter.trimmingCharacters(in: .whitespacesAndNewlines)
        } else {
            self.footerMessage = Self.defaultFooterMessage
        }
        self.customFields = rawCustom.reduce(into: [:]) { acc, pair in
            guard !pair.key.hasPrefix("__") else { return }
            if let k = pair.key.nilIfEmpty, let v = pair.value.nilIfEmpty {
                acc[k] = v
            }
        }
        self.theme = AppAccentTheme(rawValue: row.theme ?? "default") ?? .default
        self.whatsappPhoneNumberId = row.whatsappPhoneNumberId?.nilIfEmpty ?? ""
        self.whatsappTemplateName = row.whatsappTemplateName?.nilIfEmpty ?? "bill_notification"
        self.paymentMethods = row.paymentMethods ?? .allEnabled
    }
}

enum PrintMethod: String, Codable, CaseIterable, Identifiable {
    case system
    case bluetooth

    var id: String { rawValue }
    var displayName: String {
        switch self {
        case .system: return "AirPrint / System Print"
        case .bluetooth: return "Bluetooth Thermal (ESC/POS)"
        }
    }
}

enum PaperSize: String, Codable, CaseIterable, Identifiable {
    case mm58 = "58mm"
    case mm80 = "80mm"
    case a4 = "a4"

    var id: String { rawValue }
    var displayName: String {
        switch self {
        case .mm58: return "58mm Thermal"
        case .mm80: return "80mm Thermal"
        case .a4: return "A4 Standard"
        }
    }

    var thermalColumns: Int {
        self == .mm58 ? 32 : 48
    }

    var airPrintPointWidth: CGFloat {
        switch self {
        case .mm58: return 164
        case .mm80: return 227
        case .a4: return 595
        }
    }
}

enum PrinterTextSize: String, Codable, CaseIterable, Identifiable {
    case small
    case normal
    case large

    var id: String { rawValue }
    var displayName: String {
        rawValue.capitalized
    }
}

struct PrinterSettings: Codable, Equatable {
    var printMethod: PrintMethod = .system
    var paperSize: PaperSize = .mm80
    var textSize: PrinterTextSize = .normal
    var copies: Int = 1
    var autoPrint: Bool = false
    var bluetoothDeviceAddress: String?
    var bluetoothDeviceName: String?
}

struct DiscoveredPrinter: Identifiable, Hashable {
    let address: String
    let name: String
    let isLikelyPrinter: Bool

    var id: String { address }
}

// MARK: - Menu

struct MenuCategory: Codable, Identifiable, Hashable {
    var id: String
    var name: String
    var sortOrder: Int?
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id, name
        case sortOrder = "sort_order"
        case createdAt = "created_at"
    }

    static func isOtherName(_ name: String) -> Bool {
        name.trimmingCharacters(in: .whitespacesAndNewlines)
            .caseInsensitiveCompare("other") == .orderedSame
    }

    static func sortedAZOtherLast(_ categories: [MenuCategory]) -> [MenuCategory] {
        categories.sorted { lhs, rhs in
            let lOther = isOtherName(lhs.name)
            let rOther = isOtherName(rhs.name)
            if lOther != rOther { return !lOther }
            return lhs.name.trimmingCharacters(in: .whitespacesAndNewlines)
                .localizedCaseInsensitiveCompare(rhs.name.trimmingCharacters(in: .whitespacesAndNewlines)) == .orderedAscending
        }
    }

    static func orderedFilterNames(
        categories: [MenuCategory],
        items: [MenuItem],
        onlyAvailable: Bool = false
    ) -> [String] {
        let sorted = sortedAZOtherLast(categories)
        let known = Set(sorted.map(\.name))
        let hasUncategorized = items.contains { (!onlyAvailable || $0.isAvailable) && !known.contains($0.category) }
        var names = ["All"] + sorted.map(\.name)
        if hasUncategorized && !names.contains(where: { isOtherName($0) }) {
            names.append("Other")
        }
        return names
    }
}

struct MenuItemVariant: Codable, Identifiable, Hashable {
    var id: String
    var menuItemId: String?
    var name: String
    var price: Double
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id
        case menuItemId = "menu_item_id"
        case name
        case price
        case createdAt = "created_at"
    }
}

struct MenuItem: Codable, Identifiable, Hashable {
    var id: String
    var name: String
    var category: String
    var price: Double
    var description: String?
    var imageUrl: String?
    var isAvailable: Bool
    var createdAt: String?
    var variants: [MenuItemVariant]?

    enum CodingKeys: String, CodingKey {
        case id, name, category, price, description
        case imageUrl = "image_url"
        case isAvailable = "is_available"
        case createdAt = "created_at"
        case variants = "menu_item_variants"
    }

    var sortedVariants: [MenuItemVariant] {
        (variants ?? []).sorted { $0.price < $1.price }
    }

    var displayStartingPrice: Double {
        if let first = sortedVariants.first {
            return first.price
        }
        return price
    }
}

// MARK: - Customers

struct Customer: Codable, Identifiable, Hashable {
    var id: String
    var name: String
    var phone: String
    var email: String?
    var createdAt: String?
    var updatedAt: String?

    enum CodingKeys: String, CodingKey {
        case id, name, phone, email
        case createdAt = "created_at"
        case updatedAt = "updated_at"
    }
}

struct CustomerOrderBrief: Codable, Hashable {
    var totalAmount: Double?
    var status: String?

    enum CodingKeys: String, CodingKey {
        case totalAmount = "total_amount"
        case status
    }
}

struct CustomerWithOrders: Codable, Identifiable, Hashable {
    var id: String
    var name: String
    var phone: String
    var email: String?
    var createdAt: String?
    var updatedAt: String?
    var orders: [CustomerOrderBrief]?

    enum CodingKeys: String, CodingKey {
        case id, name, phone, email, orders
        case createdAt = "created_at"
        case updatedAt = "updated_at"
    }

    var paidOrdersCount: Int {
        (orders ?? []).filter { $0.status == "paid" }.count
    }

    var totalSpent: Double {
        Formatters.roundMoney(
            (orders ?? [])
                .filter { $0.status == "paid" }
                .reduce(0) { $0 + ($1.totalAmount ?? 0) }
        )
    }

    var asCustomer: Customer {
        Customer(id: id, name: name, phone: phone, email: email, createdAt: createdAt, updatedAt: updatedAt)
    }
}

// MARK: - Orders & Billing

enum OrderType: String, Codable, CaseIterable, Identifiable {
    case dineIn = "dine_in"
    case takeaway = "takeaway"

    var id: String { rawValue }
    var displayName: String {
        switch self {
        case .dineIn: return "Dine In"
        case .takeaway: return "Take Away"
        }
    }
}

enum OrderStatus: String, Codable, CaseIterable {
    case open
    case paid
    case cancelled
}

enum FulfillmentStatus: String, Codable, CaseIterable {
    case pending
    case preparing
    case ready
    case completed
    case cancelled

    var displayName: String {
        switch self {
        case .pending: return "Queued"
        case .preparing: return "Preparing"
        case .ready: return "Ready"
        case .completed: return "Completed"
        case .cancelled: return "Cancelled"
        }
    }
}

enum DiscountType: String, Codable, CaseIterable, Identifiable {
    case flat
    case percent

    var id: String { rawValue }
}

enum PaymentMethod: String, Codable, CaseIterable, Identifiable {
    case cash = "CASH"
    case upi = "UPI"
    case split = "SPLIT"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .cash: return "Cash"
        case .upi: return "UPI"
        case .split: return "Split"
        }
    }

    var iconName: String {
        switch self {
        case .cash: return "banknote"
        case .upi: return "iphone.gen3"
        case .split: return "square.split.2x1"
        }
    }

    static func formatSplit(cash: Double, upi: Double) -> String {
        let posix = Locale(identifier: "en_US_POSIX")
        let cashStr = String(format: "%.2f", locale: posix, max(0, cash))
        let upiStr = String(format: "%.2f", locale: posix, max(0, upi))
        return "SPLIT (CASH \(cashStr) + UPI \(upiStr))"
    }

    static func extractAmount(after label: String, in raw: String) -> Double? {
        let pattern = "(?i)\\b\(NSRegularExpression.escapedPattern(for: label))\\s+([0-9]+(?:\\.[0-9]+)?)"
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return nil }
        let ns = raw as NSString
        guard let match = regex.firstMatch(in: raw, range: NSRange(location: 0, length: ns.length)),
              match.numberOfRanges >= 2 else { return nil }
        return Double(ns.substring(with: match.range(at: 1)))
    }
}

struct OrderPaymentBreakdown: Hashable {
    let primaryMethod: String
    let isSplit: Bool
    let cashAmount: Double
    let upiAmount: Double
    let cardAmount: Double

    var displayTitle: String {
        if isSplit { return "Split (Cash + UPI)" }
        switch primaryMethod.uppercased() {
        case "CASH": return "Cash"
        case "UPI": return "UPI"
        case "CARD": return "Card"
        default: return primaryMethod.isEmpty ? "Cash" : primaryMethod
        }
    }
}

struct OrderItemCountWrapper: Codable, Hashable {
    var count: Int
}

struct OrderItem: Codable, Identifiable, Hashable {
    var id: String
    var orderId: String?
    var menuItemId: String?
    var itemName: String
    var variantName: String?
    var unitPrice: Double
    var quantity: Int
    var totalPrice: Double
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id
        case orderId = "order_id"
        case menuItemId = "menu_item_id"
        case itemName = "item_name"
        case variantName = "variant_name"
        case unitPrice = "unit_price"
        case quantity
        case totalPrice = "total_price"
        case createdAt = "created_at"
    }

    var displayTitle: String {
        if let variant = variantName?.nilIfEmpty {
            return "\(itemName) (\(variant))"
        }
        return itemName
    }
}

struct Order: Codable, Identifiable, Hashable {
    var id: String
    var tableId: String?
    var tableName: String?
    var orderType: String?
    var status: String
    var fulfillmentStatus: String?
    var invoiceNumber: String?
    var customerId: String?
    var customerName: String?
    var customerPhone: String?
    var subtotal: Double?
    var discountType: String?
    var discountValue: Double?
    var discountAmount: Double?
    var taxAmount: Double?
    var totalAmount: Double
    var paymentMethod: String?
    var amountReceived: Double?
    var whatsappStatus: String?
    var createdAt: String?
    var closedAt: String?
    var updatedAt: String?
    var customer: Customer?
    var orderItems: [OrderItem]?
    var orderItemsCountWrapper: [OrderItemCountWrapper]?

    enum CodingKeys: String, CodingKey {
        case id
        case tableId = "table_id"
        case tableName = "table_name"
        case orderType = "order_type"
        case status
        case fulfillmentStatus = "fulfillment_status"
        case invoiceNumber = "invoice_number"
        case customerId = "customer_id"
        case customerName = "customer_name"
        case customerPhone = "customer_phone"
        case subtotal
        case discountType = "discount_type"
        case discountValue = "discount_value"
        case discountAmount = "discount_amount"
        case taxAmount = "tax_amount"
        case totalAmount = "total_amount"
        case paymentMethod = "payment_method"
        case amountReceived = "amount_received"
        case whatsappStatus = "whatsapp_status"
        case createdAt = "created_at"
        case closedAt = "closed_at"
        case updatedAt = "updated_at"
        case customer
        case orderItems = "order_items"
    }

    // Separate decoder handling PostgREST polymorphic `order_items` (either full items array or `[{ "count": N }]`)
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        tableId = try c.decodeIfPresent(String.self, forKey: .tableId)
        tableName = try c.decodeIfPresent(String.self, forKey: .tableName)
        orderType = try c.decodeIfPresent(String.self, forKey: .orderType)
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "open"
        fulfillmentStatus = try c.decodeIfPresent(String.self, forKey: .fulfillmentStatus)
        invoiceNumber = try c.decodeIfPresent(String.self, forKey: .invoiceNumber)
        customerId = try c.decodeIfPresent(String.self, forKey: .customerId)
        customerName = try c.decodeIfPresent(String.self, forKey: .customerName)
        customerPhone = try c.decodeIfPresent(String.self, forKey: .customerPhone)
        subtotal = try c.decodeIfPresent(Double.self, forKey: .subtotal)
        discountType = try c.decodeIfPresent(String.self, forKey: .discountType)
        discountValue = try c.decodeIfPresent(Double.self, forKey: .discountValue)
        discountAmount = try c.decodeIfPresent(Double.self, forKey: .discountAmount)
        taxAmount = try c.decodeIfPresent(Double.self, forKey: .taxAmount)
        totalAmount = try c.decodeIfPresent(Double.self, forKey: .totalAmount) ?? 0
        paymentMethod = try c.decodeIfPresent(String.self, forKey: .paymentMethod)
        amountReceived = try c.decodeIfPresent(Double.self, forKey: .amountReceived)
        whatsappStatus = try c.decodeIfPresent(String.self, forKey: .whatsappStatus)
        createdAt = try c.decodeIfPresent(String.self, forKey: .createdAt)
        closedAt = try c.decodeIfPresent(String.self, forKey: .closedAt)
        updatedAt = try c.decodeIfPresent(String.self, forKey: .updatedAt)
        customer = try c.decodeIfPresent(Customer.self, forKey: .customer)

        if let items = try? c.decodeIfPresent([OrderItem].self, forKey: .orderItems) {
            orderItems = items
            orderItemsCountWrapper = nil
        } else if let counts = try? c.decodeIfPresent([OrderItemCountWrapper].self, forKey: .orderItems) {
            orderItems = nil
            orderItemsCountWrapper = counts
        } else {
            orderItems = nil
            orderItemsCountWrapper = nil
        }
    }

    init(
        id: String,
        tableId: String? = nil,
        tableName: String? = nil,
        orderType: String? = nil,
        status: String,
        fulfillmentStatus: String? = nil,
        invoiceNumber: String? = nil,
        customerId: String? = nil,
        customerName: String? = nil,
        customerPhone: String? = nil,
        subtotal: Double? = nil,
        discountType: String? = nil,
        discountValue: Double? = nil,
        discountAmount: Double? = nil,
        taxAmount: Double? = nil,
        totalAmount: Double,
        paymentMethod: String? = nil,
        amountReceived: Double? = nil,
        whatsappStatus: String? = nil,
        createdAt: String? = nil,
        closedAt: String? = nil,
        updatedAt: String? = nil,
        customer: Customer? = nil,
        orderItems: [OrderItem]? = nil
    ) {
        self.id = id
        self.tableId = tableId
        self.tableName = tableName
        self.orderType = orderType
        self.status = status
        self.fulfillmentStatus = fulfillmentStatus
        self.invoiceNumber = invoiceNumber
        self.customerId = customerId
        self.customerName = customerName
        self.customerPhone = customerPhone
        self.subtotal = subtotal
        self.discountType = discountType
        self.discountValue = discountValue
        self.discountAmount = discountAmount
        self.taxAmount = taxAmount
        self.totalAmount = totalAmount
        self.paymentMethod = paymentMethod
        self.amountReceived = amountReceived
        self.whatsappStatus = whatsappStatus
        self.createdAt = createdAt
        self.closedAt = closedAt
        self.updatedAt = updatedAt
        self.customer = customer
        self.orderItems = orderItems
        self.orderItemsCountWrapper = nil
    }

    var resolvedOrderType: OrderType {
        orderType == OrderType.takeaway.rawValue ? .takeaway : .dineIn
    }

    var resolvedFulfillment: FulfillmentStatus {
        FulfillmentStatus(rawValue: fulfillmentStatus ?? "") ?? (status == "paid" ? .completed : .pending)
    }

    var itemsCount: Int {
        if let items = orderItems {
            return items.reduce(0) { $0 + $1.quantity }
        }
        return orderItemsCountWrapper?.first?.count ?? 0
    }

    var displayGuestName: String {
        customer?.name.nilIfEmpty ?? customerName?.nilIfEmpty ?? "Walk-in customer"
    }

    var isEditedAfterClose: Bool {
        guard status == "paid", let updated = Formatters.parseDate(updatedAt) else { return false }
        guard let closed = Formatters.parseDate(closedAt) else { return true }
        return updated.timeIntervalSince(closed) > 15
    }

    var paymentBreakdown: OrderPaymentBreakdown {
        let raw = (paymentMethod ?? "CASH").trimmingCharacters(in: .whitespacesAndNewlines)
        let upper = raw.uppercased()
        if upper.hasPrefix("SPLIT") {
            let parsedCash = PaymentMethod.extractAmount(after: "CASH", in: raw)
            let parsedUpi = PaymentMethod.extractAmount(after: "UPI", in: raw)
            if let c = parsedCash, let u = parsedUpi {
                return OrderPaymentBreakdown(
                    primaryMethod: "SPLIT",
                    isSplit: true,
                    cashAmount: Formatters.roundMoney(c),
                    upiAmount: Formatters.roundMoney(u),
                    cardAmount: 0
                )
            }
            let fallbackCash = Formatters.roundMoney(min(totalAmount, max(0, amountReceived ?? 0)))
            let fallbackUpi = Formatters.roundMoney(max(0, totalAmount - fallbackCash))
            return OrderPaymentBreakdown(
                primaryMethod: "SPLIT",
                isSplit: true,
                cashAmount: fallbackCash,
                upiAmount: fallbackUpi,
                cardAmount: 0
            )
        }
        switch upper {
        case "CASH":
            return OrderPaymentBreakdown(primaryMethod: "CASH", isSplit: false, cashAmount: totalAmount, upiAmount: 0, cardAmount: 0)
        case "UPI":
            return OrderPaymentBreakdown(primaryMethod: "UPI", isSplit: false, cashAmount: 0, upiAmount: totalAmount, cardAmount: 0)
        case "CARD":
            return OrderPaymentBreakdown(primaryMethod: "CARD", isSplit: false, cashAmount: 0, upiAmount: 0, cardAmount: totalAmount)
        default:
            return OrderPaymentBreakdown(primaryMethod: upper.isEmpty ? "CASH" : upper, isSplit: false, cashAmount: 0, upiAmount: 0, cardAmount: 0)
        }
    }
}

struct CartItem: Identifiable, Hashable {
    var menuItemId: String
    var itemName: String
    var variantName: String?
    var unitPrice: Double
    var quantity: Int

    var id: String {
        "\(menuItemId)__\(variantName ?? "")"
    }

    var totalPrice: Double {
        Formatters.roundMoney(unitPrice * Double(quantity))
    }
}

struct ComputedOrderTotals: Equatable {
    var subtotal: Double
    var discountAmount: Double
    var taxAmount: Double
    var totalAmount: Double
}

struct ReportOrderItemRow: Codable, Identifiable {
    struct OrderRef: Codable {
        var status: String?
        var closedAt: String?
        var invoiceNumber: String?
        var orderType: String?
        var tableName: String?

        enum CodingKeys: String, CodingKey {
            case status
            case closedAt = "closed_at"
            case invoiceNumber = "invoice_number"
            case orderType = "order_type"
            case tableName = "table_name"
        }
    }

    var id: String
    var orderId: String?
    var quantity: Int?
    var unitPrice: Double?
    var totalPrice: Double?
    var itemName: String?
    var variantName: String?
    var createdAt: String?
    var orders: OrderRef?

    enum CodingKeys: String, CodingKey {
        case id
        case orderId = "order_id"
        case quantity
        case unitPrice = "unit_price"
        case totalPrice = "total_price"
        case itemName = "item_name"
        case variantName = "variant_name"
        case createdAt = "created_at"
        case orders
    }
}

// MARK: - Audit Log

enum AuditCategory: String, CaseIterable, Identifiable {
    case all = ""
    case auth = "auth."
    case invoice = "invoice."
    case staff = "staff."
    case pos = "pos."

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .all: return "All"
        case .auth: return "Auth"
        case .invoice: return "Invoices"
        case .staff: return "Staff"
        case .pos: return "POS PIN"
        }
    }
}

struct AuditLogEntry: Codable, Identifiable, Hashable {
    var id: String
    var eventType: String
    var actorEmail: String?
    var targetEmail: String?
    var metadata: [String: JSONValue]?
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id
        case eventType = "event_type"
        case actorEmail = "actor_email"
        case targetEmail = "target_email"
        case metadata
        case createdAt = "created_at"
    }
}

enum JSONValue: Codable, Hashable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case array([JSONValue])
    case object([String: JSONValue])
    case null

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let b = try? container.decode(Bool.self) {
            self = .bool(b)
        } else if let n = try? container.decode(Double.self) {
            self = .number(n)
        } else if let s = try? container.decode(String.self) {
            self = .string(s)
        } else if let a = try? container.decode([JSONValue].self) {
            self = .array(a)
        } else if let o = try? container.decode([String: JSONValue].self) {
            self = .object(o)
        } else {
            self = .null
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let s): try container.encode(s)
        case .number(let n): try container.encode(n)
        case .bool(let b): try container.encode(b)
        case .array(let a): try container.encode(a)
        case .object(let o): try container.encode(o)
        case .null: try container.encodeNil()
        }
    }

    var readableString: String {
        switch self {
        case .string(let s): return s
        case .number(let n):
            return n.truncatingRemainder(dividingBy: 1) == 0 ? String(Int(n)) : String(format: "%.2f", n)
        case .bool(let b): return b ? "true" : "false"
        case .array(let a): return "[\(a.map(\.readableString).joined(separator: ", "))]"
        case .object(let o): return o.map { "\($0.key): \($0.value.readableString)" }.sorted().joined(separator: ", ")
        case .null: return "null"
        }
    }
}

extension String {
    var nilIfEmpty: String? {
        let trimmed = trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }
}
