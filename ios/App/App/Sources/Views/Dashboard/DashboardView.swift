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
    @Environment(\.colorScheme) private var colorScheme

    @State private var navPath = NavigationPath()
    @State private var showNotifications = false
    @State private var showAddMenuItem = false
    @State private var selectedHour: Int?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    private var todayPaymentSummary: PaymentSummary {
        ReportAnalytics.computePaymentSummary(orders: posStore.todayPaidOrders)
    }

    private var todayUpiTotal: Double {
        todayPaymentSummary.rows.first(where: { $0.method == "UPI" })?.value ?? 0
    }

    private var hourlyRevenue: [SalesBucket] {
        ReportAnalytics.buildSalesSeries(
            orders: posStore.todayPaidOrders,
            startDate: Date(),
            endDate: Date()
        )
    }

    var body: some View {
        NavigationStack(path: $navPath) {
            GeometryReader { geo in
                let isRegularLandscape = sizeClass == .regular && geo.size.width > geo.size.height
                ScrollView {
                    VStack(alignment: .leading, spacing: isRegularLandscape ? 12 : 14) {
                    // Header matching DashboardHeader.jsx
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Dashboard")
                                .font(.system(size: 28, weight: .bold))
                                .tracking(-0.4)
                            Text("Welcome back, \(authStore.staff?.displayName ?? settingsStore.settings.shopName)")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button {
                            showNotifications = true
                            HapticService.selection()
                        } label: {
                            ZStack(alignment: .topTrailing) {
                                Image(systemName: posStore.visibleAlerts.isEmpty ? "bell" : "bell.badge.fill")
                                    .font(.system(size: 18, weight: .medium))
                                    .foregroundStyle(.primary)
                                    .frame(width: 44, height: 44)
                                    .background(DigiPalette.card(colorScheme))
                                    .clipShape(Circle())
                                    .overlay(
                                        Circle().stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                                            .allowsHitTesting(false)
                                    )

                                if !posStore.visibleAlerts.isEmpty {
                                    Text("\(min(posStore.visibleAlerts.count, 99))")
                                        .font(.caption2.bold())
                                        .monospacedDigit()
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 5)
                                        .padding(.vertical, 1)
                                        .background(Color.red)
                                        .clipShape(Capsule())
                                        .offset(x: 3, y: -3)
                                }
                            }
                        }
                        .accessibilityLabel("Notifications, \(posStore.visibleAlerts.count) active alerts")
                    }
                    .padding(.horizontal, AppSpacing.md)

                    if posStore.isDashboardLoading {
                        VStack(spacing: 12) {
                            let skelCols = sizeClass == .regular
                                ? Array(repeating: GridItem(.flexible(), spacing: 12), count: 4)
                                : Array(repeating: GridItem(.flexible(), spacing: 12), count: 2)
                            LazyVGrid(columns: skelCols, spacing: 12) {
                                ForEach(0..<4, id: \.self) { _ in
                                    DigiSkeletonBox(height: 118, cornerRadius: 20)
                                }
                            }
                            DigiSkeletonBox(height: 205, cornerRadius: 22)
                            DigiSkeletonBox(height: 170, cornerRadius: 22)
                        }
                        .padding(.horizontal, AppSpacing.md)
                    } else {
                        // 4 KPI Cards (MetricsGrid.jsx)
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
                                    subtitle: revenueDeltaText,
                                    isPositiveDelta: (posStore.revenueDeltaPercent ?? 0) >= 0,
                                    showDeltaArrow: posStore.revenueDeltaPercent != nil,
                                    systemImage: "indianrupeesign",
                                    iconBg: accentColor.opacity(0.12),
                                    iconTint: accentColor
                                ) {
                                    CountingMoneyText(target: posStore.todayRevenue, currency: currency)
                                }
                            }
                            .buttonStyle(.plain)
                            .frame(maxHeight: .infinity)
                            .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))

                            Button {
                                if authStore.can(.menuManage) {
                                    selectedTab = .menu
                                }
                            } label: {
                                MetricTile(
                                    title: "Menu Items",
                                    subtitle: "\(posStore.availableMenuItemsCount) available",
                                    isPositiveDelta: false,
                                    showDeltaArrow: false,
                                    systemImage: "fork.knife.circle",
                                    iconBg: Color.purple.opacity(0.12),
                                    iconTint: Color.purple
                                ) {
                                    CountingIntText(target: posStore.menuItems.count)
                                }
                            }
                            .buttonStyle(.plain)
                            .frame(maxHeight: .infinity)
                            .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))

                            Button {
                                selectedTab = .dineIn
                            } label: {
                                MetricTile(
                                    title: "Dine In Active",
                                    subtitle: "\(posStore.openTakeawayOrdersCount) takeaway active",
                                    isPositiveDelta: false,
                                    showDeltaArrow: false,
                                    systemImage: "fork.knife",
                                    iconBg: Color.blue.opacity(0.12),
                                    iconTint: Color.blue
                                ) {
                                    CountingIntText(target: posStore.openDineInOrdersCount)
                                }
                            }
                            .buttonStyle(.plain)
                            .frame(maxHeight: .infinity)
                            .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))

                            Button {
                                navPath.append(DashboardDestination.orders)
                            } label: {
                                MetricTile(
                                    title: "Total Orders",
                                    subtitle: "\(posStore.openOrdersCount) still open",
                                    isPositiveDelta: false,
                                    showDeltaArrow: false,
                                    systemImage: "bag",
                                    iconBg: Color.orange.opacity(0.14),
                                    iconTint: Color.orange
                                ) {
                                    CountingIntText(target: posStore.todayPaidOrders.count + posStore.openOrdersCount)
                                }
                            }
                            .buttonStyle(.plain)
                            .frame(maxHeight: .infinity)
                            .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                        }
                        .padding(.horizontal, AppSpacing.md)

                        if isRegularLandscape {
                            // Fit the header, 4 aligned KPI cards, Revenue + Recent row, Quick Actions,
                            // and watermark cleanly on one iPad landscape screen above the floating tab bar.
                            let safeHeight = geo.size.height.isFinite ? geo.size.height : 720
                            let rowHeight = max(310, min(330, safeHeight - 400))
                            HStack(alignment: .top, spacing: 14) {
                                revenueChartCard(chartHeight: max(135, rowHeight - 172), fixedHeight: rowHeight)
                                    .frame(maxWidth: .infinity)
                                recentTransactionsCard(fixedHeight: rowHeight)
                                    .frame(width: min(480, max(340, geo.size.width * 0.42)))
                            }
                            .frame(height: rowHeight)
                            .padding(.horizontal, AppSpacing.md)
                        } else {
                            revenueChartCard(chartHeight: sizeClass == .regular ? 185 : 130, fixedHeight: nil)
                                .padding(.horizontal, AppSpacing.md)

                            recentTransactionsCard(fixedHeight: nil)
                                .padding(.horizontal, AppSpacing.md)
                        }
                    }

                    quickActionsSection
                        .padding(.horizontal, AppSpacing.md)

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.top, 12)
                .frame(maxWidth: .infinity, minHeight: max(0, geo.size.height.isFinite ? geo.size.height : 0))
            }
            .scrollIndicators(.hidden)
            }
            .digiScreenBackground(accent: accentColor)
            .toolbar(.hidden, for: .navigationBar)
            .refreshable {
                await posStore.refreshAll()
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
        return String(format: "%.1f%% vs yesterday", abs(delta))
    }

    private func revenueChartCard(chartHeight: CGFloat, fixedHeight: CGFloat?) -> some View {
        let maxRevenue = hourlyRevenue.map(\.revenue).max() ?? 0
        let yUpper = max(1.0, maxRevenue * 1.15)
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Revenue Overview")
                    .font(.headline.weight(.bold))
                Spacer()
                if authStore.can(.reportsView) {
                    Button("View All") {
                        navPath.append(DashboardDestination.reports)
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(accentColor)
                    .frame(minHeight: 36)
                }
            }

            HStack(alignment: .firstTextBaseline, spacing: 8) {
                CountingMoneyText(target: posStore.todayRevenue, currency: currency)
                    .font(.title2.bold())

                if let selectedHour,
                   let bucket = hourlyRevenue.first(where: { Int($0.label) == selectedHour }) {
                    Text("\(formatHour(selectedHour)): \(Formatters.formatMoney(bucket.revenue, currency: currency))")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(accentColor)
                } else {
                    let up = (posStore.revenueDeltaPercent ?? 0) >= 0
                    Text("\(up ? "▲" : "▼") \(revenueDeltaText)")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(up ? Color.green : Color.secondary)
                }
            }

            Chart(hourlyRevenue) { bucket in
                let hour = Int(bucket.label) ?? 0
                AreaMark(
                    x: .value("Hour", hour),
                    y: .value("Revenue", bucket.revenue)
                )
                .interpolationMethod(.monotone)
                .foregroundStyle(
                    LinearGradient(
                        colors: [accentColor.opacity(0.32), accentColor.opacity(0.01)],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )

                LineMark(
                    x: .value("Hour", hour),
                    y: .value("Revenue", bucket.revenue)
                )
                .interpolationMethod(.monotone)
                .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round))
                .foregroundStyle(accentColor)
            }
            .chartYScale(domain: 0...yUpper)
            .chartXScale(domain: -0.5...23.5)
            .chartYAxis {
                AxisMarks(position: .leading) { _ in
                    AxisGridLine(stroke: StrokeStyle(lineWidth: 0.5, dash: [3, 3]))
                        .foregroundStyle(Color.secondary.opacity(0.25))
                }
            }
            .chartXAxis {
                AxisMarks(values: [0, 6, 12, 18, 23]) { value in
                    AxisValueLabel {
                        if let h = value.as(Int.self) {
                            Text(formatHour(h, compact: sizeClass != .regular))
                                .font(.system(size: 10, weight: .medium))
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
            .chartXSelection(value: $selectedHour)
            .frame(height: chartHeight)

            if fixedHeight != nil {
                Spacer(minLength: 0)
            }

            HStack(spacing: 8) {
                HStack(spacing: 5) {
                    Image(systemName: "banknote")
                    Text("Cash")
                    CountingMoneyText(target: todayPaymentSummary.cashTotal, currency: currency)
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(.green)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(Color.green.opacity(0.12))
                .clipShape(Capsule())

                HStack(spacing: 5) {
                    Image(systemName: "iphone.gen3")
                    Text("UPI")
                    CountingMoneyText(target: todayUpiTotal, currency: currency)
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(.purple)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(Color.purple.opacity(0.12))
                .clipShape(Capsule())

                Spacer()
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .cardSurface(padding: AppSpacing.md, cornerRadius: 22)
        .frame(height: fixedHeight)
    }

    private func formatHour(_ h: Int, compact: Bool = false) -> String {
        if compact {
            if h == 0 { return "12a" }
            if h == 12 { return "12p" }
            return h > 12 ? "\(h - 12)p" : "\(h)a"
        }
        if h == 0 { return "12 AM" }
        if h == 12 { return "12 PM" }
        return h > 12 ? "\(h - 12) PM" : "\(h) AM"
    }

    private var quickActionsSection: some View {
        let items: [(title: String, icon: String, tint: Color, action: () -> Void)] = {
            var arr: [(String, String, Color, () -> Void)] = []
            if authStore.can(.menuManage) {
                arr.append(("Add Menu Item", "fork.knife", Color.blue, { showAddMenuItem = true }))
            }
            arr.append(("View Orders", "list.clipboard", Color.green, { navPath.append(DashboardDestination.orders) }))
            if authStore.can(.customersManage) {
                arr.append(("Customers", "person.2", Color.purple, { navPath.append(DashboardDestination.customers) }))
            }
            if authStore.can(.reportsView) {
                arr.append(("Reports", "chart.bar.xaxis", Color.pink, { navPath.append(DashboardDestination.reports) }))
            }
            return arr
        }()

        return Group {
            if !items.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Quick Actions")
                        .font(.headline.weight(.bold))

                    let cols = Array(repeating: GridItem(.flexible(), spacing: 10), count: max(2, items.count))
                    LazyVGrid(columns: cols, spacing: 10) {
                        ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                            Button {
                                HapticService.selection()
                                item.action()
                            } label: {
                                VStack(spacing: 6) {
                                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                                        .fill(item.tint.opacity(0.14))
                                        .frame(width: 48, height: 48)
                                        .overlay(
                                            Image(systemName: item.icon)
                                                .font(.system(size: 19, weight: .semibold))
                                                .foregroundStyle(item.tint)
                                        )

                                    Text(item.title)
                                        .font(.system(size: 11, weight: .medium))
                                        .foregroundStyle(.secondary)
                                        .multilineTextAlignment(.center)
                                        .lineLimit(2)
                                }
                                .frame(maxWidth: .infinity, minHeight: 68)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.top, 4)
            }
        }
    }

    private func recentTransactionsCard(fixedHeight: CGFloat?) -> some View {
        VStack(alignment: .leading, spacing: fixedHeight == nil ? 12 : 6) {
            HStack {
                Text("Recent Transactions")
                    .font(.headline.weight(.bold))
                Spacer()
                Button("View All") {
                    navPath.append(DashboardDestination.orders)
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(accentColor)
                .frame(minHeight: 36)
            }

            let recent = Array(posStore.todayPaidOrders.prefix(5))
            if recent.isEmpty {
                VStack {
                    Spacer(minLength: 0)
                    Text("No orders settled yet today.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 20)
                    Spacer(minLength: 0)
                }
            } else {
                VStack(spacing: 0) {
                    ForEach(recent) { order in
                        Button {
                            if let inv = order.invoiceNumber {
                                navPath.append(DashboardDestination.invoice(inv))
                            }
                        } label: {
                            let breakdown = order.paymentBreakdown
                            let iconName: String = breakdown.isSplit ? "square.split.2x1" : (breakdown.primaryMethod == "CASH" ? "banknote" : (breakdown.primaryMethod == "UPI" ? "iphone.gen3" : "creditcard"))
                            let tone: Color = breakdown.isSplit ? .teal : (breakdown.primaryMethod == "CASH" ? .green : (breakdown.primaryMethod == "UPI" ? .purple : .blue))
                            HStack(spacing: 12) {
                                Circle()
                                    .fill(tone.opacity(0.14))
                                    .frame(width: 40, height: 40)
                                    .overlay(
                                        Image(systemName: iconName)
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(tone)
                                    )

                                VStack(alignment: .leading, spacing: 2) {
                                    Text(order.displayGuestName)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.primary)
                                        .lineLimit(1)
                                    let splitNote = breakdown.isSplit ? " · Cash \(Formatters.formatMoney(breakdown.cashAmount, currency: currency)) + UPI \(Formatters.formatMoney(breakdown.upiAmount, currency: currency))" : ""
                                    Text("\(order.resolvedOrderType.displayName) · \(order.itemsCount) item\(order.itemsCount == 1 ? "" : "s")\(splitNote)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                }

                                Spacer()

                                VStack(alignment: .trailing, spacing: 2) {
                                    Text(Formatters.formatMoney(order.totalAmount, currency: currency))
                                        .font(.subheadline.weight(.bold))
                                        .monospacedDigit()
                                        .foregroundStyle(.primary)
                                    Text(Formatters.relativeTime(from: order.closedAt ?? order.createdAt))
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .frame(minHeight: fixedHeight == nil ? 54 : 42)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)

                        if order.id != recent.last?.id {
                            Divider()
                        }
                    }
                    if fixedHeight != nil {
                        Spacer(minLength: 0)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .cardSurface(padding: AppSpacing.md, cornerRadius: 22)
        .frame(height: fixedHeight)
    }
}

private struct MetricTile<ValueContent: View>: View {
    let title: String
    let subtitle: String
    let isPositiveDelta: Bool
    let showDeltaArrow: Bool
    let systemImage: String
    let iconBg: Color
    let iconTint: Color
    @ViewBuilder let valueContent: () -> ValueContent

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                Text(title)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                Spacer(minLength: 6)
                Circle()
                    .fill(iconBg)
                    .frame(width: 36, height: 36)
                    .overlay(
                        Image(systemName: systemImage)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(iconTint)
                    )
            }

            Spacer(minLength: 0)

            VStack(alignment: .leading, spacing: 3) {
                valueContent()
                    .font(.title2.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(.primary)
                    .minimumScaleFactor(0.75)
                    .lineLimit(1)

                HStack(spacing: 3) {
                    if showDeltaArrow {
                        Image(systemName: isPositiveDelta ? "arrow.up.right" : "arrow.down.right")
                            .font(.caption2.bold())
                    }
                    Text(subtitle)
                        .font(.caption2.weight(.medium))
                        .lineLimit(1)
                }
                .frame(minHeight: 15)
                .foregroundStyle(showDeltaArrow && isPositiveDelta ? Color.green : Color.secondary)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 100, maxHeight: .infinity, alignment: .topLeading)
        .cardSurface(padding: 14, cornerRadius: 20)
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
