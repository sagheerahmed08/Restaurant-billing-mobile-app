import Foundation
import SwiftUI

@MainActor
@Observable
final class AuthStore {
    var session: AuthSession?
    var staff: StaffMember?
    var isInitializing = true
    var loaderCompleted = false
    var staffError: String?
    var sessionNotice: String?
    var isPasswordRecovery = false
    var isPosLocked = false

    var posIdleMinutes: Int {
        get {
            let stored = UserDefaults.standard.integer(forKey: "digibill.posIdleMinutes")
            return [0, 2, 5, 15].contains(stored) ? stored : 0
        }
        set {
            UserDefaults.standard.set(newValue, forKey: "digibill.posIdleMinutes")
            scheduleIdleTimer()
        }
    }

    private let staffCacheKey = "digibill_staff_cache"
    private var idleTimer: Timer?
    private var lastActivityTimestamp: Date = .distantPast

    var isActiveStaff: Bool {
        staff?.isActive == true && staff?.role != nil
    }

    var isOwner: Bool {
        isActiveStaff && staff?.role == .owner
    }

    var mustChangePassword: Bool {
        isPasswordRecovery || (staff?.mustChangePassword == true)
    }

    var hasPosPin: Bool {
        staff?.hasPin == true
    }

    func can(_ capability: Capability) -> Bool {
        PermissionMatrix.can(staff, capability)
    }

    func isLimited(_ capability: Capability) -> Bool {
        PermissionMatrix.isLimited(staff, capability)
    }

    func initialize() async {
        isInitializing = true
        defer { isInitializing = false }

        do {
            guard let restored = try await SupabaseClient.shared.restoreAndRefreshSessionIfNeeded() else {
                session = nil
                staff = nil
                return
            }
            session = restored
            if let cached = loadCachedStaff(expectedUserId: restored.user.id) {
                staff = cached
                RealtimeService.shared.connect(userId: restored.user.id, accessToken: restored.accessToken)
                Task { [weak self] in
                    await self?.loadStaff(userId: restored.user.id, silent: true)
                }
            } else {
                await loadStaff(userId: restored.user.id, silent: false)
                if let active = session {
                    RealtimeService.shared.connect(userId: active.user.id, accessToken: active.accessToken)
                }
            }
            scheduleIdleTimer()
        } catch {
            session = nil
            staff = nil
            clearLocalUserCaches()
        }
    }

    func loadStaff(userId: String, silent: Bool = false) async {
        if !silent {
            staffError = nil
        }
        do {
            let rows: [StaffMember]
            do {
                rows = try await SupabaseClient.shared.get(
                    table: "staff",
                    query: [
                        URLQueryItem(name: "select", value: StaffMember.safeSelectColumns),
                        URLQueryItem(name: "id", value: "eq.\(userId)"),
                        URLQueryItem(name: "limit", value: "1")
                    ]
                )
            } catch let SupabaseError.postgrest(code, _, message) where code == "42703" || code == "PGRST204" || message.localizedCaseInsensitiveContains("has_pin") {
                rows = try await SupabaseClient.shared.get(
                    table: "staff",
                    query: [
                        URLQueryItem(name: "select", value: StaffMember.safeLegacySelectColumns),
                        URLQueryItem(name: "id", value: "eq.\(userId)"),
                        URLQueryItem(name: "limit", value: "1")
                    ]
                )
            }
            let fetched = rows.first
            if fetched == nil || fetched?.isActive != true {
                if fetched?.isActive == false {
                    await handleDeactivation("Your account was deactivated — contact the owner.")
                    return
                }
            }
            staff = fetched
            staffError = nil
            if let fetched, fetched.isActive == true, fetched.role != nil, fetched.mustChangePassword != true {
                saveCachedStaff(fetched)
            } else {
                UserDefaults.standard.removeObject(forKey: staffCacheKey)
            }
            scheduleIdleTimer()
        } catch {
            if !silent || staff == nil {
                staffError = error.localizedDescription
            }
        }
    }

    func signInWithPassword(email: String, password: String, rememberMe: Bool) async throws {
        KeychainService.shared.isRememberMeEnabled = rememberMe
        let newSession = try await SupabaseClient.shared.signInWithPassword(email: email, password: password)
        if rememberMe {
            KeychainService.shared.lastEmail = email
        }
        sessionNotice = nil
        session = newSession
        await loadStaff(userId: newSession.user.id, silent: false)
        RealtimeService.shared.connect(userId: newSession.user.id, accessToken: newSession.accessToken)
        Task { await logAudit(eventType: "auth.signed_in", metadata: ["method": "password", "platform": "ios"]) }
    }

