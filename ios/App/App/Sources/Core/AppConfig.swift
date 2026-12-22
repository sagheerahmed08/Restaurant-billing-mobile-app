import Foundation
import UIKit

struct AppConfig {
    let supabaseURL: URL?
    let supabaseAnonKey: String
    let supportEmail: String

    static let shared = AppConfig()

    private init() {
        var loadedURL: URL?
        var loadedKey = ""
        var loadedSupport = "team@digitizes.shop"

        if let url = Bundle.main.url(forResource: "Secrets", withExtension: "plist"),
           let dict = NSDictionary(contentsOf: url) as? [String: Any] {
            if let rawURL = dict["SUPABASE_URL"] as? String, !rawURL.isEmpty {
                loadedURL = URL(string: rawURL.trimmingCharacters(in: .whitespacesAndNewlines))
            }
            if let key = dict["SUPABASE_ANON_KEY"] as? String {
                loadedKey = key.trimmingCharacters(in: .whitespacesAndNewlines)
            }
            if let support = dict["SUPPORT_EMAIL"] as? String, !support.isEmpty {
                loadedSupport = support.trimmingCharacters(in: .whitespacesAndNewlines)
            }
        }

        self.supabaseURL = loadedURL
        self.supabaseAnonKey = loadedKey
        self.supportEmail = loadedSupport
    }

    var isConfigured: Bool {
        supabaseURL != nil && !supabaseAnonKey.isEmpty
    }

    var appVersion: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.1.4"
    }

    var buildNumber: String {
        Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "6"
    }

    @MainActor
    var deviceDescription: String {
        "\(UIDevice.current.model) (\(UIDevice.current.systemName) \(UIDevice.current.systemVersion))"
    }
}
