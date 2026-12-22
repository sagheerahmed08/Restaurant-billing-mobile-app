import SwiftUI
import Charts

enum DashboardDestination: Hashable {
    case orders
    case customers
    case reports
    case invoice(String)
}

struct DashboardView: View {
    @Binding var selectedTab: MainTab
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass

    @State private var navPath = NavigationPath()
    @State private var showNotifications = false
    @State private var showAddMenuItem = false
    @State private var selectedHour: Int?

    private var currency: CurrencyConfig { settingsStore.settings.currency }

    private var hourlyRevenue: [SalesBucket] {
        ReportAnalytics.buildSalesSeries(
            orders: posStore.todayPaidOrders,
            startDate: Date(),
            endDate: Date()
        )
    }

    var body: some View {
        NavigationStack(path: $navPath) {
            ScrollView {
                VStack(alignment: .leading, spacing: AppSpacing.md) {
                    // Subtitle Greeting
                    Text("Welcome back, \(authStore.staff?.displayName ?? "Team")")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, AppSpacing.md)

                    // 4 KPI Cards
                    let columns = sizeClass == .regular
                        ? Array(repeating: GridItem(.flexible(), spacing: 12), count: 4)
                        : Array(repeating: GridItem(.flexible(), spacing: 12), count: 2)

                    LazyVGrid(columns: columns, spacing: 12) {
                        Button {
                            if authStore.can(.reportsView) {
                                navPath.append(DashboardDestination.reports)
                            }
                        } label: {
                            MetricTile(
                                title: "Today's Revenue",
                                value: Formatters.formatMoney(posStore.todayRevenue, currency: currency),
                                subtitle: revenueDeltaText,
                                subtitleColor: (posStore.revenueDeltaPercent ?? 0) >= 0 ? .green : .red,
                                systemImage: "indianrupeesign.circle.fill",
                                accent: .blue
                            )
                        }
                        .buttonStyle(.plain)

                        Button {
                            if authStore.can(.menuManage) {
                                selectedTab = .menu
                            }
                        } label: {
                            MetricTile(
                                title: "Menu Items",
                                value: "\(posStore.menuItems.count)",
                                subtitle: "\(posStore.availableMenuItemsCount) available",
                                subtitleColor: .secondary,
                                systemImage: "menucard.fill",
                                accent: .orange
                            )
                        }
                        .buttonStyle(.plain)

                        Button {
                            selectedTab = .dineIn
                        } label: {
                            MetricTile(
                                title: "Dine In Active",
                                value: "\(posStore.openDineInOrdersCount)",
                                subtitle: "\(posStore.openTakeawayOrdersCount) takeaway active",
                                subtitleColor: .secondary,
                                systemImage: "fork.knife.circle.fill",
                                accent: .green
                            )
                        }
                        .buttonStyle(.plain)

                        Button {
                            navPath.append(DashboardDestination.orders)
                        } label: {
                            MetricTile(
                                title: "Total Orders",
                                value: "\(posStore.todayPaidOrders.count + posStore.openOrdersCount)",
                                subtitle: "\(posStore.openOrdersCount) still open",
                                subtitleColor: .secondary,
                                systemImage: "receipt.fill",
                                accent: .purple
                            )
                        }
                        .buttonStyle(.plain)
                    }
                    .padding(.horizontal, AppSpacing.md)
                    .redacted(reason: posStore.isDashboardLoading ? .placeholder : [])

                    // Revenue Chart Card
                    revenueChartCard
                        .padding(.horizontal, AppSpacing.md)

                    // Quick Actions
                    quickActionsSection
                        .padding(.horizontal, AppSpacing.md)

                    // Recent Transactions
                    recentTransactionsCard
                        .padding(.horizontal, AppSpacing.md)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.md)
                }
                .padding(.top, 4)
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Dashboard")
            .navigationBarTitleDisplayMode(.large)
            .refreshable {
                await posStore.refreshAll()
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showNotifications = true
                    } label: {
                        ZStack(alignment: .topTrailing) {
                            Image(systemName: posStore.visibleAlerts.isEmpty ? "bell" : "bell.badge.fill")
                                .font(.body)
                                .symbolRenderingMode(.hierarchical)
                                .frame(minWidth: 44, minHeight: 44)
                            if !posStore.visibleAlerts.isEmpty {
                                Text("\(min(posStore.visibleAlerts.count, 99))")
                                    .font(.caption2.bold())
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 5)
                                    .padding(.vertical, 1)
                                    .background(Color.red)
                                    .clipShape(Capsule())
                                    .offset(x: 4, y: 2)
                            }
                        }
                    }
                    .accessibilityLabel("Notifications, \(posStore.visibleAlerts.count) active alerts")
                }
            }
            .navigationDestination(for: DashboardDestination.self) { dest in
                switch dest {
                case .orders:
                    OrdersListView()
                case .customers:
                    CustomersListView()
                case .reports:
                    ReportsView()
                case .invoice(let inv):
                    OrderDetailView(invoiceNumber: inv)
                }
            }
            .sheet(isPresented: $showNotifications) {
                NotificationsSheet(selectedTab: $selectedTab)
            }
            .sheet(isPresented: $showAddMenuItem) {
                MenuItemFormSheet(editingItem: nil)
            }
        }
    }

    private var revenueDeltaText: String {
        guard let delta = posStore.revenueDeltaPercent else {
            return "\(posStore.todayPaidOrders.count) settled today"
        }
        let sign = delta >= 0 ? "+" : ""
        return "\(sign)\(String(format: "%.0f", delta))% vs yesterday"
    }

    private var revenueChartCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Today's Revenue")
                        .font(.headline)
                    if let selectedHour,
                       let bucket = hourlyRevenue.first(where: { Int($0.label) == selectedHour }) {
                        Text("\(bucket.label):00 — \(Formatters.formatMoney(bucket.revenue, currency: currency)) (\(bucket.ordersCount) orders)")
                            .font(.caption)
                            .foregroundStyle(Color.accentColor)
                    } else {
                        Text("Hourly settled sales")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer()
                if authStore.can(.reportsView) {
                    Button("View All") {
                        navPath.append(DashboardDestination.reports)
                    }
                    .font(.subheadline.weight(.medium))
                    .frame(minHeight: 44)
                }
            }

            Chart(hourlyRevenue) { bucket in
                AreaMark(
                    x: .value("Hour", Int(bucket.label) ?? 0),
                    y: .value("Revenue", bucket.revenue)
                )
                .interpolationMethod(.catmullRom)
                .foregroundStyle(
                    LinearGradient(
                        colors: [Color.accentColor.opacity(0.35), Color.accentColor.opacity(0.02)],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )

                LineMark(
                    x: .value("Hour", Int(bucket.label) ?? 0),
                    y: .value("Revenue", bucket.revenue)
                )
                .interpolationMethod(.catmullRom)
                .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round))
                .foregroundStyle(Color.accentColor)
            }
            .chartXAxis {
                AxisMarks(values: [0, 6, 12, 18, 23]) { value in
                    AxisValueLabel {
                        if let h = value.as(Int.self) {
                            Text("\(h)h")
                        }
                    }
                }
            }
            .chartXSelection(value: $selectedHour)
            .frame(height: 180)
        }
        .cardSurface()
    }

    private var quickActionsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Quick Actions")
                .font(.headline)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    if authStore.can(.menuManage) {
                        QuickActionButton(title: "Add Item", systemImage: "plus.circle.fill", tint: .orange) {
                            showAddMenuItem = true
                        }
                    }
                    QuickActionButton(title: "Orders", systemImage: "list.bullet.rectangle.portrait.fill", tint: .blue) {
                        navPath.append(DashboardDestination.orders)
                    }
                    QuickActionButton(title: "Customers", systemImage: "person.2.fill", tint: .green) {
                        navPath.append(DashboardDestination.customers)
                    }
                    if authStore.can(.reportsView) {
                        QuickActionButton(title: "Reports", systemImage: "chart.bar.xaxis", tint: .purple) {
                            navPath.append(DashboardDestination.reports)
                        }
                    }
                }
            }
        }
    }

    private var recentTransactionsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Recent Transactions")
                    .font(.headline)
                Spacer()
                Button("See All") {
                    navPath.append(DashboardDestination.orders)
                }
                .font(.subheadline.weight(.medium))
                .frame(minHeight: 44)
            }

            let recent = Array(posStore.todayPaidOrders.prefix(5))
            if recent.isEmpty {
                ContentUnavailableView(
                    "No settled orders yet today",
                    systemImage: "tray",
                    description: Text("New settled Dine In and Take Away bills will appear here.")
                )
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
            } else {
                VStack(spacing: 0) {
                    ForEach(recent) { order in
                        Button {
                            if let inv = order.invoiceNumber {
                                navPath.append(DashboardDestination.invoice(inv))
                            }
                        } label: {
                            HStack(spacing: 12) {
                                let pm = PaymentMethod(rawValue: (order.paymentMethod ?? "CASH").uppercased()) ?? .cash
                                Image(systemName: pm.iconName)
                                    .font(.title3)
                                    .foregroundStyle(Color.accentColor)
                                    .frame(width: 40, height: 40)
                                    .background(Color.accentColor.opacity(0.12))
                                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                                VStack(alignment: .leading, spacing: 2) {
                                    Text(order.invoiceNumber ?? "Order")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.primary)
                                    Text("\(order.resolvedOrderType.displayName) · \(order.displayGuestName) · \(order.itemsCount) items")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }

                                Spacer()

                                VStack(alignment: .trailing, spacing: 2) {
                                    Text(Formatters.formatMoney(order.totalAmount, currency: currency))
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(.primary)
                                    Text(Formatters.relativeTime(from: order.closedAt ?? order.createdAt))
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .frame(minHeight: 54)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)

                        if order.id != recent.last?.id {
                            Divider()
                        }
                    }
                }
            }
        }
        .cardSurface()
    }
}

