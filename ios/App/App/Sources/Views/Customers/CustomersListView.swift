import SwiftUI

struct CustomersListView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore

    @State private var customers: [CustomerWithOrders] = []
    @State private var isLoading = false
    @State private var searchQuery = ""
    @State private var invoiceJumpText = ""
    @State private var showInvoiceJump = false
    @State private var editingCustomer: Customer?
    @State private var showCreateCustomer = false
    @State private var errorMessage: String?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var canEdit: Bool { !authStore.isLimited(.customersManage) && authStore.can(.customersManage) }

    private var filtered: [CustomerWithOrders] {
        let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return customers }
        return customers.filter {
            $0.name.localizedCaseInsensitiveContains(q)
            || $0.phone.localizedCaseInsensitiveContains(q)
            || ($0.email ?? "").localizedCaseInsensitiveContains(q)
        }
    }

    var body: some View {
        List {
            if canEdit {
                Section {
                    HStack {
                        TextField("Jump to invoice # (e.g. INV-1001)", text: $invoiceJumpText)
                            .textInputAutocapitalization(.characters)
                        Button("Go") {
                            if !invoiceJumpText.trimmingCharacters(in: .whitespaces).isEmpty {
                                showInvoiceJump = true
                            }
                        }
                        .disabled(invoiceJumpText.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }
            }

            if filtered.isEmpty && !isLoading {
                ContentUnavailableView(
                    "No Customers",
                    systemImage: "person.2",
                    description: Text("Customer profiles created manually or at checkout appear here.")
                )
            } else {
                ForEach(filtered) { customer in
                    NavigationLink {
                        CustomerDetailView(customerId: customer.id)
                    } label: {
                        HStack(spacing: 12) {
                            InitialsAvatar(name: customer.name)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(customer.name)
                                    .font(.headline)
                                Text(customer.phone)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            VStack(alignment: .trailing, spacing: 2) {
                                Text(Formatters.formatMoney(customer.totalSpent, currency: currency))
                                    .font(.subheadline.bold())
                                Text("\(customer.paidOrdersCount) orders")
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .padding(.vertical, 2)
                    }
                    .swipeActions(edge: .trailing) {
                        if canEdit {
                            Button("Delete", role: .destructive) {
                                Task { await deleteCustomer(customer) }
                            }
                            Button("Edit") {
                                editingCustomer = customer.asCustomer
                            }
                            .tint(.blue)
                        }
                    }
                }
            }

            Section {
                PoweredByWatermark()
                    .listRowBackground(Color.clear)
            }
        }
        .listStyle(.insetGrouped)
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Customers")
        .navigationBarTitleDisplayMode(.large)
        .searchable(text: $searchQuery, prompt: "Search name, phone, email...")
        .refreshable {
            await fetchCustomers()
        }
        .toolbar {
            if canEdit {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showCreateCustomer = true
                    } label: {
                        Image(systemName: "plus")
                            .frame(minWidth: 44, minHeight: 44)
                    }
                    .accessibilityLabel("Add customer")
                }
            }
        }
        .navigationDestination(isPresented: $showInvoiceJump) {
            OrderDetailView(invoiceNumber: invoiceJumpText.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        .sheet(isPresented: $showCreateCustomer) {
            CustomerEditSheet(customer: nil) {
                Task { await fetchCustomers() }
            }
        }
        .sheet(item: $editingCustomer) { cust in
            CustomerEditSheet(customer: cust) {
                Task { await fetchCustomers() }
            }
        }
        .alert("Customer Error", isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(errorMessage ?? "")
        }
        .task {
            await fetchCustomers()
        }
    }

    private func fetchCustomers() async {
        isLoading = customers.isEmpty
        defer { isLoading = false }
        do {
            customers = try await SupabaseClient.shared.get(
                table: "customers",
                query: [
                    URLQueryItem(name: "select", value: "*,orders(total_amount,status)"),
                    URLQueryItem(name: "order", value: "name.asc")
                ]
            )
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteCustomer(_ customer: CustomerWithOrders) async {
        if customer.paidOrdersCount > 0 || !(customer.orders ?? []).isEmpty {
            errorMessage = "Cannot delete \(customer.name) because they have existing orders."
            return
        }
        do {
            try await SupabaseClient.shared.delete(
                table: "customers",
                query: [URLQueryItem(name: "id", value: "eq.\(customer.id)")]
            )
            await fetchCustomers()
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct CustomerEditSheet: View {
    let customer: Customer?
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var phone = ""
    @State private var email = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Customer Info") {
                    TextField("Full Name", text: $name)
                        .textContentType(.name)
                    TextField("Phone Number", text: $phone)
                        .keyboardType(.phonePad)
                        .textContentType(.telephoneNumber)
                    TextField("Email (optional)", text: $email)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                }

                if let errorMessage {
                    Section {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle(customer == nil ? "New Customer" : "Edit Customer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task { await save() }
                    }
                    .disabled(isSaving)
                }
            }
            .onAppear {
                if let customer {
                    name = customer.name
                    phone = customer.phone
                    email = customer.email ?? ""
                }
            }
        }
    }

    private func save() async {
        let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanPhone = phone.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanName.isEmpty, !cleanPhone.isEmpty else {
            errorMessage = "Name and phone number are required."
            return
        }
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }

        do {
            if let customer {
                let _: [Customer] = try await SupabaseClient.shared.patch(
                    table: "customers",
                    query: [URLQueryItem(name: "id", value: "eq.\(customer.id)")],
                    body: [
                        "name": cleanName,
                        "phone": cleanPhone,
                        "email": email.nilIfEmpty as Any? ?? NSNull(),
                        "updated_at": Formatters.isoString(from: Date())
                    ]
                )
            } else {
                let _: [Customer] = try await SupabaseClient.shared.insert(
                    table: "customers",
                    body: [[
                        "name": cleanName,
                        "phone": cleanPhone,
                        "email": email.nilIfEmpty as Any? ?? NSNull()
                    ]]
                )
            }
            HapticService.notification(.success)
            onSaved()
            dismiss()
        } catch let err as SupabaseError where err.postgrestCode == "23505" {
            errorMessage = "A customer with that phone number already exists."
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}
