import SwiftUI

struct StaffSettingsView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    @State private var staffList: [StaffMember] = []
    @State private var isLoading = false
    @State private var showAddStaff = false
    @State private var showChangeOwnerEmail = false
    @State private var showChangeOwnPassword = false
    @State private var passwordTarget: StaffMember?
    @State private var renameTarget: StaffMember?
    @State private var renameText = ""
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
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

                    // Primary Owner + Your Security
                    if sizeClass == .regular && authStore.isOwner {
                        HStack(alignment: .top, spacing: 14) {
                            primaryOwnerCard.frame(maxWidth: .infinity)
                            securityCard.frame(maxWidth: .infinity)
                        }
                    } else {
                        if authStore.isOwner {
                            primaryOwnerCard
                        }
                        securityCard
                    }

                    // Staff Accounts Section Header
                    HStack {
                        Text("STAFF ACCOUNTS (\(staffList.count))")
                            .font(.caption.weight(.bold))
                            .tracking(0.8)
                            .foregroundStyle(.secondary)
                        Spacer()
                    }
                    .padding(.horizontal, 4)

                    if isLoading && staffList.isEmpty {
                        let skelCols = sizeClass == .regular
                            ? [GridItem(.adaptive(minimum: 340, maximum: 540), spacing: 14)]
                            : [GridItem(.flexible(), spacing: 12)]
                        LazyVGrid(columns: skelCols, spacing: 12) {
                            ForEach(0..<3, id: \.self) { _ in
                                DigiSkeletonBox(height: 180, cornerRadius: 20)
                            }
                        }
                    } else {
                        let cols = sizeClass == .regular
                            ? [GridItem(.adaptive(minimum: 340, maximum: 560), spacing: 14)]
                            : [GridItem(.flexible(), spacing: 12)]
                        LazyVGrid(columns: cols, spacing: 12) {
                            ForEach(staffList) { member in
                                staffCard(member)
                                    .frame(maxHeight: .infinity, alignment: .top)
                            }
                        }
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
        }
        .digiScreenBackground(accent: accentColor)
        .navigationTitle("Users & Staff")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable {
            await fetchStaff()
        }
        .toolbar {
            if authStore.can(.staffManage) {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showAddStaff = true
                    } label: {
                        Label("Add Staff", systemImage: "person.badge.plus")
                            .labelStyle(.iconOnly)
                            .frame(minWidth: 44, minHeight: 44)
                    }
                    .accessibilityLabel("Add Staff Member")
                }
            }
        }
        .sheet(isPresented: $showAddStaff) {
            CreateStaffSheet { Task { await fetchStaff() } }
        }
        .sheet(isPresented: $showChangeOwnerEmail) {
            ChangeOwnerEmailSheet(currentEmail: settingsStore.settings.ownerEmail) {
                await settingsStore.fetchSettings(staff: authStore.staff)
                await fetchStaff()
            }
        }
        .sheet(isPresented: $showChangeOwnPassword) {
            ChangeOwnPasswordSheet()
        }
        .sheet(item: $passwordTarget) { member in
            SetStaffPasswordSheet(member: member)
        }
        .alert("Rename Staff Member", isPresented: Binding(get: { renameTarget != nil }, set: { if !$0 { renameTarget = nil } })) {
            TextField("Full Name", text: $renameText)
            Button("Save") {
                if let member = renameTarget {
                    Task { await rename(member) }
                }
            }
            Button("Cancel", role: .cancel) { renameTarget = nil }
        }
        .task {
            await fetchStaff()
        }
    }

    private var primaryOwnerCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("PRIMARY OWNER")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            HStack(spacing: 12) {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(accentColor.opacity(0.14))
                    .frame(width: 40, height: 40)
                    .overlay(
                        Image(systemName: "crown.fill")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(accentColor)
                    )
                VStack(alignment: .leading, spacing: 2) {
                    Text("Owner Email")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(settingsStore.settings.ownerEmail.nilIfEmpty ?? authStore.staff?.email ?? "—")
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                Spacer()
            }

            Button {
                showChangeOwnerEmail = true
            } label: {
                Label("Change Owner Email", systemImage: "envelope.badge.shield.half.filled")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background(accentColor.opacity(0.12))
                    .foregroundStyle(accentColor)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            .buttonStyle(.plain)
        }
        .frame(maxHeight: .infinity, alignment: .top)
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private var securityCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("YOUR SECURITY")
                .font(.caption.weight(.bold))
                .tracking(0.8)
                .foregroundStyle(.secondary)

            HStack(spacing: 12) {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(Color.purple.opacity(0.14))
                    .frame(width: 40, height: 40)
                    .overlay(
                        Image(systemName: "lock.shield.fill")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.purple)
                    )
                VStack(alignment: .leading, spacing: 2) {
                    Text("Account Password")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Text(authStore.staff?.email ?? "Signed-in account")
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                Spacer()
            }

            Button {
                showChangeOwnPassword = true
            } label: {
                Label("Change Your Password", systemImage: "key.fill")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .background(DigiPalette.mutedSurface(colorScheme))
                    .foregroundStyle(.primary)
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
        .frame(maxHeight: .infinity, alignment: .top)
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private func roleTone(_ role: StaffRole?) -> Color {
        switch role {
        case .owner: return .purple
        case .manager: return accentColor
        case .cashier: return .teal
        case .server, .none: return .orange
        }
    }

    private func staffCard(_ member: StaffMember) -> some View {
        let isSelf = member.id == authStore.staff?.id
        let isActive = member.isActive ?? false
        let tone = roleTone(member.role)

        return VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                InitialsAvatar(name: member.displayName, color: tone, size: 44)

                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(member.displayName)
                            .font(.headline)
                            .lineLimit(1)
                        if isSelf {
                            Text("You")
                                .font(.caption2.bold())
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(accentColor.opacity(0.14))
                                .foregroundStyle(accentColor)
                                .clipShape(Capsule())
                        }
                    }
                    Text(member.email)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }

                Spacer(minLength: 8)

                Label(isActive ? "Active" : "Inactive", systemImage: isActive ? "checkmark.circle.fill" : "pause.circle.fill")
                    .font(.caption2.bold())
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(isActive ? Color.green.opacity(0.16) : Color.red.opacity(0.16))
                    .foregroundStyle(isActive ? .green : .red)
                    .clipShape(Capsule())
            }

            Divider()

            VStack(spacing: 10) {
                HStack {
                    Label("Role", systemImage: "person.badge.key")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.secondary)
                    Spacer()
                    if authStore.can(.staffRoles) && !isSelf {
                        Picker("Role", selection: Binding(
                            get: { member.role ?? .server },
                            set: { newRole in
                                Task { await updateRole(member, role: newRole) }
                            }
                        )) {
                            ForEach(StaffRole.allCases) { r in
                                Text(r.displayName).tag(r)
                            }
                        }
                        .pickerStyle(.menu)
                        .tint(accentColor)
                        .frame(minHeight: 36)
                        .padding(.horizontal, 10)
                        .background(DigiPalette.mutedSurface(colorScheme))
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    } else {
                        Text(member.role?.displayName ?? "Staff")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.primary)
                    }
                }
                .frame(minHeight: 40)

                if authStore.can(.staffRoles) && !isSelf {
                    Divider()
                    Toggle(isOn: Binding(
                        get: { member.isActive ?? false },
                        set: { _ in Task { await toggleActive(member) } }
                    )) {
                        Label("Account Active", systemImage: "power.circle")
                            .font(.subheadline.weight(.medium))
                    }
                    .tint(Color.green)
                    .frame(minHeight: 40)
                }

                if authStore.isOwner && member.role != .owner {
                    Divider()
                    Toggle(isOn: Binding(
                        get: { member.canEditInvoices ?? false },
                        set: { next in Task { await toggleEditGrant(member, allow: next) } }
                    )) {
                        Label("Can Edit Settled Invoices", systemImage: "doc.text.magnifyingglass")
                            .font(.subheadline.weight(.medium))
                    }
                    .tint(accentColor)
                    .frame(minHeight: 40)
                }
            }

            if authStore.can(.staffManage) {
                Divider()
                HStack(spacing: 8) {
                    staffActionButton(title: "Rename", systemImage: "pencil") {
                        renameTarget = member
                        renameText = member.fullName ?? ""
                    }
                    staffActionButton(title: "Reset Email", systemImage: "envelope") {
                        Task { await sendResetCode(to: member.email) }
                    }
                    if member.role != .owner && !isSelf {
                        staffActionButton(title: "Password", systemImage: "key.fill") {
                            passwordTarget = member
                        }
                    }
                }
            }
        }
        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
    }

    private func staffActionButton(title: String, systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .font(.caption.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.85)
                .frame(maxWidth: .infinity, minHeight: 44)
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

    private func fetchStaff() async {
        isLoading = staffList.isEmpty
        defer { isLoading = false }
        do {
            do {
                staffList = try await SupabaseClient.shared.get(
                    table: "staff",
                    query: [
                        URLQueryItem(name: "select", value: StaffMember.safeSelectColumns),
                        URLQueryItem(name: "order", value: "created_at.asc")
                    ]
                )
            } catch let SupabaseError.postgrest(code, _, message) where code == "42703" || code == "PGRST204" || message.localizedCaseInsensitiveContains("has_pin") {
                staffList = try await SupabaseClient.shared.get(
                    table: "staff",
                    query: [
                        URLQueryItem(name: "select", value: StaffMember.safeLegacySelectColumns),
                        URLQueryItem(name: "order", value: "created_at.asc")
                    ]
                )
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func updateRole(_ member: StaffMember, role: StaffRole) async {
        do {
            let _: EmptyJSON = try await SupabaseClient.shared.patch(
                table: "staff",
                query: [URLQueryItem(name: "id", value: "eq.\(member.id)")],
                body: ["role": role.rawValue],
                returning: false
            )
            await fetchStaff()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleActive(_ member: StaffMember) async {
        do {
            let _: EmptyJSON = try await SupabaseClient.shared.patch(
                table: "staff",
                query: [URLQueryItem(name: "id", value: "eq.\(member.id)")],
                body: ["is_active": !(member.isActive ?? false)],
                returning: false
            )
            await fetchStaff()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleEditGrant(_ member: StaffMember, allow: Bool) async {
        do {
            let _: EmptyJSON = try await SupabaseClient.shared.patch(
                table: "staff",
                query: [URLQueryItem(name: "id", value: "eq.\(member.id)")],
                body: ["can_edit_invoices": allow],
                returning: false
            )
            await fetchStaff()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func rename(_ member: StaffMember) async {
        do {
            let _: EmptyJSON = try await SupabaseClient.shared.patch(
                table: "staff",
                query: [URLQueryItem(name: "id", value: "eq.\(member.id)")],
                body: ["full_name": renameText.nilIfEmpty as Any? ?? NSNull()],
                returning: false
            )
            renameTarget = nil
            await fetchStaff()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func sendResetCode(to email: String) async {
        do {
            try await SupabaseClient.shared.resetPasswordForEmail(email: email)
            statusMessage = "Reset code emailed to \(email)."
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct CreateStaffSheet: View {
    let onCreated: () -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var fullName = ""
    @State private var email = ""
    @State private var password = ""
    @State private var role: StaffRole = .cashier
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("New Staff Member") {
                    TextField("Full Name", text: $fullName)
                    TextField("Email", text: $email)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                    SecureField("Temporary Password", text: $password)
                    Picker("Role", selection: $role) {
                        ForEach(StaffRole.allCases.filter { $0 != .owner }) { r in
                            Text(r.displayName).tag(r)
                        }
                    }
                }
                if let errorMessage {
                    Section { Label(errorMessage, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red) }
                }
            }
            .navigationTitle("Add Staff")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") { Task { await create() } }.disabled(isSaving)
                }
            }
        }
    }

    private func create() async {
        isSaving = true
        defer { isSaving = false }
        do {
            _ = try await SupabaseClient.shared.invokeFunction(
                name: "admin-create-staff",
                body: [
                    "email": email.trimmingCharacters(in: .whitespacesAndNewlines),
                    "password": password,
                    "full_name": fullName.trimmingCharacters(in: .whitespacesAndNewlines),
                    "role": role.rawValue
                ]
            )
            onCreated()
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct SetStaffPasswordSheet: View {
    let member: StaffMember
    @Environment(\.dismiss) private var dismiss
    @State private var password = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Set Password for \(member.displayName)") {
                    SecureField("New Password (min 8 chars)", text: $password)
                }
                if let errorMessage {
                    Section { Label(errorMessage, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red) }
                }
            }
            .navigationTitle("Set Staff Password")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task {
                            isSaving = true
                            defer { isSaving = false }
                            do {
                                _ = try await SupabaseClient.shared.invokeFunction(
                                    name: "admin-set-staff-password",
                                    body: ["staff_id": member.id, "password": password]
                                )
                                dismiss()
                            } catch {
                                errorMessage = error.localizedDescription
                            }
                        }
                    }.disabled(isSaving)
                }
            }
        }
    }
}

private struct ChangeOwnerEmailSheet: View {
    let currentEmail: String
    let onUpdated: () async -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var newEmail = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Owner Account Email") {
                    TextField("New Owner Email", text: $newEmail)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                }
                if let errorMessage {
                    Section { Label(errorMessage, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red) }
                }
            }
            .navigationTitle("Change Owner Email")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Update") {
                        Task {
                            isSaving = true
                            defer { isSaving = false }
                            do {
                                _ = try await SupabaseClient.shared.invokeFunction(
                                    name: "admin-update-owner",
                                    body: ["email": newEmail.trimmingCharacters(in: .whitespacesAndNewlines)]
                                )
                                await onUpdated()
                                dismiss()
                            } catch {
                                errorMessage = error.localizedDescription
                            }
                        }
                    }.disabled(isSaving)
                }
            }
            .onAppear { newEmail = currentEmail }
        }
    }
}