    func verifyEmailOtp(email: String, code: String, rememberMe: Bool, isRecovery: Bool) async throws {
        KeychainService.shared.isRememberMeEnabled = rememberMe
        let type = isRecovery ? "recovery" : "email"
        let newSession = try await SupabaseClient.shared.verifyOtp(email: email, token: code, type: type)
        if rememberMe {
            KeychainService.shared.lastEmail = email
        }
        sessionNotice = nil
        isPasswordRecovery = isRecovery
        session = newSession
        await loadStaff(userId: newSession.user.id, silent: false)
        RealtimeService.shared.connect(userId: newSession.user.id, accessToken: newSession.accessToken)
        if !isRecovery {
            Task { await logAudit(eventType: "auth.signed_in", metadata: ["method": "otp", "platform": "ios"]) }
        }
    }

    func completePasswordReset(newPassword: String) async throws {
        try await SupabaseClient.shared.updatePassword(newPassword: newPassword)
        await SupabaseClient.shared.signOut(scope: "others")
        _ = try? await SupabaseClient.shared.invokeFunction(
            name: "send-security-email",
            body: [
                "event": "password_changed",
                "device": AppConfig.shared.deviceDescription
            ]
        )
        let _: EmptyJSON? = try? await SupabaseClient.shared.rpc(name: "clear_must_change_password")
        isPasswordRecovery = false
        if let uid = session?.user.id {
            await loadStaff(userId: uid, silent: false)
        }
    }

    func verifyPin(_ pin: String) async throws -> (ok: Bool, reason: String?, attemptsRemaining: Int?, lockedUntil: String?) {
        guard staff?.id != nil else {
            return (false, "no_staff", nil, nil)
        }
        do {
            let res = try await SupabaseClient.shared.invokeFunction(
                name: "verify-pin",
                body: ["pin": pin]
            )
            if (res["ok"] as? Bool) == true {
                isPosLocked = false
                scheduleIdleTimer()
                return (true, nil, nil, nil)
            }
            return (
                false,
                res["reason"] as? String,
                res["attempts_remaining"] as? Int,
                res["locked_until"] as? String
            )
        } catch let SupabaseError.edgeFunction(_, message, payload) {
            return (
                false,
                (payload?["reason"] as? String) ?? message,
                payload?["attempts_remaining"] as? Int,
                payload?["locked_until"] as? String
            )
        }
    }

    func lockPosNow() {
        guard hasPosPin else { return }
        idleTimer?.invalidate()
        isPosLocked = true
    }

    func recordUserActivity() {
        let now = Date()
        guard now.timeIntervalSince(lastActivityTimestamp) >= 5 else { return }
        lastActivityTimestamp = now
        scheduleIdleTimer()
    }

    func scheduleIdleTimer() {
        idleTimer?.invalidate()
        idleTimer = nil
        guard session != nil, isActiveStaff, !isPosLocked, !mustChangePassword, hasPosPin, posIdleMinutes > 0 else {
            return
        }
        let interval = TimeInterval(posIdleMinutes * 60)
        idleTimer = Timer.scheduledTimer(withTimeInterval: interval, repeats: false) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.isPosLocked = true
            }
        }
    }

    func handleDeactivation(_ message: String) async {
        sessionNotice = message
        await signOut(skipAudit: true)
    }

    func signOut(skipAudit: Bool = false) async {
        idleTimer?.invalidate()
        idleTimer = nil
        if !skipAudit, session != nil {
            await logAudit(eventType: "auth.signed_out", metadata: ["platform": "ios"])
        }
        RealtimeService.shared.disconnect()
        await SupabaseClient.shared.signOut(scope: "local")
        clearLocalUserCaches()
        session = nil
        staff = nil
        staffError = nil
        isPasswordRecovery = false
        isPosLocked = false
    }

    func logAudit(
        eventType: String,
        targetId: String? = nil,
        targetEmail: String? = nil,
        metadata: [String: Any] = [:]
    ) async {
        var params: [String: Any] = [
            "p_event_type": eventType,
            "p_metadata": metadata
        ]
        if let targetId { params["p_target_id"] = targetId }
        if let targetEmail { params["p_target_email"] = targetEmail }
        let _: EmptyJSON? = try? await SupabaseClient.shared.rpc(name: "log_audit_event", params: params)
    }

    // MARK: - Private Caches

    private func loadCachedStaff(expectedUserId: String) -> StaffMember? {
        guard let data = UserDefaults.standard.data(forKey: staffCacheKey),
              let decoded = try? JSONDecoder().decode(StaffMember.self, from: data),
              decoded.id == expectedUserId,
              decoded.isActive == true,
              decoded.role != nil,
              decoded.mustChangePassword != true else {
            return nil
        }
        return decoded
    }

    private func saveCachedStaff(_ member: StaffMember) {
        if let data = try? JSONEncoder().encode(member) {
            UserDefaults.standard.set(data, forKey: staffCacheKey)
        }
    }

    private func clearLocalUserCaches() {
        UserDefaults.standard.removeObject(forKey: staffCacheKey)
        UserDefaults.standard.removeObject(forKey: "digibill.dismissedNotifications")
        UserDefaults.standard.removeObject(forKey: "digibill.muteAlerts")
        UserDefaults.standard.removeObject(forKey: "digibill_shop_settings")
        Task { @MainActor in
            await AppCacheService.shared.clearMenuAndImageCaches()
        }
    }
}
