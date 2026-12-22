import Foundation
import Security

final class KeychainService: @unchecked Sendable {
    static let shared = KeychainService()

    private let serviceName = "com.digibill.app.auth"
    private let sessionKey = "supabase_session_json"
    private let rememberMeKey = "digibill.rememberMe"
    private let lastEmailKey = "digibill.lastEmail"

    private let lock = NSLock()
    private var ephemeralSessionData: Data?

    private init() {}

    var isRememberMeEnabled: Bool {
        get {
            if let raw = UserDefaults.standard.string(forKey: rememberMeKey) {
                return raw != "false"
            }
            return true
        }
        set {
            UserDefaults.standard.set(newValue ? "true" : "false", forKey: rememberMeKey)
            if !newValue {
                deleteKeychainItem(for: sessionKey)
                UserDefaults.standard.removeObject(forKey: lastEmailKey)
            }
        }
    }

    var lastEmail: String {
        get {
            guard isRememberMeEnabled else { return "" }
            return UserDefaults.standard.string(forKey: lastEmailKey) ?? ""
        }
        set {
            if isRememberMeEnabled, !newValue.isEmpty {
                UserDefaults.standard.set(newValue, forKey: lastEmailKey)
            } else {
                UserDefaults.standard.removeObject(forKey: lastEmailKey)
            }
        }
    }

    func saveSessionData(_ data: Data) {
        lock.lock()
        defer { lock.unlock() }
        if isRememberMeEnabled {
            ephemeralSessionData = data
            writeKeychainItem(data, for: sessionKey)
        } else {
            ephemeralSessionData = data
            deleteKeychainItem(for: sessionKey)
        }
    }

    func loadSessionData() -> Data? {
        lock.lock()
        defer { lock.unlock() }
        if isRememberMeEnabled {
            if let stored = readKeychainItem(for: sessionKey) {
                ephemeralSessionData = stored
                return stored
            }
        }
        return ephemeralSessionData
    }

    func clearSession() {
        lock.lock()
        defer { lock.unlock() }
        ephemeralSessionData = nil
        deleteKeychainItem(for: sessionKey)
    }

    // MARK: - Private Security Helpers

    private func readKeychainItem(for account: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else {
            return nil
        }
        return data
    }

    private func writeKeychainItem(_ data: Data, for account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: account
        ]
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        let status = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            var newItem = query
            newItem[kSecValueData as String] = data
            newItem[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(newItem as CFDictionary, nil)
        }
    }

    private func deleteKeychainItem(for account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: serviceName,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }
}