private struct MetricTile: View {
    let title: String
    let value: String
    let subtitle: String
    let subtitleColor: Color
    let systemImage: String
    let accent: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(title)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer()
                Image(systemName: systemImage)
                    .font(.body)
                    .foregroundStyle(accent)
            }

            Text(value)
                .font(.title3.weight(.bold))
                .foregroundStyle(.primary)
                .minimumScaleFactor(0.75)
                .lineLimit(1)

            Text(subtitle)
                .font(.caption2)
                .foregroundStyle(subtitleColor)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface()
    }
}

private struct QuickActionButton: View {
    let title: String
    let systemImage: String
    let tint: Color
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 14)
                .frame(minHeight: 44)
                .background(tint.opacity(0.14))
                .foregroundStyle(tint)
                .clipShape(Capsule())
        }
    }
}

struct NotificationsSheet: View {
    @Binding var selectedTab: MainTab
    @Environment(POSStore.self) private var posStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        @Bindable var pos = posStore
        NavigationStack {
            List {
                Section {
                    Toggle("Mute Sound Alerts", isOn: $pos.isAlertsMuted)
                }

                if posStore.visibleAlerts.isEmpty {
                    ContentUnavailableView(
                        "All Caught Up",
                        systemImage: "bell.slash",
                        description: Text("No open order alerts right now.")
                    )
                } else {
                    Section("Open Order Alerts (\(posStore.visibleAlerts.count))") {
                        ForEach(posStore.visibleAlerts) { alert in
                            Button {
                                selectedTab = alert.resolvedOrderType == .takeaway ? .takeaway : .dineIn
                                dismiss()
                            } label: {
                                HStack(spacing: 12) {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text("\(alert.invoiceNumber ?? "Order") · \(alert.resolvedOrderType.displayName)")
                                            .font(.subheadline.weight(.semibold))
                                        Text("\(alert.displayGuestName) · \(alert.resolvedFulfillment.displayName)")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text(Formatters.formatMoney(alert.totalAmount, currency: settingsStore.settings.currency))
                                        .font(.subheadline.weight(.bold))
                                }
                            }
                            .swipeActions(edge: .trailing) {
                                Button("Dismiss", role: .destructive) {
                                    posStore.dismissAlert(alert.id)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Alerts")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    if !posStore.visibleAlerts.isEmpty {
                        Button("Clear All") {
                            posStore.dismissAllAlerts()
                        }
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
