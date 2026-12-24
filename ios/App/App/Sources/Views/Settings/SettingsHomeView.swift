import SwiftUI

struct SettingsHomeView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    @State private var showSupportSheet = false
    @State private var showLogoutConfirm = false

    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        NavigationStack {
            GeometryReader { geo in
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        Text("Settings")
                            .font(.system(size: 28, weight: .bold))
                            .tracking(-0.4)
                            .padding(.horizontal, AppSpacing.md)

                        if authStore.staff != nil {
                            profileCard
                                .padding(.horizontal, AppSpacing.md)
                        }

                        manageSection(expandRows: false, minRowHeight: 56)
                            .padding(.horizontal, AppSpacing.md)

                        configureSection(expandRows: false, minRowHeight: 56)
                            .padding(.horizontal, AppSpacing.md)

                        supportAndSignOutSection(expandRows: false, minRowHeight: 56)
                            .padding(.horizontal, AppSpacing.md)

                        Spacer(minLength: 0)

                        PoweredByWatermark(versionText: AppConfig.shared.appVersion)
                            .padding(.bottom, AppSpacing.sm)
                    }
                    .padding(.top, 12)
                    .frame(minHeight: geo.size.height)
                }
                .scrollIndicators(.hidden)
            }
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

    @ViewBuilder
    private var profileCard: some View {
        if let staff = authStore.staff {
            HStack(spacing: 12) {
                InitialsAvatar(name: staff.displayName, color: accentColor, size: 48)
                VStack(alignment: .leading, spacing: 2) {
                    Text(staff.displayName)
                        .font(.headline)
                    Text("\(staff.email) · \(staff.role?.displayName ?? "Staff")")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                Spacer()
            }
            .cardSurface(padding: 14, cornerRadius: 20)
        }
    }

    private func supportAndSignOutSection(expandRows: Bool, minRowHeight: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if expandRows {
                Text("SUPPORT & SESSION")
                    .font(.caption.weight(.bold))
                    .tracking(0.8)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 4)
            }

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
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .frame(minHeight: minRowHeight, maxHeight: expandRows ? .infinity : nil)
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
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .frame(minHeight: minRowHeight, maxHeight: expandRows ? .infinity : nil)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .frame(maxHeight: expandRows ? .infinity : nil)
            .cardSurface(padding: 0, cornerRadius: 20)
        }
    }

    private func manageSection(expandRows: Bool, minRowHeight: CGFloat) -> some View {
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
                    subtitle: "Every order, searchable and filterable",
                    expandRow: expandRows,
                    minRowHeight: minRowHeight
                ) {
                    OrdersListView()
                }

                if authStore.can(.customersManage) {
                    Divider()
                    settingsLinkRow(
                        icon: "person",
                        title: "Customers",
                        subtitle: "Contacts, spend and order history",
                        expandRow: expandRows,
                        minRowHeight: minRowHeight
                    ) {
                        CustomersListView()
                    }
                }

                if authStore.can(.reportsView) {
                    Divider()
                    settingsLinkRow(
                        icon: "chart.bar.xaxis",
                        title: "Reports",
                        subtitle: "Sales, payments and top items",
                        expandRow: expandRows,
                        minRowHeight: minRowHeight
                    ) {
                        ReportsView()
                    }
                }

                if authStore.can(.auditView) {
                    Divider()
                    settingsLinkRow(
                        icon: "shield.checkered",
                        title: "Audit Logs",
                        subtitle: "Sign-ins, PIN locks, and invoice edits",
                        expandRow: expandRows,
                        minRowHeight: minRowHeight
                    ) {
                        AuditLogsView()
                    }
                }
            }
            .frame(maxHeight: expandRows ? .infinity : nil)
            .cardSurface(padding: 0, cornerRadius: 20)
        }
    }

    private func configureSection(expandRows: Bool, minRowHeight: CGFloat) -> some View {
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
                    subtitle: "Sign-in account and shared-device POS PIN",
                    expandRow: expandRows,
                    minRowHeight: minRowHeight
                ) {
                    AccountSettingsView()
                }

                if authStore.can(.settingsShop) {
                    Divider()
                    settingsLinkRow(
                        icon: "storefront",
                        title: "Restaurant Details",
                        subtitle: "Name, address, tax and invoice fields",
                        expandRow: expandRows,
                        minRowHeight: minRowHeight
                    ) {
                        RestaurantSettingsView()
                    }

                    Divider()
                    settingsLinkRow(
                        icon: "creditcard",
                        title: "Payment Methods",
                        subtitle: "Choose what appears at settlement",
                        expandRow: expandRows,
                        minRowHeight: minRowHeight
                    ) {
                        PaymentMethodSettingsView()
                    }
                }

                Divider()
                settingsLinkRow(
                    icon: "slider.horizontal.3",
                    title: "App Preferences",
                    subtitle: "Dark mode and theme colour",
                    expandRow: expandRows,
                    minRowHeight: minRowHeight
                ) {
                    AppearanceSettingsView()
                }

                if authStore.can(.staffView) {
                    Divider()
                    settingsLinkRow(
                        icon: "person.2",
                        title: "Users & Staff",
                        subtitle: "Roles and access for your team",
                        expandRow: expandRows,
                        minRowHeight: minRowHeight
                    ) {
                        StaffSettingsView()
                    }
                }

                if authStore.can(.settingsShop) {
                    Divider()
                    settingsLinkRow(
                        icon: "printer",
                        title: "Printer Settings",
                        subtitle: "Paper size, copies and test print",
                        expandRow: expandRows,
                        minRowHeight: minRowHeight
                    ) {
                        PrinterSettingsView()
                    }
                }
            }
            .frame(maxHeight: expandRows ? .infinity : nil)
            .cardSurface(padding: 0, cornerRadius: 20)
        }
    }

    private func settingsLinkRow<Destination: View>(
        icon: String,
        title: String,
        subtitle: String,
        expandRow: Bool = false,
        minRowHeight: CGFloat = 56,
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
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .frame(minHeight: minRowHeight, maxHeight: expandRow ? .infinity : nil)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

struct AccountSettingsView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    @State private var newPin = ""
    @State private var confirmPin = ""
    @State private var isSaving = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let statusMessage {
                        Label(statusMessage, systemImage: "checkmark.circle.fill")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.green)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .cardSurface(padding: 14, cornerRadius: 16)
                    }
                    if let errorMessage {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.red)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .cardSurface(padding: 14, cornerRadius: 16)
                    }

                    if sizeClass == .regular {
                        HStack(alignment: .top, spacing: 14) {
                            profileCard.frame(maxWidth: .infinity)
                            VStack(spacing: 14) {
                                pinCard
                                autoLockCard
                            }
                            .frame(maxWidth: .infinity)
                        }
                    } else {
                        profileCard
                        pinCard
                        autoLockCard
                    }

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 12)
                .frame(minHeight: geo.size.height)
            }
            .scrollIndicators(.hidden)
            .scrollDismissesKeyboard(.interactively)
        }
        .digiScreenBackground(accent: accentColor)
        .navigationTitle("My Account & PIN")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var profileCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("PROFILE")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            if let staff = authStore.staff {
                HStack(spacing: 12) {
                    InitialsAvatar(name: staff.displayName, color: accentColor, size: 48)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(staff.displayName).font(.headline)
                        Text(staff.email).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                }
                Divider()
            }

            LabeledContent("Name", value: authStore.staff?.displayName ?? "—").font(.subheadline)
            Divider()
            LabeledContent("Email", value: authStore.staff?.email ?? "—").font(.subheadline)
            Divider()
            LabeledContent("Role", value: authStore.staff?.role?.displayName ?? "—").font(.subheadline)
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var pinCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("QUICK POS LOCK PIN")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            SecureField("New POS PIN (4–6 digits)", text: $newPin)
                .keyboardType(.numberPad)
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(DigiPalette.mutedSurface(colorScheme))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            SecureField("Confirm PIN", text: $confirmPin)
                .keyboardType(.numberPad)
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(DigiPalette.mutedSurface(colorScheme))
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            Button {
                Task { await savePin() }
            } label: {
                HStack(spacing: 8) {
                    if isSaving { ProgressView().tint(.white) }
                    Text(authStore.hasPosPin ? "Update POS PIN" : "Set POS PIN")
                        .font(.headline)
                }
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(accentColor)
                .foregroundStyle(.white)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(isSaving)

            Text("Used to quickly lock and unlock this terminal without entering your full password.")
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var autoLockCard: some View {
        @Bindable var auth = authStore
        return VStack(alignment: .leading, spacing: 12) {
            Text("AUTO-LOCK INACTIVITY")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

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
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(DigiPalette.mutedSurface(colorScheme))
                        .foregroundStyle(accentColor)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                                .allowsHitTesting(false)
                        )
                        .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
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
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    @State private var cacheBusy = false
    @State private var cacheStatusMessage: String?

    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("DISPLAY")
                            .font(.caption.weight(.bold))
                            .tracking(0.8)
                            .foregroundStyle(.secondary)

                        Toggle(isOn: Binding(
                            get: { settingsStore.isDarkMode },
                            set: { next in
                                settingsStore.updateDarkMode(next, userId: authStore.staff?.id ?? authStore.session?.user.id)
                                HapticService.selection()
                            }
                        )) {
                            Label("Dark Mode", systemImage: settingsStore.isDarkMode ? "moon.stars.fill" : "sun.max.fill")
                                .font(.subheadline.weight(.semibold))
                        }
                        .tint(accentColor)
                        .frame(minHeight: 44)

                        Text("Saved only for your account on this device.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .cardSurface(padding: AppSpacing.md, cornerRadius: 20)

                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Text("ACCENT THEME")
                                .font(.caption.weight(.bold))
                                .tracking(0.8)
                                .foregroundStyle(.secondary)
                            Spacer()
                            Text("Personal")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(.secondary)
                        }

                        let cols = sizeClass == .regular
                            ? [GridItem(.adaptive(minimum: 180, maximum: 260), spacing: 10)]
                            : [GridItem(.flexible(), spacing: 10)]
                        LazyVGrid(columns: cols, spacing: 10) {
                            ForEach(AppAccentTheme.allCases) { theme in
                                let active = settingsStore.userTheme == theme
                                let swatch = theme.color(for: colorScheme)
                                Button {
                                    settingsStore.updateUserTheme(theme, userId: authStore.staff?.id ?? authStore.session?.user.id)
                                    HapticService.selection()
                                } label: {
                                    HStack(spacing: 10) {
                                        Circle()
                                            .fill(swatch)
                                            .frame(width: 24, height: 24)
                                        Text(theme.displayName)
                                            .font(.subheadline.weight(active ? .bold : .medium))
                                            .foregroundStyle(.primary)
                                        Spacer()
                                        if active {
                                            Image(systemName: "checkmark.circle.fill")
                                                .foregroundStyle(swatch)
                                        }
                                    }
                                    .padding(.horizontal, 12)
                                    .frame(minHeight: 48)
                                    .background(active ? swatch.opacity(0.14) : DigiPalette.mutedSurface(colorScheme))
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                                            .stroke(active ? swatch : DigiPalette.border(colorScheme), lineWidth: active ? 1.5 : 1)
                                            .allowsHitTesting(false)
                                    )
                                    .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                }
                                .buttonStyle(.plain)
                                .accessibilityAddTraits(active ? .isSelected : [])
                            }
                        }

                        Text("Each staff member has their own dark mode and theme preference.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .cardSurface(padding: AppSpacing.md, cornerRadius: 20)

                    cacheManagementCard

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 12)
                .frame(minHeight: geo.size.height)
            }
            .scrollIndicators(.hidden)
        }
        .digiScreenBackground(accent: accentColor)
        .navigationTitle("App Preferences")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            AppCacheService.shared.refreshStats()
        }
    }

    private var cacheManagementCard: some View {
        let cache = AppCacheService.shared
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("OFFLINE CACHE & MEDIA")
                    .font(.caption.weight(.bold))
                    .tracking(0.8)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(cache.formattedCacheSize)
                    .font(.caption.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(accentColor)
            }

            VStack(spacing: 8) {
                LabeledContent("Cached Menu & Categories", value: "\(posStore.menuItems.count) items")
                    .font(.subheadline)
                LabeledContent("Cached Dish Photos", value: "\(cache.cachedImagesCount) images")
                    .font(.subheadline)
                LabeledContent("3D Logos & Banner Videos", value: cache.mediaPrewarmed ? "Preloaded" : "Ready")
                    .font(.subheadline)
            }

            HStack(spacing: 10) {
                Button {
                    Task { await refreshCacheNow() }
                } label: {
                    HStack(spacing: 6) {
                        if cacheBusy {
                            ProgressView().controlSize(.small)
                        } else {
                            Image(systemName: "arrow.clockwise")
                        }
                        Text("Refresh Data")
                    }
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, minHeight: 46)
                    .background(accentColor.opacity(0.14))
                    .foregroundStyle(accentColor)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .stroke(accentColor.opacity(0.32), lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)
                .disabled(cacheBusy)

                Button {
                    Task { await clearAndRebuildCache() }
                } label: {
                    Label("Clear Cache", systemImage: "trash")
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(Color.red.opacity(0.12))
                        .foregroundStyle(.red)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .stroke(Color.red.opacity(0.28), lineWidth: 1)
                        )
                }
                .buttonStyle(.plain)
                .disabled(cacheBusy)
            }

            if let cacheStatusMessage {
                Text(cacheStatusMessage)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
            } else {
                Text("Menu items, dish images, settings, and bundled animations load instantly offline and sync silently in the background.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private func refreshCacheNow() async {
        cacheBusy = true
        defer { cacheBusy = false }
        await settingsStore.fetchSettings(staff: authStore.staff)
        await posStore.fetchMenu()
        AppCacheService.shared.prewarmBundledMedia()
        AppCacheService.shared.refreshStats()
        cacheStatusMessage = "Synced \(posStore.menuItems.count) items (\(AppCacheService.shared.formattedCacheSize))."
        HapticService.notification(.success)
    }

    private func clearAndRebuildCache() async {
        cacheBusy = true
        defer { cacheBusy = false }
        await AppCacheService.shared.clearMenuAndImageCaches()
        await settingsStore.fetchSettings(staff: authStore.staff)
        await posStore.fetchMenu()
        AppCacheService.shared.prewarmBundledMedia()
        AppCacheService.shared.refreshStats()
        cacheStatusMessage = "Cache cleared and synced (\(AppCacheService.shared.formattedCacheSize))."
        HapticService.notification(.success)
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