private struct ChangeOwnPasswordSheet: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(\.dismiss) private var dismiss
    @State private var password = ""
    @State private var confirm = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Update Your Password") {
                    SecureField("New Password (min 8 chars)", text: $password)
                    SecureField("Confirm Password", text: $confirm)
                }
                if let errorMessage {
                    Section { Label(errorMessage, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red) }
                }
            }
            .navigationTitle("Change Password")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task {
                            guard password.replacingOccurrences(of: " ", with: "").count >= 8, password == confirm else {
                                errorMessage = "Passwords must match and be at least 8 characters."
                                return
                            }
                            isSaving = true
                            defer { isSaving = false }
                            do {
                                try await authStore.completePasswordReset(newPassword: password)
                                dismiss()
                            } catch {
                                errorMessage = error.localizedDescription
                            }
                        }
                    }.disabled(isSaving)
                }
            }
        }
    }
}

struct AuditLogsView: View {
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    @State private var logs: [AuditLogEntry] = []
    @State private var totalCount = 0
    @State private var currentPage = 0
    @State private var category: AuditCategory = .all
    @State private var isLoading = false
    @State private var exportURL: URL?

    private let pageSize = 25
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    DigiFilterPills(
                        options: AuditCategory.allCases.map {
                            DigiPillOption(value: $0, label: $0.displayName, tint: accentColor)
                        },
                        selection: $category
                    )

