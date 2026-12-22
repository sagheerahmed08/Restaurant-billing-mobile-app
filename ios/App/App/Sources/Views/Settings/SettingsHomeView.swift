import SwiftUI

struct SettingsHomeView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var showSupportSheet = false
    @State private var showLogoutConfirm = false

    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("Settings")
                        .font(.system(size: 28, weight: .bold))
                        .tracking(-0.4)
                        .padding(.horizontal, AppSpacing.md)

                    if let staff = authStore.staff {
                        HStack(spacing: 12) {
                            InitialsAvatar(name: staff.displayName, color: accentColor, size: 48)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(staff.displayName)
                                    .font(.headline)
                                Text("\(staff.email) · \(staff.role?.displayName ?? "Staff")")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                        }
                        .cardSurface(padding: 14, cornerRadius: 20)
                        .padding(.horizontal, AppSpacing.md)
                    }

                    // Manage Card
                    VStack(alignment: .leading, spacing: 8) {
                        Text("MANAGE")
                            .font(.caption.weight(.bold))
                            .tracking(0.8)
                            .foregroundStyle(.secondary)
                            .padding(.horizontal, 4)

                        VStack(spacing: 0) {
                            settingsLinkRow(
                                icon: "list.clipboard",
                                title: "Orders & Invoices",
                                subtitle: "Every order, searchable and filterable"
                            ) {
                                OrdersListView()
                            }

                            if authStore.can(.customersManage) {
                                Divider()
                                settingsLinkRow(
                                    icon: "person",
                                    title: "Customers",
                                    subtitle: "Contacts, spend and order history"
                                ) {
                                    CustomersListView()
                                }
                            }

                            if authStore.can(.reportsView) {
                                Divider()
                                settingsLinkRow(
                                    icon: "chart.bar.xaxis",
                                    title: "Reports",
                                    subtitle: "Sales, payments and top items"
                                ) {
                                    ReportsView()
                                }
                            }

                            if authStore.can(.auditView) {
                                Divider()
                                settingsLinkRow(
                                    icon: "shield.checkered",
                                    title: "Audit Logs",
                                    subtitle: "Sign-ins, PIN locks, and invoice edits"
                                ) {
                                    AuditLogsView()
                                }
                            }
                        }
                        .cardSurface(padding: 0, cornerRadius: 20)
                    }
                    .padding(.horizontal, AppSpacing.md)

                    // Configure Card
                    VStack(alignment: .leading, spacing: 8) {
                        Text("CONFIGURE")
                            .font(.caption.weight(.bold))
                            .tracking(0.8)
                            .foregroundStyle(.secondary)
                            .padding(.horizontal, 4)

                        VStack(spacing: 0) {
                            settingsLinkRow(
                                icon: "key",
                                title: "My Account",
                                subtitle: "Sign-in account and shared-device POS PIN"
                            ) {
                                AccountSettingsView()
                            }

                            if authStore.can(.settingsShop) {
                                Divider()
                                settingsLinkRow(
                                    icon: "storefront",
                                    title: "Restaurant Details",
                                    subtitle: "Name, address, tax and invoice fields"
                                ) {
                                    RestaurantSettingsView()
                                }

                                Divider()
                                settingsLinkRow(
                                    icon: "creditcard",
                                    title: "Payment Methods",
                                    subtitle: "Choose what appears at settlement"
                                ) {
                                    PaymentMethodSettingsView()
                                }
                            }

                            Divider()
                            settingsLinkRow(
                                icon: "slider.horizontal.3",
                                title: "App Preferences",
                                subtitle: "Dark mode and theme colour"
                            ) {
                                AppearanceSettingsView()
                            }

                            if authStore.can(.staffView) {
                                Divider()
                                settingsLinkRow(
                                    icon: "person.2",
                                    title: "Users & Staff",
                                    subtitle: "Roles and access for your team"
                                ) {
                                    StaffSettingsView()
                                }
                            }

                            if authStore.can(.settingsShop) {
                                Divider()
                                settingsLinkRow(
                                    icon: "printer",
                                    title: "Printer Settings",
                                    subtitle: "Paper size, copies and test print"
                                ) {
                                    PrinterSettingsView()
                                }
                            }
                        }
                        .cardSurface(padding: 0, cornerRadius: 20)
                    }
                    .padding(.horizontal, AppSpacing.md)

                    // Support & Sign Out
                    VStack(spacing: 0) {
                        Button {
                            showSupportSheet = true
                        } label: {
                            HStack(spacing: 12) {
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .fill(accentColor.opacity(0.12))
                                    .frame(width: 40, height: 40)
                                    .overlay(
                                        Image(systemName: "lifepreserver")
                                            .font(.body.weight(.semibold))
                                            .foregroundStyle(accentColor)
                                    )
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Help & Support")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.primary)
                                    Text(AppConfig.shared.supportEmail)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(14)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)

                        Divider()

                        Button {
                            showLogoutConfirm = true
                        } label: {
                            HStack(spacing: 12) {
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .fill(Color.red.opacity(0.12))
                                    .frame(width: 40, height: 40)
                                    .overlay(
                                        Image(systemName: "rectangle.portrait.and.arrow.right")
                                            .font(.body.weight(.semibold))
                                            .foregroundStyle(.red)
                                    )
                                Text("Sign Out")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(.red)
                                Spacer()
                            }
                            .padding(14)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                    .cardSurface(padding: 0, cornerRadius: 20)
                    .padding(.horizontal, AppSpacing.md)

                    PoweredByWatermark(versionText: AppConfig.shared.appVersion)
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.top, 12)
            }
            .scrollIndicators(.hidden)
            .digiScreenBackground(accent: accentColor)
            .toolbar(.hidden, for: .navigationBar)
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

    private func settingsLinkRow<Destination: View>(
        icon: String,
        title: String,
        subtitle: String,
        @ViewBuilder destination: () -> Destination
    ) -> some View {
        NavigationLink {
            destination()
        } label: {
            HStack(spacing: 12) {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(accentColor.opacity(0.12))
                    .frame(width: 40, height: 40)
                    .overlay(
                        Image(systemName: icon)
                            .font(.body.weight(.semibold))
                            .foregroundStyle(accentColor)
                    )
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            .padding(14)
            .frame(minHeight: 56)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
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
    @Environment(\.colorScheme) private var colorScheme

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
                                    .fill(theme.color(for: colorScheme))
                                    .frame(width: 22, height: 22)
                                Text(theme.displayName)
                                    .foregroundStyle(.primary)
                                Spacer()
                                if settingsStore.settings.theme == theme {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(theme.color(for: colorScheme))
                                }
                            }
                            .frame(minHeight: 40)
                        }
                    }
                }
            }
        }
        .navigationTitle("App Preferences")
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
