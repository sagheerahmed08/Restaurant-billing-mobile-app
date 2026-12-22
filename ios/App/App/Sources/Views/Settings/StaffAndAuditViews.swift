import SwiftUI

struct StaffSettingsView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore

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

    var body: some View {
        List {
            if authStore.isOwner {
                Section("Primary Owner") {
                    LabeledContent("Owner Email", value: settingsStore.settings.ownerEmail.nilIfEmpty ?? authStore.staff?.email ?? "—")
                    Button("Change Owner Email") {
                        showChangeOwnerEmail = true
                    }
                }
            }

            Section("Your Security") {
                Button("Change Your Password") {
                    showChangeOwnPassword = true
                }
            }

            Section("Staff Accounts (\(staffList.count))") {
                ForEach(staffList) { member in
                    let isSelf = member.id == authStore.staff?.id
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(member.displayName)
                                    .font(.headline)
                                Text(member.email)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text((member.isActive ?? false) ? "Active" : "Inactive")
                                .font(.caption2.bold())
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background((member.isActive ?? false) ? Color.green.opacity(0.16) : Color.red.opacity(0.16))
                                .foregroundStyle((member.isActive ?? false) ? .green : .red)
                                .clipShape(Capsule())
                        }

                        if authStore.can(.staffRoles) {
                            HStack {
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
                                .disabled(isSelf)

                                Spacer()

                                if !isSelf {
                                    Toggle("Active", isOn: Binding(
                                        get: { member.isActive ?? false },
                                        set: { _ in Task { await toggleActive(member) } }
                                    ))
                                    .labelsHidden()
                                }
                            }
                        } else {
                            Text("Role: \(member.role?.displayName ?? "Staff")")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }

                        if authStore.isOwner && member.role != .owner {
                            Toggle("Can Edit Settled Invoices", isOn: Binding(
                                get: { member.canEditInvoices ?? false },
                                set: { next in Task { await toggleEditGrant(member, allow: next) } }
                            ))
                            .font(.subheadline)
                        }

                        if authStore.can(.staffManage) {
                            HStack(spacing: 12) {
                                Button("Rename") {
                                    renameTarget = member
                                    renameText = member.fullName ?? ""
                                }
                                .font(.caption.weight(.semibold))

                                Button("Reset Email") {
                                    Task { await sendResetCode(to: member.email) }
                                }
                                .font(.caption.weight(.semibold))

                                if member.role != .owner && !isSelf {
                                    Button("Set Password") {
                                        passwordTarget = member
                                    }
                                    .font(.caption.weight(.semibold))
                                }
                            }
                            .buttonStyle(.borderless)
                            .padding(.top, 2)
                        }
                    }
                    .padding(.vertical, 4)
                }
            }

            if let statusMessage {
                Section {
                    Label(statusMessage, systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                }
            }
            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red)
                }
            }
        }
        .listStyle(.insetGrouped)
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
                        Image(systemName: "person.badge.plus")
                            .frame(minWidth: 44, minHeight: 44)
                    }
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

    private func fetchStaff() async {
        isLoading = staffList.isEmpty
        defer { isLoading = false }
        do {
            staffList = try await SupabaseClient.shared.get(
                table: "staff",
                query: [
                    URLQueryItem(name: "select", value: "*"),
                    URLQueryItem(name: "order", value: "created_at.asc")
                ]
            )
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func updateRole(_ member: StaffMember, role: StaffRole) async {
        do {
            let _: [StaffMember] = try await SupabaseClient.shared.patch(
                table: "staff",
                query: [URLQueryItem(name: "id", value: "eq.\(member.id)")],
                body: ["role": role.rawValue]
            )
            await fetchStaff()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleActive(_ member: StaffMember) async {
        do {
            let _: [StaffMember] = try await SupabaseClient.shared.patch(
                table: "staff",
                query: [URLQueryItem(name: "id", value: "eq.\(member.id)")],
                body: ["is_active": !(member.isActive ?? false)]
            )
            await fetchStaff()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func toggleEditGrant(_ member: StaffMember, allow: Bool) async {
        do {
            let _: [StaffMember] = try await SupabaseClient.shared.patch(
                table: "staff",
                query: [URLQueryItem(name: "id", value: "eq.\(member.id)")],
                body: ["can_edit_invoices": allow]
            )
            await fetchStaff()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func rename(_ member: StaffMember) async {
        do {
            let _: [StaffMember] = try await SupabaseClient.shared.patch(
                table: "staff",
                query: [URLQueryItem(name: "id", value: "eq.\(member.id)")],
                body: ["full_name": renameText.nilIfEmpty as Any? ?? NSNull()]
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
    @State private var logs: [AuditLogEntry] = []
    @State private var totalCount = 0
    @State private var currentPage = 0
    @State private var category: AuditCategory = .all
    @State private var isLoading = false
    @State private var exportURL: URL?

    private let pageSize = 25

    var body: some View {
        VStack(spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(AuditCategory.allCases) { cat in
                        Button(cat.displayName) {
                            category = cat
                            HapticService.selection()
                        }
                        .font(.caption.weight(category == cat ? .semibold : .regular))
                        .padding(.horizontal, 12)
                        .frame(minHeight: 34)
                        .background(category == cat ? Color.accentColor : Color(.secondarySystemGroupedBackground))
                        .foregroundStyle(category == cat ? .white : .primary)
                        .clipShape(Capsule())
                    }
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.vertical, 8)
            }

            List {
                if logs.isEmpty && !isLoading {
                    ContentUnavailableView("No Security Events", systemImage: "shield")
                } else {
                    ForEach(logs) { log in
                        DisclosureGroup {
                            if let target = log.targetEmail?.nilIfEmpty {
                                LabeledContent("Target", value: target).font(.caption)
                            }
                            if let meta = log.metadata, !meta.isEmpty {
                                ForEach(meta.keys.sorted(), id: \.self) { k in
                                    LabeledContent(k, value: meta[k]?.readableString ?? "")
                                        .font(.caption2.monospaced())
                                }
                            }
                        } label: {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(log.eventType)
                                    .font(.subheadline.weight(.semibold))
                                Text("\(log.actorEmail ?? "System") · \(Formatters.shortDateTime(from: log.createdAt))")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }

                    if logs.count < totalCount {
                        Button("Load More (\(logs.count) / \(totalCount))") {
                            Task { await loadLogs(page: currentPage + 1, append: true) }
                        }
                        .frame(maxWidth: .infinity, minHeight: 44)
                    }
                }
            }
            .listStyle(.insetGrouped)
            .refreshable {
                await loadLogs(page: 0, append: false)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Audit Logs")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let exportURL {
                    ShareLink(item: exportURL) {
                        Image(systemName: "square.and.arrow.up")
                    }
                } else {
                    Button {
                        Task { await prepareExport() }
                    } label: {
                        Image(systemName: "arrow.down.doc")
                    }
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
            let staff: [StaffMember] = (try? await SupabaseClient.shared.get(
                table: "staff",
                query: [
                    URLQueryItem(name: "select", value: "id,email,full_name,role,is_active,must_change_password,pin_hash,pin_failed_attempts,pin_locked_until,can_edit_invoices,created_at"),
                    URLQueryItem(name: "order", value: "created_at.asc")
                ]
            )) ?? []
            exportURL = try ReportExporter.exportAuditCSV(logs: logs, staff: staff)
        } catch {}
    }
}