                    if logs.isEmpty && !isLoading {
                        ContentUnavailableView("No Security Events", systemImage: "shield")
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 40)
                            .cardSurface(padding: AppSpacing.lg, cornerRadius: 20)
                            .padding(.horizontal, AppSpacing.md)
                    } else {
                        let cols = sizeClass == .regular
                            ? [GridItem(.adaptive(minimum: 340, maximum: 560), spacing: 12)]
                            : [GridItem(.flexible(), spacing: 10)]
                        LazyVGrid(columns: cols, spacing: 10) {
                            ForEach(logs) { log in
                                DisclosureGroup {
                                    VStack(alignment: .leading, spacing: 6) {
                                        if let target = log.targetEmail?.nilIfEmpty {
                                            LabeledContent("Target", value: target).font(.caption)
                                        }
                                        if let meta = log.metadata, !meta.isEmpty {
                                            ForEach(meta.keys.sorted(), id: \.self) { k in
                                                LabeledContent(k, value: meta[k]?.readableString ?? "")
                                                    .font(.caption2.monospaced())
                                            }
                                        }
                                    }
                                    .padding(.top, 6)
                                } label: {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(log.eventType)
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(.primary)
                                        Text("\(log.actorEmail ?? "System") · \(Formatters.shortDateTime(from: log.createdAt))")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                }
                                .tint(accentColor)
                                .cardSurface(padding: 14, cornerRadius: 18)
                            }
                        }
                        .padding(.horizontal, AppSpacing.md)

                        if logs.count < totalCount {
                            Button {
                                Task { await loadLogs(page: currentPage + 1, append: true) }
                            } label: {
                                Text("Load More (\(logs.count) / \(totalCount))")
                                    .font(.subheadline.weight(.semibold))
                                    .frame(maxWidth: .infinity, minHeight: 46)
                                    .cardSurface(padding: 10, cornerRadius: 14)
                            }
                            .buttonStyle(.plain)
                            .padding(.horizontal, AppSpacing.md)
                        }
                    }

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.top, 8)
                .frame(minHeight: geo.size.height)
            }
            .scrollIndicators(.hidden)
        }
        .digiScreenBackground(accent: accentColor)
        .navigationTitle("Audit Logs")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable {
            await loadLogs(page: 0, append: false)
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let exportURL {
                    ShareLink(item: exportURL) {
                        Image(systemName: "square.and.arrow.up")
                            .frame(minWidth: 44, minHeight: 44)
                    }
                    .accessibilityLabel("Share audit log export")
                } else {
                    Button {
                        Task { await prepareExport() }
                    } label: {
                        Image(systemName: "arrow.down.doc")
                            .frame(minWidth: 44, minHeight: 44)
                    }
                    .accessibilityLabel("Export audit logs")
                }
            }
        }
        .task(id: category) {
            exportURL = nil
            await loadLogs(page: 0, append: false)
        }
    }

    private func loadLogs(page: Int, append: Bool) async {
        isLoading = true
        defer { isLoading = false }
        var query: [URLQueryItem] = [
            URLQueryItem(name: "select", value: "id,event_type,actor_email,target_email,metadata,created_at"),
            URLQueryItem(name: "order", value: "created_at.desc")
        ]
        if category != .all {
            query.append(URLQueryItem(name: "event_type", value: "like.\(category.rawValue)*"))
        }
        let from = page * pageSize
        let to = from + pageSize - 1
        do {
            let res: (items: [AuditLogEntry], count: Int) = try await SupabaseClient.shared.getWithCount(
                table: "audit_log",
                query: query,
                range: from...to
            )
            currentPage = page
            totalCount = res.count
            if append { logs.append(contentsOf: res.items) } else { logs = res.items }
        } catch {}
    }

    private func prepareExport() async {
        do {
            let staff: [StaffMember]
            if let rows: [StaffMember] = try? await SupabaseClient.shared.get(
                table: "staff",
                query: [
                    URLQueryItem(name: "select", value: StaffMember.safeSelectColumns),
                    URLQueryItem(name: "order", value: "created_at.asc")
                ]
            ) {
                staff = rows
            } else {
                staff = (try? await SupabaseClient.shared.get(
                    table: "staff",
                    query: [
                        URLQueryItem(name: "select", value: StaffMember.safeLegacySelectColumns),
                        URLQueryItem(name: "order", value: "created_at.asc")
                    ]
                )) ?? []
            }
            exportURL = try ReportExporter.exportAuditCSV(logs: logs, staff: staff)
        } catch {}
    }
}
