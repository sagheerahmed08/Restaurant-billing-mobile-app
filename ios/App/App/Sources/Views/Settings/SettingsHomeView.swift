import SwiftUI

struct SettingsHomeView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore

    @State private var showSupportSheet = false
    @State private var showLogoutConfirm = false

    var body: some View {
        NavigationStack {
            List {
                // Signed-in Header Card
                if let staff = authStore.staff {
                    Section {
                        HStack(spacing: 12) {
                            InitialsAvatar(name: staff.displayName, color: settingsStore.settings.theme.color, size: 48)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(staff.displayName)
                                    .font(.headline)
                                Text("\(staff.email) · \(staff.role?.displayName ?? "Staff")")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }

                // Manage
                Section("Manage") {
                    NavigationLink {
                        OrdersListView()
                    } label: {
                        Label("Orders & Invoices", systemImage: "doc.text.magnifyingglass")
                    }

                    NavigationLink {
                        CustomersListView()
                    } label: {
                        Label("Customers", systemImage: "person.2")
                    }

                    if authStore.can(.reportsView) {
                        NavigationLink {
                            ReportsView()
                        } label: {
                            Label("Reports & Analytics", systemImage: "chart.bar.xaxis")
                        }
                    }

                    if authStore.can(.auditView) {
                        NavigationLink {
                            AuditLogsView()
                        } label: {
                            Label("Audit Logs", systemImage: "shield.checkered")
                        }
                    }
                }

                // Configure
                Section("Configure") {
                    NavigationLink {
                        AccountSettingsView()
                    } label: {
                        Label("My Account & POS PIN", systemImage: "person.badge.key")
                    }

                    if authStore.can(.settingsShop) {
                        NavigationLink {
                            RestaurantSettingsView()
                        } label: {
                            Label("Restaurant Details", systemImage: "storefront")
                        }

                        NavigationLink {
                            PaymentMethodSettingsView()
                        } label: {
                            Label("Payment Methods", systemImage: "creditcard")
                        }
                    }

                    NavigationLink {
                        AppearanceSettingsView()
                    } label: {
                        Label("Appearance", systemImage: "paintbrush")
                    }

                    if authStore.can(.staffView) {
                        NavigationLink {
                            StaffSettingsView()
                        } label: {
                            Label("Users & Staff", systemImage: "person.3")
                        }
                    }

                    if authStore.can(.settingsShop) {
                        NavigationLink {
                            PrinterSettingsView()
                        } label: {
                            Label("Printer Settings", systemImage: "printer")
                        }
                    }
                }

                // Support
                Section("Support") {
                    Button {
                        showSupportSheet = true
                    } label: {
                        Label("Help & Support", systemImage: "questionmark.circle")
                    }
                }

                Section {
                    Button("Log Out", role: .destructive) {
                        showLogoutConfirm = true
                    }
                } footer: {
                    PoweredByWatermark(versionText: AppConfig.shared.appVersion)
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.large)
            .sheet(isPresented: $showSupportSheet) {
                HelpSupportSheet()
            }
            .confirmationDialog("Sign Out of digidine?", isPresented: $showLogoutConfirm, titleVisibility: .visible) {
                Button("Sign Out", role: .destructive) {
                    Task { await authStore.signOut() }
                }
                Button("Cancel", role: .cancel) {}
            }
        }
    }
}

struct AccountSettingsView: View {
    @Environment(AuthStore.self) private var authStore
    @State private var newPin = ""
    @State private var confirmPin = ""
    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    var body: some View {
        @Bindable var auth = authStore
        Form {
            Section("Profile") {
                LabeledContent("Name", value: authStore.staff?.displayName ?? "—")
                LabeledContent("Email", value: authStore.staff?.email ?? "—")
                LabeledContent("Role", value: authStore.staff?.role?.displayName ?? "—")
            }

            Section {
                SecureField("New POS PIN (4–6 digits)", text: $newPin)
                    .keyboardType(.numberPad)
                SecureField("Confirm PIN", text: $confirmPin)
                    .keyboardType(.numberPad)

                Button {
                    Task { await savePin() }
                } label: {
                    if isSaving { ProgressView() } else { Text(authStore.hasPosPin ? "Update POS PIN" : "Set POS PIN") }
                }
                .disabled(isSaving)
            } header: {
                Text("Quick POS Lock PIN")
            } footer: {
                Text("Used to quickly lock and unlock this terminal without entering your full password.")
            }

            Section("Auto-Lock Inactivity") {
                Picker("Lock after", selection: $auth.posIdleMinutes) {
                    Text("Off").tag(0)
                    Text("2 min").tag(2)
                    Text("5 min").tag(5)
                    Text("15 min").tag(15)
                }
                .pickerStyle(.segmented)

                if authStore.hasPosPin {
                    Button {
                        authStore.lockPosNow()
                    } label: {
                        Label("Lock POS Now", systemImage: "lock.fill")
                    }
                }
            }

            if let statusMessage {
                Section {
                    Label(statusMessage, systemImage: "checkmark.circle.fill")
                        .foregroundStyle(.green)
                }
            }
            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("My Account & PIN")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func savePin() async {
        let trimmed = newPin.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 4, trimmed.count <= 6, trimmed.allSatisfy(\.isNumber) else {
            errorMessage = "PIN must be 4 to 6 digits."
            return
        }
        guard trimmed == confirmPin.trimmingCharacters(in: .whitespacesAndNewlines) else {
            errorMessage = "PINs do not match."
            return
        }
        isSaving = true
        statusMessage = nil
        errorMessage = nil
        defer { isSaving = false }

        do {
            let _: EmptyJSON = try await SupabaseClient.shared.rpc(name: "set_own_pos_pin", params: ["p_pin": trimmed])
            if let uid = authStore.session?.user.id {
                await authStore.loadStaff(userId: uid, silent: true)
            }
            newPin = ""
            confirmPin = ""
            statusMessage = "POS PIN updated."
            HapticService.notification(.success)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }
}

struct AppearanceSettingsView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore

    var body: some View {
        Form {
            Section {
                Toggle("Dark Mode", isOn: Binding(
                    get: { settingsStore.isDarkMode },
                    set: { next in
                        Task {
                            await settingsStore.updateDarkMode(next, canSyncShop: authStore.can(.settingsShop))
                        }
                    }
                ))
            } header: {
                Text("Display")
            } footer: {
                Text("Dark Mode preference saves per device.")
            }

            if authStore.can(.settingsShop) {
                Section("Accent Theme") {
                    ForEach(AppAccentTheme.allCases) { theme in
                        Button {
                            Task {
                                try? await settingsStore.updateSetting(dbKey: "theme", value: theme.rawValue)
                                HapticService.selection()
                            }
                        } label: {
                            HStack {
                                Circle()
                                    .fill(theme.color)
                                    .frame(width: 22, height: 22)
                                Text(theme.displayName)
                                    .foregroundStyle(.primary)
                                Spacer()
                                if settingsStore.settings.theme == theme {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(Color.accentColor)
                                }
                            }
                            .frame(minHeight: 40)
                        }
                    }
                }
            }
        }
        .navigationTitle("Appearance")
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct HelpSupportSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var copied = false

    private let email = AppConfig.shared.supportEmail

    var body: some View {
        NavigationStack {
            List {
                Section("Contact Digitize Support") {
                    LabeledContent("Support Email", value: email)

                    Button {
                        UIPasteboard.general.string = email
                        copied = true
                        HapticService.notification(.success)
                    } label: {
                        Label(copied ? "Copied to Clipboard" : "Copy Email Address", systemImage: copied ? "checkmark" : "doc.on.doc")
                    }

                    if let mailURL = URL(string: "mailto:\(email)?subject=digidine%20iOS%20Support%20(v\(AppConfig.shared.appVersion))") {
                        Link(destination: mailURL) {
                            Label("Send Support Email", systemImage: "envelope.fill")
                        }
                    }
                }
            }
            .navigationTitle("Help & Support")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }
}
