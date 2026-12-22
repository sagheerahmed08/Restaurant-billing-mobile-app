import Foundation

enum SupabaseError: LocalizedError {
    case notConfigured
    case unauthorized(String)
    case edgeFunction(statusCode: Int, message: String, payload: [String: Any]?)
    case postgrest(code: String?, statusCode: Int, message: String)
    case network(Error)
    case invalidResponse

    var errorDescription: String? {
        switch self {
        case .notConfigured:
            return "Supabase configuration is missing. Check Secrets.plist."
        case .unauthorized(let msg):
            return msg
        case .edgeFunction(_, let message, _):
            return message
        case .postgrest(_, _, let message):
            return message
        case .network(let err):
            return err.localizedDescription
        case .invalidResponse:
            return "Unexpected server response."
        }
    }

    var postgrestCode: String? {
        if case .postgrest(let code, _, _) = self { return code }
        return nil
    }
}

actor SupabaseClient {
    static let shared = SupabaseClient()

    private let session: URLSession
    private var currentSession: AuthSession?
    private var refreshTask: Task<AuthSession, Error>?

    private init() {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 30
        self.session = URLSession(configuration: config)

        if let saved = KeychainService.shared.loadSessionData(),
           let decoded = try? JSONDecoder().decode(AuthSession.self, from: saved) {
            self.currentSession = decoded
        }
    }

    var baseURL: URL? { AppConfig.shared.supabaseURL }
    var anonKey: String { AppConfig.shared.supabaseAnonKey }

    func storedSession() -> AuthSession? {
        currentSession
    }

    func updateStoredSession(_ newSession: AuthSession?) {
        currentSession = newSession
        if let newSession, let data = try? JSONEncoder().encode(newSession) {
            KeychainService.shared.saveSessionData(data)
        } else {
            KeychainService.shared.clearSession()
        }
    }

    // MARK: - Auth Endpoints

    func restoreAndRefreshSessionIfNeeded() async throws -> AuthSession? {
        guard let existing = currentSession else { return nil }
        let now = Date().timeIntervalSince1970
        if let expiresAt = existing.expiresAt, expiresAt - now > 90 {
            return existing
        }
        return try await refreshSession(using: existing.refreshToken)
    }

    func refreshSession(using refreshToken: String? = nil) async throws -> AuthSession {
        if let inFlight = refreshTask {
            return try await inFlight.value
        }
        let token = refreshToken ?? currentSession?.refreshToken
        guard let token, !token.isEmpty else {
            throw SupabaseError.unauthorized("Session expired. Please sign in again.")
        }

        let task = Task<AuthSession, Error> {
            defer { self.refreshTask = nil }
            let body = ["refresh_token": token]
            let auth: AuthSession = try await self.authRequest(
                path: "/auth/v1/token",
                query: [URLQueryItem(name: "grant_type", value: "refresh_token")],
                method: "POST",
                jsonBody: body,
                bearerToken: nil
            )
            var normalized = auth
            if normalized.expiresAt == nil, let expiresIn = normalized.expiresIn {
                normalized.expiresAt = Date().timeIntervalSince1970 + TimeInterval(expiresIn)
            }
            self.updateStoredSession(normalized)
            return normalized
        }
        refreshTask = task
        return try await task.value
    }

    func signInWithPassword(email: String, password: String) async throws -> AuthSession {
        let auth: AuthSession = try await authRequest(
            path: "/auth/v1/token",
            query: [URLQueryItem(name: "grant_type", value: "password")],
            method: "POST",
            jsonBody: ["email": email, "password": password],
            bearerToken: nil
        )
        var normalized = auth
        if normalized.expiresAt == nil, let expiresIn = normalized.expiresIn {
            normalized.expiresAt = Date().timeIntervalSince1970 + TimeInterval(expiresIn)
        }
        updateStoredSession(normalized)
        return normalized
    }

    func sendEmailOtp(email: String) async throws {
        let _: EmptyJSON = try await authRequest(
            path: "/auth/v1/otp",
            query: [],
            method: "POST",
            jsonBody: ["email": email, "create_user": false],
            bearerToken: nil
        )
    }

    func verifyOtp(email: String, token: String, type: String) async throws -> AuthSession {
        let auth: AuthSession = try await authRequest(
            path: "/auth/v1/verify",
            query: [],
            method: "POST",
            jsonBody: ["email": email, "token": token, "type": type],
            bearerToken: nil
        )
        var normalized = auth
        if normalized.expiresAt == nil, let expiresIn = normalized.expiresIn {
            normalized.expiresAt = Date().timeIntervalSince1970 + TimeInterval(expiresIn)
        }
        updateStoredSession(normalized)
        return normalized
    }

    func resetPasswordForEmail(email: String) async throws {
        let _: EmptyJSON = try await authRequest(
            path: "/auth/v1/recover",
            query: [],
            method: "POST",
            jsonBody: ["email": email],
            bearerToken: nil
        )
    }

    func updatePassword(newPassword: String) async throws {
        let access = try await validAccessToken()
        let _: EmptyJSON = try await authRequest(
            path: "/auth/v1/user",
            query: [],
            method: "PUT",
            jsonBody: ["password": newPassword],
            bearerToken: access
        )
    }

    func signOut(scope: String = "local") async {
        let token = currentSession?.accessToken
        if scope == "local" || scope == "global" {
            updateStoredSession(nil)
        }
        guard let token else { return }
        _ = try? await authRequestRaw(
            path: "/auth/v1/logout",
            query: [URLQueryItem(name: "scope", value: scope)],
            method: "POST",
            jsonBody: nil,
            bearerToken: token
        )
    }

    // MARK: - Valid Bearer Token

    func validAccessToken() async throws -> String {
        guard let existing = currentSession else {
            throw SupabaseError.unauthorized("Please sign in to continue.")
        }
        if let exp = existing.expiresAt, exp - Date().timeIntervalSince1970 < 60 {
            let refreshed = try await refreshSession(using: existing.refreshToken)
            return refreshed.accessToken
        }
        return existing.accessToken
    }

    // MARK: - PostgREST Requests

    func get<T: Decodable>(
        table: String,
        query: [URLQueryItem],
        range: ClosedRange<Int>? = nil
    ) async throws -> T {
        let (data, _) = try await restRequest(
            path: "/rest/v1/\(table)",
            query: query,
            method: "GET",
            jsonBody: nil,
            prefer: nil,
            range: range
        )
        return try JSONDecoder().decode(T.self, from: data)
    }

    func getWithCount<T: Decodable>(
        table: String,
        query: [URLQueryItem],
        range: ClosedRange<Int>? = nil
    ) async throws -> (items: T, count: Int) {
        let (data, http) = try await restRequest(
            path: "/rest/v1/\(table)",
            query: query,
            method: "GET",
            jsonBody: nil,
            prefer: "count=exact",
            range: range
        )
        let items = try JSONDecoder().decode(T.self, from: data)
        let totalCount = Self.parseContentRangeTotal(http.value(forHTTPHeaderField: "Content-Range")) ?? 0
        return (items, totalCount)
    }

    func headCount(table: String, query: [URLQueryItem]) async throws -> Int {
        let (_, http) = try await restRequest(
            path: "/rest/v1/\(table)",
            query: query,
            method: "HEAD",
            jsonBody: nil,
            prefer: "count=exact",
            range: nil
        )
        return Self.parseContentRangeTotal(http.value(forHTTPHeaderField: "Content-Range")) ?? 0
    }

    @discardableResult
    func insert<T: Decodable>(
        table: String,
        body: Any,
        returning: Bool = true
    ) async throws -> T {
        let (data, _) = try await restRequest(
            path: "/rest/v1/\(table)",
            query: [],
            method: "POST",
            jsonBody: body,
            prefer: returning ? "return=representation" : "return=minimal",
            range: nil
        )
        if !returning, T.self == EmptyJSON.self {
            return EmptyJSON() as! T
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    @discardableResult
    func patch<T: Decodable>(
        table: String,
        query: [URLQueryItem],
        body: Any,
        returning: Bool = true
    ) async throws -> T {
        let (data, _) = try await restRequest(
            path: "/rest/v1/\(table)",
            query: query,
            method: "PATCH",
            jsonBody: body,
            prefer: returning ? "return=representation" : "return=minimal",
            range: nil
        )
        if !returning, T.self == EmptyJSON.self {
            return EmptyJSON() as! T
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    func delete(table: String, query: [URLQueryItem]) async throws {
        let _ = try await restRequest(
            path: "/rest/v1/\(table)",
            query: query,
            method: "DELETE",
            jsonBody: nil,
            prefer: "return=minimal",
            range: nil
        )
    }

    @discardableResult
    func rpc<T: Decodable>(name: String, params: [String: Any] = [:]) async throws -> T {
        let (data, _) = try await restRequest(
            path: "/rest/v1/rpc/\(name)",
            query: [],
            method: "POST",
            jsonBody: params,
            prefer: nil,
            range: nil
        )
        if T.self == EmptyJSON.self {
            return EmptyJSON() as! T
        }
        if T.self == String.self, let raw = String(data: data, encoding: .utf8) {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.hasPrefix("\"") && trimmed.hasSuffix("\"") {
                if let unquoted = try? JSONDecoder().decode(String.self, from: data) {
                    return unquoted as! T
                }
            }
            return trimmed as! T
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    func invokeFunction(name: String, body: [String: Any]) async throws -> [String: Any] {
        guard let base = baseURL, !anonKey.isEmpty else {
            throw SupabaseError.notConfigured
        }
        let access = try await validAccessToken()
        let url = base.appendingPathComponent("functions/v1/\(name)")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(anonKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(access)", forHTTPHeaderField: "Authorization")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw SupabaseError.network(error)
        }
        guard let http = response as? HTTPURLResponse else {
            throw SupabaseError.invalidResponse
        }
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        if (200...299).contains(http.statusCode) {
            return json ?? [:]
        }
        let msg = (json?["error"] as? String)
            ?? (json?["message"] as? String)
            ?? HTTPURLResponse.localizedString(forStatusCode: http.statusCode)
        throw SupabaseError.edgeFunction(statusCode: http.statusCode, message: msg, payload: json)
    }

    // MARK: - Helpers

    private func authRequest<T: Decodable>(
        path: String,
        query: [URLQueryItem],
        method: String,
        jsonBody: Any?,
        bearerToken: String?
    ) async throws -> T {
        let (data, http) = try await authRequestRaw(
            path: path,
            query: query,
            method: method,
            jsonBody: jsonBody,
            bearerToken: bearerToken
        )
        guard (200...299).contains(http.statusCode) else {
            let msg = Self.extractAuthErrorMessage(data: data, statusCode: http.statusCode)
            throw SupabaseError.unauthorized(msg)
        }
        if T.self == EmptyJSON.self {
            return EmptyJSON() as! T
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private func authRequestRaw(
        path: String,
        query: [URLQueryItem],
        method: String,
        jsonBody: Any?,
        bearerToken: String?
    ) async throws -> (Data, HTTPURLResponse) {
        guard let base = baseURL, !anonKey.isEmpty else {
            throw SupabaseError.notConfigured
        }
        var comps = URLComponents(url: base.appendingPathComponent(path), resolvingAgainstBaseURL: false)
        if !query.isEmpty { comps?.queryItems = query }
        guard let url = comps?.url else { throw SupabaseError.invalidResponse }

        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(anonKey, forHTTPHeaderField: "apikey")
        if let bearerToken {
            req.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
        }
        if let jsonBody {
            req.httpBody = try JSONSerialization.data(withJSONObject: jsonBody)
        }

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw SupabaseError.network(error)
        }
        guard let http = response as? HTTPURLResponse else {
            throw SupabaseError.invalidResponse
        }
        return (data, http)
    }

    private func restRequest(
        path: String,
        query: [URLQueryItem],
        method: String,
        jsonBody: Any?,
        prefer: String?,
        range: ClosedRange<Int>?,
        retriedAfter401: Bool = false
    ) async throws -> (Data, HTTPURLResponse) {
        guard let base = baseURL, !anonKey.isEmpty else {
            throw SupabaseError.notConfigured
        }
        let access = try await validAccessToken()

        var comps = URLComponents(url: base.appendingPathComponent(path), resolvingAgainstBaseURL: false)
        if !query.isEmpty { comps?.queryItems = query }
        guard let url = comps?.url else { throw SupabaseError.invalidResponse }

        var req = URLRequest(url: url)
        req.httpMethod = method
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue(anonKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(access)", forHTTPHeaderField: "Authorization")
        if let prefer {
            req.setValue(prefer, forHTTPHeaderField: "Prefer")
        }
        if let range {
            req.setValue("\(range.lowerBound)-\(range.upperBound)", forHTTPHeaderField: "Range")
            req.setValue("items", forHTTPHeaderField: "Range-Unit")
        }
        if let jsonBody {
            req.httpBody = try JSONSerialization.data(withJSONObject: jsonBody)
        }

        let (data, response): (Data, URLResponse)
        do {
            (data, response) = try await session.data(for: req)
        } catch {
            throw SupabaseError.network(error)
        }
        guard let http = response as? HTTPURLResponse else {
            throw SupabaseError.invalidResponse
        }

        if http.statusCode == 401 && !retriedAfter401 {
            _ = try await refreshSession()
            return try await restRequest(
                path: path,
                query: query,
                method: method,
                jsonBody: jsonBody,
                prefer: prefer,
                range: range,
                retriedAfter401: true
            )
        }

        if !(200...299).contains(http.statusCode) {
            let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            let code = json?["code"] as? String
            let message = (json?["message"] as? String)
                ?? (json?["hint"] as? String)
                ?? HTTPURLResponse.localizedString(forStatusCode: http.statusCode)
            throw SupabaseError.postgrest(code: code, statusCode: http.statusCode, message: message)
        }
        return (data, http)
    }

    private static func parseContentRangeTotal(_ header: String?) -> Int? {
        guard let header, let slash = header.lastIndex(of: "/") else { return nil }
        let suffix = String(header[header.index(after: slash)...]).trimmingCharacters(in: .whitespaces)
        return Int(suffix)
    }

    private static func extractAuthErrorMessage(data: Data, statusCode: Int) -> String {
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        let raw = ((json?["msg"] as? String) ?? (json?["error_description"] as? String) ?? (json?["message"] as? String) ?? "").lowercased()
        if raw.contains("invalid login credentials") || raw.contains("invalid grant") {
            return "Incorrect email or password."
        }
        if raw.contains("email not confirmed") {
            return "Your email address isn't verified yet. Ask the owner to re-add or verify your account."
        }
        if raw.contains("rate limit") || statusCode == 429 {
            return "Too many attempts. Please wait a minute and try again."
        }
        if raw.contains("otp") || raw.contains("token has expired") || raw.contains("invalid token") {
            return "That verification code is invalid or has expired."
        }
        if raw.contains("same_password") || raw.contains("should be different from the old password") {
            return "Please choose a different password from your current one."
        }
        if let msg = (json?["msg"] as? String) ?? (json?["error_description"] as? String) ?? (json?["message"] as? String), !msg.isEmpty {
            return msg
        }
        return "Authentication failed (\(statusCode))."
    }
}

struct EmptyJSON: Codable {}
