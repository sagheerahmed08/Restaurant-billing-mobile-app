import SwiftUI

struct RootView: View {
    @State private var authStore = AuthStore()
    @State private var settingsStore = ShopSettingsStore()
    @State private var posStore = POSStore()

    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if authStore.isInitializing || !authStore.loaderCompleted {
                AppLoadingView(isDarkMode: settingsStore.isDarkMode) {
                    authStore.loaderCompleted = true
                }
            } else if authStore.session == nil {
                LoginView()
            } else if let staffError = authStore.staffError {
                StaffErrorView(message: staffError) {
                    if let uid = authStore.session?.user.id {
                        Task { await authStore.loadStaff(userId: uid, silent: false) }
                    }
                } onSignOut: {
                    Task { await authStore.signOut() }
                }
            } else if !authStore.isActiveStaff {
                InactiveAccountView {
                    Task { await authStore.signOut() }
                }
            } else if authStore.mustChangePassword {
                ResetPasswordView()
            } else if authStore.isPosLocked {
                PinLockView()
            } else {
                MainTabView()
                    .task(id: authStore.session?.user.id) {
                        await settingsStore.fetchSettings(staff: authStore.staff)
                        posStore.wireRealtime()
                        await posStore.refreshAll()
                    }
            }
        }
        .environment(authStore)
        .environment(settingsStore)
        .environment(posStore)
        .tint(settingsStore.settings.theme.color(for: settingsStore.isDarkMode ? .dark : .light))
        .preferredColorScheme(authStore.session == nil && authStore.loaderCompleted ? .dark : (settingsStore.isDarkMode ? .dark : .light))
        .onChange(of: authStore.staff?.id ?? authStore.session?.user.id, initial: true) { _, uid in
            settingsStore.bindUser(uid)
        }
        .task {
            RealtimeService.shared.onStaffDeactivated = { message in
                Task { @MainActor in
                    await authStore.handleDeactivation(message)
                }
            }
            await authStore.initialize()
        }
        .onChange(of: scenePhase) { _, newPhase in
            switch newPhase {
            case .active:
                authStore.recordUserActivity()
                Task {
                    if let refreshed = try? await SupabaseClient.shared.restoreAndRefreshSessionIfNeeded() {
                        authStore.session = refreshed
                        RealtimeService.shared.connect(userId: refreshed.user.id, accessToken: refreshed.accessToken)
                        await posStore.refreshLiveOperationalData()
                    }
                }
            case .background:
                RealtimeService.shared.disconnect()
            default:
                break
            }
        }
    }
}

private struct StaffErrorView: View {
    let message: String
    let onRetry: () -> Void
    let onSignOut: () -> Void

    var body: some View {
        ContentUnavailableView {
            Label("Could Not Load Profile", systemImage: "wifi.exclamationmark")
        } description: {
            Text(message)
        } actions: {
            Button("Retry", action: onRetry)
                .buttonStyle(.borderedProminent)
                .frame(minHeight: 44)
            Button("Sign Out", role: .destructive, action: onSignOut)
                .frame(minHeight: 44)
        }
        .padding()
    }
}

private struct InactiveAccountView: View {
    let onSignOut: () -> Void

    var body: some View {
        ContentUnavailableView {
            Label("Account Inactive", systemImage: "person.crop.circle.badge.xmark")
        } description: {
            Text("Your account is currently inactive or missing a role assignment. Please contact the restaurant owner.")
        } actions: {
            Button("Sign Out", role: .destructive, action: onSignOut)
                .buttonStyle(.borderedProminent)
                .frame(minHeight: 44)
        }
        .padding()
    }
}
