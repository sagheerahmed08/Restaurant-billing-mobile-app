import Foundation
import SwiftUI

@MainActor
@Observable
final class ShopSettingsStore {
    var settings = ShopSettings()
    var printerSettings = PrinterSettings()
    var isLoaded = false

    private let shopCacheKey = "digibill_shop_settings"
    private let darkModeKey = "digibill.darkMode"
    private let printerKey = "digibill.printerSettings"

    var isDarkMode: Bool {
        get {
            if UserDefaults.standard.object(forKey: darkModeKey) != nil {
                return UserDefaults.standard.bool(forKey: darkModeKey)
            }
            return settings.darkMode
        }
        set {
            UserDefaults.standard.set(newValue, forKey: darkModeKey)
            settings.darkMode = newValue
        }
    }

    init() {
        loadLocalPrinterSettings()
        if let cached = UserDefaults.standard.data(forKey: shopCacheKey),
           let row = try? JSONDecoder().decode(ShopSettingsRow.self, from: cached) {
            settings = ShopSettings(from: row)
        }
    }

    func fetchSettings(staff: StaffMember?) async {
        do {
            let rows: [ShopSettingsRow] = try await SupabaseClient.shared.get(
                table: "shop_settings",
                query: [
                    URLQueryItem(name: "select", value: "*"),
                    URLQueryItem(name: "limit", value: "1")
                ]
            )
            if let first = rows.first {
                settings = ShopSettings(from: first)
                if let data = try? JSONEncoder().encode(first) {
                    UserDefaults.standard.set(data, forKey: shopCacheKey)
                }
            } else if staff?.isActive == true {
                try await seedDefaultSettings()
            }
            if UserDefaults.standard.object(forKey: darkModeKey) != nil {
                settings.darkMode = UserDefaults.standard.bool(forKey: darkModeKey)
            }
            isLoaded = true
        } catch {
            isLoaded = true
        }
    }

    func updateDarkMode(_ enabled: Bool, canSyncShop: Bool) async {
        isDarkMode = enabled
        if canSyncShop {
            try? await updateSetting(dbKey: "dark_mode", value: enabled)
        }
    }

    func updateSetting(dbKey: String, value: Any) async throws {
        let rows: [ShopSettingsRow] = try await SupabaseClient.shared.get(
            table: "shop_settings",
            query: [
                URLQueryItem(name: "select", value: "id"),
                URLQueryItem(name: "limit", value: "1")
            ]
        )
        let updated: [ShopSettingsRow]
        if let rowId = rows.first?.id {
            updated = try await SupabaseClient.shared.patch(
                table: "shop_settings",
                query: [URLQueryItem(name: "id", value: "eq.\(rowId)")],
                body: [dbKey: value]
            )
        } else {
            updated = try await SupabaseClient.shared.insert(
                table: "shop_settings",
                body: [defaultSeedPayload().merging([dbKey: value]) { _, new in new }]
            )
        }
        if let first = updated.first {
            settings = ShopSettings(from: first)
            if let data = try? JSONEncoder().encode(first) {
                UserDefaults.standard.set(data, forKey: shopCacheKey)
            }
        }
    }

    func updateShopProfile(
        shopName: String,
        address: String,
        phone: String,
        email: String,
        gstNo: String,
        currency: CurrencyConfig,
        taxRateDecimal: Double,
        whatsappPhoneNumberId: String,
        whatsappTemplateName: String,
        customFields: [String: String]
    ) async throws {
        let payload: [String: Any] = [
            "shopname": shopName,
            "address": address,
            "phone": phone,
            "email": email,
            "gstno": gstNo,
            "currency": ["name": currency.name, "symbol": currency.symbol],
            "taxrate": taxRateDecimal,
            "whatsapp_phone_number_id": whatsappPhoneNumberId,
            "whatsapp_template_name": whatsappTemplateName.nilIfEmpty ?? "bill_notification",
            "custom_fields": customFields
        ]
        try await patchWholeSettings(payload)
    }

    func updatePaymentMethods(_ config: PaymentMethodsConfig) async throws {
        try await updateSetting(dbKey: "payment_methods", value: [
            "cash": config.cash,
            "upi": config.upi,
            "split": config.split,
            "card": config.split
        ])
    }

    func savePrinterSettings() {
        if let data = try? JSONEncoder().encode(printerSettings) {
            UserDefaults.standard.set(data, forKey: printerKey)
        }
    }

    func resetPrinterDefaults() {
        printerSettings = PrinterSettings()
        savePrinterDefaultsCleanup()
    }

    private func savePrinterDefaultsCleanup() {
        UserDefaults.standard.removeObject(forKey: printerKey)
    }

    private func loadLocalPrinterSettings() {
        if let data = UserDefaults.standard.data(forKey: printerKey),
           let decoded = try? JSONDecoder().decode(PrinterSettings.self, from: data) {
            printerSettings = decoded
        }
    }

    private func patchWholeSettings(_ payload: [String: Any]) async throws {
        let rows: [ShopSettingsRow] = try await SupabaseClient.shared.get(
            table: "shop_settings",
            query: [URLQueryItem(name: "select", value: "id"), URLQueryItem(name: "limit", value: "1")]
        )
        let updated: [ShopSettingsRow]
        if let rowId = rows.first?.id {
            updated = try await SupabaseClient.shared.patch(
                table: "shop_settings",
                query: [URLQueryItem(name: "id", value: "eq.\(rowId)")],
                body: payload
            )
        } else {
            updated = try await SupabaseClient.shared.insert(
                table: "shop_settings",
                body: [defaultSeedPayload().merging(payload) { _, new in new }]
            )
        }
        if let first = updated.first {
            settings = ShopSettings(from: first)
            if let data = try? JSONEncoder().encode(first) {
                UserDefaults.standard.set(data, forKey: shopCacheKey)
            }
        }
    }

    private func seedDefaultSettings() async throws {
        let inserted: [ShopSettingsRow] = try await SupabaseClient.shared.insert(
            table: "shop_settings",
            body: [defaultSeedPayload()]
        )
        if let first = inserted.first {
            settings = ShopSettings(from: first)
        }
    }

    private func defaultSeedPayload() -> [String: Any] {
        [
            "shopname": settings.shopName,
            "address": settings.address,
            "phone": settings.phone,
            "email": settings.email,
            "gstno": settings.gstNo,
            "currency": ["name": settings.currency.name, "symbol": settings.currency.symbol],
            "taxrate": settings.taxRate,
            "dark_mode": settings.darkMode,
            "custom_fields": settings.customFields,
            "theme": settings.theme.rawValue,
            "whatsapp_phone_number_id": settings.whatsappPhoneNumberId,
            "whatsapp_template_name": settings.whatsappTemplateName
        ]
    }
}
