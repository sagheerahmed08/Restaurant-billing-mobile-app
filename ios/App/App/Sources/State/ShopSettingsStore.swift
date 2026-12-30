import Foundation
import SwiftUI

@MainActor
@Observable
final class ShopSettingsStore {
    var settings = ShopSettings()
    var printerSettings = PrinterSettings()
    var isLoaded = false

    private let shopCacheKey = "digibill_shop_settings"
    private let legacyDarkModeKey = "digibill.darkMode"
    private let darkModePrefix = "digibill.darkMode"
    private let themePrefix = "digibill.theme"
    private let printerKey = "digibill.printerSettings"
    private var activeUserId: String?

    private func darkModeKey(for userId: String?) -> String {
        if let userId, !userId.isEmpty {
            return "\(darkModePrefix).\(userId)"
        }
        return legacyDarkModeKey
    }

    private func themeKey(for userId: String?) -> String {
        if let userId, !userId.isEmpty {
            return "\(themePrefix).\(userId)"
        }
        return themePrefix
    }

    private func readUserDarkMode(for userId: String?) -> Bool? {
        let key = darkModeKey(for: userId)
        if UserDefaults.standard.object(forKey: key) != nil {
            return UserDefaults.standard.bool(forKey: key)
        }
        if UserDefaults.standard.object(forKey: legacyDarkModeKey) != nil {
            return UserDefaults.standard.bool(forKey: legacyDarkModeKey)
        }
        return nil
    }

    private func readUserTheme(for userId: String?) -> AppAccentTheme? {
        let key = themeKey(for: userId)
        if let raw = UserDefaults.standard.string(forKey: key),
           let parsed = AppAccentTheme(rawValue: raw) {
            return parsed
        }
        return nil
    }

    var isDarkMode: Bool {
        get {
            if let userDark = readUserDarkMode(for: activeUserId) {
                return userDark
            }
            return settings.darkMode
        }
        set {
            UserDefaults.standard.set(newValue, forKey: darkModeKey(for: activeUserId))
            settings.darkMode = newValue
        }
    }

    var userTheme: AppAccentTheme {
        get {
            readUserTheme(for: activeUserId) ?? settings.theme
        }
        set {
            UserDefaults.standard.set(newValue.rawValue, forKey: themeKey(for: activeUserId))
            settings.theme = newValue
        }
    }

    init() {
        loadLocalPrinterSettings()
        if let cached = UserDefaults.standard.data(forKey: shopCacheKey),
           let row = try? JSONDecoder().decode(ShopSettingsRow.self, from: cached) {
            settings = ShopSettings(from: row)
        }
        applyStoredUserPreferences()
    }

    func bindUser(_ userId: String?) {
        activeUserId = userId
        applyStoredUserPreferences()
    }

    private func applyStoredUserPreferences() {
        if let userDark = readUserDarkMode(for: activeUserId) {
            settings.darkMode = userDark
        }
        if let storedTheme = readUserTheme(for: activeUserId) {
            settings.theme = storedTheme
        }
    }

    func fetchSettings(staff: StaffMember?) async {
        if let staffId = staff?.id {
            activeUserId = staffId
        }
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
            applyStoredUserPreferences()
            isLoaded = true
        } catch {
            applyStoredUserPreferences()
            isLoaded = true
        }
    }

    func updateDarkMode(_ enabled: Bool, userId: String? = nil) {
        if let userId, !userId.isEmpty {
            activeUserId = userId
        }
        isDarkMode = enabled
    }

    func updateUserTheme(_ theme: AppAccentTheme, userId: String? = nil) {
        if let userId, !userId.isEmpty {
            activeUserId = userId
        }
        userTheme = theme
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
            applyStoredUserPreferences()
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
        customFields: [String: String],
        footerMessage: String
    ) async throws {
        var mergedCustom = customFields.filter { !$0.key.hasPrefix("__") }
        mergedCustom[ShopSettings.footerFieldKey] = footerMessage.trimmingCharacters(in: .whitespacesAndNewlines)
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
            "custom_fields": mergedCustom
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
            applyStoredUserPreferences()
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
        var seededCustom = settings.customFields.filter { !$0.key.hasPrefix("__") }
        seededCustom[ShopSettings.footerFieldKey] = settings.footerMessage
        return [
            "shopname": settings.shopName,
            "address": settings.address,
            "phone": settings.phone,
            "email": settings.email,
            "gstno": settings.gstNo,
            "currency": ["name": settings.currency.name, "symbol": settings.currency.symbol],
            "taxrate": settings.taxRate,
            "dark_mode": settings.darkMode,
            "custom_fields": seededCustom,
            "theme": settings.theme.rawValue,
            "whatsapp_phone_number_id": settings.whatsappPhoneNumberId,
            "whatsapp_template_name": settings.whatsappTemplateName
        ]
    }
}
