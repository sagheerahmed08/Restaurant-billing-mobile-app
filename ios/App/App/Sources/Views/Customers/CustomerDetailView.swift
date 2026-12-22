import SwiftUI

struct CustomerDetailView: View {
    let customerId: String

    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore

    @State private var customer: Customer?
    @State private var orders: [Order] = []
    @State private var isLoading = true
    @State private var showEditSheet = false
    @State private var printError: String?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var canEdit: Bool { !authStore.isLimited(.customersManage) && authStore.can(.customersManage) }

    private var totalSpent: Double {
        Formatters.roundMoney(orders.reduce(0) { $0 + $1.totalAmount })
    }

    var body: some View {
        List {
            if let customer {
                Section("Profile") {
                    HStack(spacing: 14) {
                        InitialsAvatar(name: customer.name, size: 52)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(customer.name)
                                .font(.title3.bold())
                            Text(customer.phone)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                            if let em = customer.email?.nilIfEmpty {
                                Text(em)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                    .padding(.vertical, 4)

                    LabeledContent("Paid Orders", value: "\(orders.count)")
                    LabeledContent("Total Spent", value: Formatters.formatMoney(totalSpent, currency: currency))
                    if let created = customer.createdAt {
                        LabeledContent("Customer Since", value: Formatters.shortDateTime(from: created))
                    }
                }

                Section("Purchase History (\(orders.count))") {
                    if orders.isEmpty {
                        Text("No settled invoices yet.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(orders) { order in
                            HStack {
                                NavigationLink {
                                    if let inv = order.invoiceNumber {
                                        OrderDetailView(invoiceNumber: inv)
                                    }
                                } label: {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(order.invoiceNumber ?? "Order")
                                            .font(.headline)
                                        Text("\(order.resolvedOrderType.displayName) · \(Formatters.shortDateTime(from: order.closedAt ?? order.createdAt))")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                }

                                Spacer()

                                Text(Formatters.formatMoney(order.totalAmount, currency: currency))
                                    .font(.subheadline.bold())

                                Button {
                                    Task { await quickPrint(order) }
                                } label: {
                                    Image(systemName: "printer")
                                        .frame(minWidth: 44, minHeight: 44)
                                }
                                .buttonStyle(.borderless)
                                .accessibilityLabel("Print receipt \(order.invoiceNumber ?? "")")
                            }
                        }
                    }
                }
            } else if !isLoading {
                ContentUnavailableView("Customer Not Found", systemImage: "person.slash")
            }

            Section {
                PoweredByWatermark()
                    .listRowBackground(Color.clear)
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(customer?.name ?? "Customer")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if canEdit, customer != nil {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Edit") { showEditSheet = true }
                }
            }
        }
        .sheet(isPresented: $showEditSheet) {
            if let customer {
                CustomerEditSheet(customer: customer) {
                    Task { await fetchDetail() }
                }
            }
        }
        .alert("Print Error", isPresented: Binding(get: { printError != nil }, set: { if !$0 { printError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(printError ?? "")
        }
        .task {
            await fetchDetail()
        }
    }

    private func fetchDetail() async {
        isLoading = customer == nil
        defer { isLoading = false }
        do {
            async let custReq: [Customer] = SupabaseClient.shared.get(
                table: "customers",
                query: [
                    URLQueryItem(name: "select", value: "*"),
                    URLQueryItem(name: "id", value: "eq.\(customerId)"),
                    URLQueryItem(name: "limit", value: "1")
                ]
            )
            async let ordersReq: [Order] = SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: "*,order_items(*)"),
                    URLQueryItem(name: "customer_id", value: "eq.\(customerId)"),
                    URLQueryItem(name: "status", value: "eq.paid"),
                    URLQueryItem(name: "order", value: "closed_at.desc")
                ]
            )
            let (custRows, ordRows) = try await (custReq, ordersReq)
            customer = custRows.first
            orders = ordRows
        } catch {}
    }

    private func quickPrint(_ order: Order) async {
        do {
            try await ReceiptPrinterCoordinator.printOrder(
                order,
                shop: settingsStore.settings,
                printer: settingsStore.printerSettings
            )
        } catch {
            printError = error.localizedDescription
        }
    }
}
