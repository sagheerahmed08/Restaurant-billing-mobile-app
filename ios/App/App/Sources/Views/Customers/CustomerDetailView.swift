import SwiftUI

struct CustomerDetailView: View {
    let customerId: String

    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var customer: Customer?
    @State private var orders: [Order] = []
    @State private var isLoading = true
    @State private var showEditSheet = false
    @State private var printError: String?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var canEdit: Bool { !authStore.isLimited(.customersManage) && authStore.can(.customersManage) }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    private var totalSpent: Double {
        Formatters.roundMoney(orders.reduce(0) { $0 + $1.totalAmount })
    }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if let customer {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("PROFILE")
                                .font(.caption.weight(.bold))
                                .tracking(0.8)
                                .foregroundStyle(.secondary)

                            HStack(spacing: 14) {
                                InitialsAvatar(name: customer.name, color: accentColor, size: 52)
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
                                Spacer()
                            }

                            Divider()
                            LabeledContent("Paid Orders", value: "\(orders.count)").font(.subheadline)
                            Divider()
                            LabeledContent("Total Spent", value: Formatters.formatMoney(totalSpent, currency: currency)).font(.subheadline)
                            if let created = customer.createdAt {
                                Divider()
                                LabeledContent("Customer Since", value: Formatters.shortDateTime(from: created)).font(.subheadline)
                            }
                        }
                        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)

                        VStack(alignment: .leading, spacing: 10) {
                            Text("PURCHASE HISTORY (\(orders.count))")
                                .font(.caption.weight(.bold))
                                .tracking(0.8)
                                .foregroundStyle(.secondary)

                            if orders.isEmpty {
                                Text("No settled invoices yet.")
                                    .font(.subheadline)
                                    .foregroundStyle(.secondary)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 16)
                            } else {
                                ForEach(Array(orders.enumerated()), id: \.element.id) { idx, order in
                                    HStack(spacing: 10) {
                                        NavigationLink {
                                            if let inv = order.invoiceNumber {
                                                OrderDetailView(invoiceNumber: inv)
                                            }
                                        } label: {
                                            VStack(alignment: .leading, spacing: 3) {
                                                Text(order.invoiceNumber ?? "Order")
                                                    .font(.headline)
                                                    .foregroundStyle(.primary)
                                                Text("\(order.resolvedOrderType.displayName) · \(Formatters.shortDateTime(from: order.closedAt ?? order.createdAt))")
                                                    .font(.caption)
                                                    .foregroundStyle(.secondary)
                                            }
                                        }
                                        .buttonStyle(.plain)

                                        Spacer()

                                        Text(Formatters.formatMoney(order.totalAmount, currency: currency))
                                            .font(.subheadline.bold())
                                            .monospacedDigit()

                                        Button {
                                            Task { await quickPrint(order) }
                                        } label: {
                                            Image(systemName: "printer")
                                                .frame(minWidth: 44, minHeight: 44)
                                                .foregroundStyle(accentColor)
                                        }
                                        .buttonStyle(.plain)
                                        .accessibilityLabel("Print receipt \(order.invoiceNumber ?? "")")
                                    }
                                    if idx < orders.count - 1 { Divider() }
                                }
                            }
                        }
                        .cardSurface(padding: AppSpacing.md, cornerRadius: 20)
                    } else if !isLoading {
                        ContentUnavailableView("Customer Not Found", systemImage: "person.slash")
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 40)
                            .cardSurface(padding: AppSpacing.lg, cornerRadius: 20)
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
