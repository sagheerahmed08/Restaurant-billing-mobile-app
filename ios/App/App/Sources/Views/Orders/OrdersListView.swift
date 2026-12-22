import SwiftUI

enum OrderListFilter: String, CaseIterable, Identifiable {
    case all = "All"
    case dineIn = "Dine In"
    case takeaway = "Take Away"
    case paid = "Paid"
    case open = "Open"
    case cancelled = "Cancelled"

    var id: String { rawValue }
}

enum OrderDatePreset: String, CaseIterable, Identifiable {
    case any = "Any date"
    case today = "Today"
    case yesterday = "Yesterday"
    case last7 = "7 Days"
    case last30 = "30 Days"
    case custom = "Custom"

    var id: String { rawValue }
}

struct OrdersListView: View {
    @Environment(ShopSettingsStore.self) private var settingsStore

    @State private var orders: [Order] = []
    @State private var totalCount = 0
    @State private var currentPage = 0
    @State private var isLoading = false
    @State private var searchQuery = ""
    @State private var selectedFilter: OrderListFilter = .all
    @State private var datePreset: OrderDatePreset = .any
    @State private var customStart = Calendar.current.date(byAdding: .day, value: -7, to: Date()) ?? Date()
    @State private var customEnd = Date()

    private let pageSize = 20
    private var currency: CurrencyConfig { settingsStore.settings.currency }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(OrderListFilter.allCases) { f in
                        Button(f.rawValue) {
                            selectedFilter = f
                            HapticService.selection()
                        }
                        .font(.caption.weight(selectedFilter == f ? .semibold : .regular))
                        .padding(.horizontal, 12)
                        .frame(minHeight: 34)
                        .background(selectedFilter == f ? Color.accentColor : Color(.secondarySystemGroupedBackground))
                        .foregroundStyle(selectedFilter == f ? .white : .primary)
                        .clipShape(Capsule())
                    }
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 8)
            }

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(OrderDatePreset.allCases) { p in
                        Button(p.rawValue) {
                            datePreset = p
                            HapticService.selection()
                        }
                        .font(.caption2.weight(datePreset == p ? .semibold : .regular))
                        .padding(.horizontal, 10)
                        .frame(minHeight: 30)
                        .background(datePreset == p ? Color.accentColor.opacity(0.2) : Color(.secondarySystemGroupedBackground))
                        .foregroundStyle(datePreset == p ? Color.accentColor : .secondary)
                        .clipShape(Capsule())
                    }
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.vertical, 6)
            }

            if datePreset == .custom {
                HStack {
                    DatePicker("From", selection: $customStart, displayedComponents: .date)
                        .labelsHidden()
                    Text("to").font(.caption).foregroundStyle(.secondary)
                    DatePicker("To", selection: $customEnd, displayedComponents: .date)
                        .labelsHidden()
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.bottom, 6)
            }

            List {
                if orders.isEmpty && !isLoading {
                    ContentUnavailableView.search(text: searchQuery)
                } else {
                    ForEach(orders) { order in
                        if let inv = order.invoiceNumber {
                            NavigationLink {
                                OrderDetailView(invoiceNumber: inv)
                            } label: {
                                orderRow(order)
                            }
                        } else {
                            orderRow(order)
                        }
                    }

                    if orders.count < totalCount {
                        Section {
                            Button {
                                Task { await loadOrders(page: currentPage + 1, append: true) }
                            } label: {
                                HStack {
                                    Spacer()
                                    if isLoading { ProgressView() } else { Text("Load More (\(orders.count) / \(totalCount))") }
                                    Spacer()
                                }
                            }
                            .frame(minHeight: 44)
                        }
                    }
                }

                Section {
                    PoweredByWatermark()
                        .listRowBackground(Color.clear)
                }
            }
            .listStyle(.insetGrouped)
            .refreshable {
                await loadOrders(page: 0, append: false)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle("Orders & Invoices")
        .navigationBarTitleDisplayMode(.large)
        .searchable(text: $searchQuery, prompt: "Search invoice #, customer, phone...")
        .task(id: "\(selectedFilter.rawValue)-\(datePreset.rawValue)-\(customStart.timeIntervalSince1970)-\(customEnd.timeIntervalSince1970)-\(searchQuery)") {
            try? await Task.sleep(nanoseconds: 250_000_000)
            await loadOrders(page: 0, append: false)
        }
    }

    private func orderRow(_ order: Order) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 8) {
                    Text(order.invoiceNumber ?? "Order")
                        .font(.headline)
                    StatusStageBadge(order: order)
                }
                Text("\(order.resolvedOrderType.displayName) · \(order.displayGuestName) · \(order.itemsCount) items")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text(Formatters.shortDateTime(from: order.createdAt))
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
            }
            Spacer()
            Text(Formatters.formatMoney(order.totalAmount, currency: currency))
                .font(.subheadline.bold())
        }
        .padding(.vertical, 4)
    }

    private func dateBounds() -> (Date, Date)? {
        let cal = Calendar.current
        let now = Date()
        switch datePreset {
        case .any:
            return nil
        case .today:
            return Formatters.dayBounds(for: now)
        case .yesterday:
            let y = cal.date(byAdding: .day, value: -1, to: now) ?? now
            return Formatters.dayBounds(for: y)
        case .last7:
            let s = cal.startOfDay(for: cal.date(byAdding: .day, value: -6, to: now) ?? now)
            return (s, Formatters.dayBounds(for: now).end)
        case .last30:
            let s = cal.startOfDay(for: cal.date(byAdding: .day, value: -29, to: now) ?? now)
            return (s, Formatters.dayBounds(for: now).end)
        case .custom:
            let s = cal.startOfDay(for: customStart)
            let e = Formatters.dayBounds(for: customEnd).end
            return (min(s, e), max(s, e))
        }
    }

    private func loadOrders(page: Int, append: Bool) async {
        isLoading = true
        defer { isLoading = false }

        var query: [URLQueryItem] = [
            URLQueryItem(name: "select", value: "id,invoice_number,order_type,fulfillment_status,status,customer_name,customer_phone,table_name,total_amount,created_at,closed_at,order_items(count)"),
            URLQueryItem(name: "order", value: "created_at.desc")
        ]

        switch selectedFilter {
        case .all: break
        case .dineIn: query.append(URLQueryItem(name: "order_type", value: "eq.dine_in"))
        case .takeaway: query.append(URLQueryItem(name: "order_type", value: "eq.takeaway"))
        case .paid: query.append(URLQueryItem(name: "status", value: "eq.paid"))
        case .open: query.append(URLQueryItem(name: "status", value: "eq.open"))
        case .cancelled: query.append(URLQueryItem(name: "status", value: "eq.cancelled"))
        }

        if let (start, end) = dateBounds() {
            query.append(URLQueryItem(name: "created_at", value: "gte.\(Formatters.isoString(from: start))"))
            query.append(URLQueryItem(name: "created_at", value: "lte.\(Formatters.isoString(from: end))"))
        }

        let cleanedSearch = searchQuery
            .replacingOccurrences(of: "[", with: "")
            .replacingOccurrences(of: "]", with: "")
            .replacingOccurrences(of: "(", with: "")
            .replacingOccurrences(of: ")", with: "")
            .replacingOccurrences(of: ",", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        if !cleanedSearch.isEmpty {
            let t = cleanedSearch
            query.append(URLQueryItem(name: "or", value: "(invoice_number.ilike.*\(t)*,customer_name.ilike.*\(t)*,customer_phone.ilike.*\(t)*,table_name.ilike.*\(t)*)"))
        }

        let from = page * pageSize
        let to = from + pageSize - 1
        do {
            let res: (items: [Order], count: Int) = try await SupabaseClient.shared.getWithCount(
                table: "orders",
                query: query,
                range: from...to
            )
            currentPage = page
            totalCount = res.count
            if append {
                orders.append(contentsOf: res.items)
            } else {
                orders = res.items
            }
        } catch {}
    }
}
