import SwiftUI
import Charts

enum ReportRangePreset: String, CaseIterable, Identifiable {
    case today = "Today"
    case yesterday = "Yesterday"
    case days7 = "7 Days"
    case days30 = "30 Days"
    case custom = "Custom"
    var id: String { rawValue }
}

struct ReportsView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme
    @Namespace private var rankNamespace

    @State private var preset: ReportRangePreset = .today
    @State private var customStart = Calendar.current.date(byAdding: .day, value: -6, to: Date()) ?? Date()
    @State private var customEnd = Date()

    @State private var paidOrders: [Order] = []
    @State private var cancelledOrders: [Order] = []
    @State private var itemRows: [ReportOrderItemRow] = []
    @State private var newCustomersCount = 0
    @State private var isLoading = false
    @State private var rankByRevenue = false
    @State private var exportURL: URL?
    @State private var exportError: String?
    @State private var isExporting = false

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    private var bounds: (start: Date, end: Date) {
        let cal = Calendar.current
        let now = Date()
        switch preset {
        case .today:
            return Formatters.dayBounds(for: now)
        case .yesterday:
            let y = cal.date(byAdding: .day, value: -1, to: now) ?? now
            return Formatters.dayBounds(for: y)
        case .days7:
            let s = cal.startOfDay(for: cal.date(byAdding: .day, value: -6, to: now) ?? now)
            return (s, Formatters.dayBounds(for: now).end)
        case .days30:
            let s = cal.startOfDay(for: cal.date(byAdding: .day, value: -29, to: now) ?? now)
            return (s, Formatters.dayBounds(for: now).end)
        case .custom:
            let s = cal.startOfDay(for: customStart)
            let e = Formatters.dayBounds(for: customEnd).end
            return (min(s, e), max(s, e))
        }
    }

    private var grossNet: GrossNetMetrics { ReportAnalytics.computeGrossNetSales(orders: paidOrders) }
    private var peak: PeakMetrics { ReportAnalytics.computePeakMetrics(orders: paidOrders, startDate: bounds.start, endDate: bounds.end) }
    private var channels: ChannelRatioMetrics { ReportAnalytics.computeChannelRatio(orders: paidOrders) }
    private var payments: PaymentSummary { ReportAnalytics.computePaymentSummary(orders: paidOrders) }
    private var rankedItems: (byQty: [TopSellingItem], byRevenue: [TopSellingItem]) { ReportAnalytics.rankSellingItems(rows: itemRows) }
    private var series: [SalesBucket] { ReportAnalytics.buildSalesSeries(orders: paidOrders, startDate: bounds.start, endDate: bounds.end) }

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: AppSpacing.md) {
                DigiFilterPills(
                    options: ReportRangePreset.allCases.map { DigiPillOption(value: $0, label: $0.rawValue) },
                    selection: $preset
                )

                if preset == .custom {
                    HStack {
                        DatePicker("From", selection: $customStart, displayedComponents: .date).labelsHidden()
                        Text("to").font(.caption).foregroundStyle(.secondary)
                        DatePicker("To", selection: $customEnd, displayedComponents: .date).labelsHidden()
                    }
                    .padding(.horizontal, AppSpacing.md)
                }

                // 4 Summary Tiles
                let cols = sizeClass == .regular
                    ? Array(repeating: GridItem(.flexible(), spacing: 12), count: 4)
                    : Array(repeating: GridItem(.flexible(), spacing: 12), count: 2)
                LazyVGrid(columns: cols, spacing: 12) {
                    summaryCard(title: "Total Collected", subtitle: "\(paidOrders.count) paid orders", icon: "indianrupeesign", tone: accentColor) {
                        CountingMoneyText(target: grossNet.totalCollected, currency: currency, appearDuration: 0.60)
                    }
                    summaryCard(title: "Net Sales", subtitle: "Excl. tax & discounts", icon: "chart.line.uptrend.xyaxis", tone: .green) {
                        CountingMoneyText(target: grossNet.netSales, currency: currency, appearDuration: 0.60)
                    }
                    summaryCard(
                        title: "Avg Order Value",
                        subtitle: "\(newCustomersCount) new customer\(newCustomersCount == 1 ? "" : "s")",
                        icon: "bag",
                        tone: .purple
                    ) {
                        CountingMoneyText(target: paidOrders.isEmpty ? 0 : grossNet.totalCollected / Double(paidOrders.count), currency: currency, appearDuration: 0.60)
                    }
                    summaryCard(
                        title: "Most Selling Item",
                        value: rankedItems.byQty.first?.displayName ?? "—",
                        subtitle: rankedItems.byQty.first.map { "\($0.qty) sold · \(Formatters.formatMoney($0.revenue, currency: currency))" } ?? "No items",
                        icon: "rosette",
                        tone: .orange
                    )
                }
                .padding(.horizontal, AppSpacing.md)

                if paidOrders.isEmpty && !isLoading {
                    ContentUnavailableView(
                        "No Paid Orders in Range",
                        systemImage: "chart.bar.doc.horizontal",
                        description: Text("Try selecting 7 Days, 30 Days, or a custom date window.")
                    )
                    .cardSurface(padding: AppSpacing.lg, cornerRadius: 20)
                    .padding(.horizontal, AppSpacing.md)
                } else if sizeClass == .regular {
                    HStack(alignment: .top, spacing: 14) {
                        salesTrendCard.frame(maxWidth: .infinity)
                        peakTimingCard.frame(maxWidth: .infinity)
                    }
                    .padding(.horizontal, AppSpacing.md)

                    HStack(alignment: .top, spacing: 14) {
                        grossNetCard.frame(maxWidth: .infinity)
                        channelRatioCard.frame(maxWidth: .infinity)
                    }
                    .padding(.horizontal, AppSpacing.md)

                    HStack(alignment: .top, spacing: 14) {
                        paymentCollectionsCard.frame(maxWidth: .infinity)
                        topItemsCard.frame(maxWidth: .infinity)
                    }
                    .padding(.horizontal, AppSpacing.md)
                } else {
                    salesTrendCard.padding(.horizontal, AppSpacing.md)
                    peakTimingCard.padding(.horizontal, AppSpacing.md)
                    grossNetCard.padding(.horizontal, AppSpacing.md)
                    channelRatioCard.padding(.horizontal, AppSpacing.md)
                    paymentCollectionsCard.padding(.horizontal, AppSpacing.md)
                    topItemsCard.padding(.horizontal, AppSpacing.md)
                }

                if authStore.can(.auditView) {
                    registerAuditCard.padding(.horizontal, AppSpacing.md)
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
        .navigationTitle("Reports")
        .navigationBarTitleDisplayMode(.large)
        .refreshable {
            await fetchReports()
        }
        .toolbar {
            if authStore.can(.reportsExport) {
                ToolbarItem(placement: .topBarTrailing) {
                    if let exportURL {
                        ShareLink(item: exportURL) {
                            Image(systemName: "square.and.arrow.up")
                                .frame(minWidth: 44, minHeight: 44)
                        }
                    } else {
                        Button {
                            Task { await prepareExport() }
                        } label: {
                            if isExporting {
                                ProgressView()
                            } else {
                                Label("Export CSV", systemImage: "arrow.down.doc")
                            }
                        }
                    }
                }
            }
        }
        .alert("Export Error", isPresented: Binding(get: { exportError != nil }, set: { if !$0 { exportError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(exportError ?? "")
        }
        .task(id: "\(preset.rawValue)-\(customStart.timeIntervalSince1970)-\(customEnd.timeIntervalSince1970)") {
            exportURL = nil
            await fetchReports()
        }
    }

    private func summaryCard(title: String, value: String, subtitle: String, icon: String, tone: Color) -> some View {
        summaryCard(title: title, subtitle: subtitle, icon: icon, tone: tone) {
            Text(value).monospacedDigit()
        }
    }

    private func summaryCard<ValueView: View>(title: String, subtitle: String, icon: String, tone: Color, @ViewBuilder valueView: () -> ValueView) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(title)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
                Spacer()
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .fill(tone.opacity(0.14))
                    .frame(width: 32, height: 32)
                    .overlay(
                        Image(systemName: icon)
                            .font(.caption.bold())
                            .foregroundStyle(tone)
                    )
            }
            valueView()
                .font(.title3.bold())
                .monospacedDigit()
                .foregroundStyle(.primary)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text(subtitle)
                .font(.caption2)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface(padding: 14, cornerRadius: 20)
    }

    private var salesTrendCard: some View {
        let maxRev = series.map(\.revenue).max() ?? 0
        let yUpper = max(1.0, maxRev * 1.15)
        return VStack(alignment: .leading, spacing: 10) {
            Text("Sales Trend")
                .font(.headline.bold())
            Chart(series) { b in
                AreaMark(x: .value("Period", b.label), y: .value("Revenue", b.revenue))
                    .foregroundStyle(LinearGradient(colors: [accentColor.opacity(0.32), .clear], startPoint: .top, endPoint: .bottom))
                    .interpolationMethod(.monotone)
                LineMark(x: .value("Period", b.label), y: .value("Revenue", b.revenue))
                    .foregroundStyle(accentColor)
                    .interpolationMethod(.monotone)
            }
            .chartYScale(domain: 0...yUpper)
            .chartXAxis {
                AxisMarks(values: .automatic(desiredCount: sizeClass == .regular ? 8 : 5)) { _ in
                    AxisGridLine()
                    AxisValueLabel()
                        .font(.system(size: 10, weight: .medium))
                }
            }
            .frame(height: 170)
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private var peakTimingCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Sales Peak Time & Day")
                .font(.headline.bold())

            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Peak Hour").font(.caption).foregroundStyle(.secondary)
                    Text(peak.peakHour.map { "\($0.label) (\($0.count) orders)" } ?? "—")
                        .font(.subheadline.bold())
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text(peak.isMultiDay ? "Peak Day" : "Selected Day").font(.caption).foregroundStyle(.secondary)
                    Text(peak.peakDay?.label ?? "—")
                        .font(.subheadline.bold())
                }
            }

            if let bestDate = peak.bestDateLabel {
                Text("Best Date: \(bestDate) · \(Formatters.formatMoney(peak.bestDateValue, currency: currency)) (\(peak.bestDateCount) orders)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Chart(peak.hourlyBuckets.filter { $0.hour >= 6 && $0.hour <= 23 }) { bucket in
                BarMark(x: .value("Hour", "\(bucket.hour)"), y: .value("Sales", bucket.value))
                    .foregroundStyle(bucket.hour == peak.peakHour?.hour ? Color.orange : accentColor.opacity(0.72))
                    .cornerRadius(4)
            }
            .chartXAxis {
                AxisMarks(values: .automatic(desiredCount: sizeClass == .regular ? 9 : 6)) { _ in
                    AxisValueLabel()
                        .font(.system(size: 10, weight: .medium))
                }
            }
            .frame(height: 130)
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private var grossNetCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Net & Gross Sales")
                .font(.headline.bold())
            LabeledContent("Gross Sales", value: Formatters.formatMoney(grossNet.grossSales, currency: currency))
            LabeledContent("Discounts (\(String(format: "%.1f", grossNet.discountRatePct))%)", value: "-\(Formatters.formatMoney(grossNet.discounts, currency: currency))")
                .foregroundStyle(.orange)
            LabeledContent("Net Sales (Excl. Tax)", value: Formatters.formatMoney(grossNet.netSales, currency: currency))
            LabeledContent("Tax Collected (\(String(format: "%.1f", grossNet.effectiveTaxPct))%)", value: Formatters.formatMoney(grossNet.taxCollected, currency: currency))
            Divider()
            LabeledContent("Total Collected", value: Formatters.formatMoney(grossNet.totalCollected, currency: currency))
                .font(.headline)
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private var channelRatioCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Dine-In vs Takeaway Ratio")
                .font(.headline.bold())

            GeometryReader { geo in
                HStack(spacing: 2) {
                    let dineRatio = max(0, min(1, channels.dineIn.revenuePct / 100))
                    RoundedRectangle(cornerRadius: 6)
                        .fill(Color.blue)
                        .frame(width: max(8, geo.size.width * dineRatio))
                    RoundedRectangle(cornerRadius: 6)
                        .fill(Color.orange)
                        .frame(maxWidth: .infinity)
                }
            }
            .frame(height: 12)

            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Label("Dine In (\(String(format: "%.0f", channels.dineIn.revenuePct))%)", systemImage: "fork.knife")
                        .font(.caption.bold())
                        .foregroundStyle(.blue)
                    Text("\(Formatters.formatMoney(channels.dineIn.value, currency: currency)) · \(channels.dineIn.count) orders")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    Text("AOV \(Formatters.formatMoney(channels.dineIn.aov, currency: currency))")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Label("Take Away (\(String(format: "%.0f", channels.takeaway.revenuePct))%)", systemImage: "bag")
                        .font(.caption.bold())
                        .foregroundStyle(.orange)
                    Text("\(Formatters.formatMoney(channels.takeaway.value, currency: currency)) · \(channels.takeaway.count) orders")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    Text("AOV \(Formatters.formatMoney(channels.takeaway.aov, currency: currency))")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            HStack {
                Text("Revenue Ratio: \(channels.revenueRatioText)")
                Spacer()
                Text("Count Ratio: \(channels.countRatioText)")
            }
            .font(.caption2)
            .foregroundStyle(.secondary)
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private var paymentCollectionsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("All Payment Amounts Collected")
                .font(.headline.bold())

            ForEach(payments.rows) { row in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text("\(row.method) (\(row.count))")
                            .font(.subheadline.weight(.medium))
                        Spacer()
                        Text("\(Formatters.formatMoney(row.value, currency: currency)) · \(String(format: "%.0f", row.sharePct))%")
                            .font(.subheadline.bold())
                            .monospacedDigit()
                    }
                    ProgressView(value: row.sharePct, total: 100)
                }
            }

            if payments.cashChangeReturned > 0 {
                Text("Cash change returned: \(Formatters.formatMoney(payments.cashChangeReturned, currency: currency))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private var topItemsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Top Selling Items")
                    .font(.headline.bold())
                Spacer()
                HStack(spacing: 2) {
                    ForEach([(false, "Qty"), (true, "Revenue")], id: \.0) { isRev, label in
                        let selected = rankByRevenue == isRev
                        Button {
                            withAnimation(.spring(response: 0.25, dampingFraction: 0.8)) {
                                rankByRevenue = isRev
                            }
                        } label: {
                            Text(label)
                                .font(.caption.weight(.semibold))
                                .padding(.horizontal, 12)
                                .frame(minHeight: 32)
                                .foregroundStyle(selected ? .white : .secondary)
                                .background {
                                    if selected {
                                        Capsule()
                                            .fill(accentColor)
                                            .matchedGeometryEffect(id: "itemSortPill", in: rankNamespace)
                                    }
                                }
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(3)
                .background(DigiPalette.mutedSurface(colorScheme))
                .clipShape(Capsule())
            }

            let list = Array((rankByRevenue ? rankedItems.byRevenue : rankedItems.byQty).prefix(10))
            ForEach(Array(list.enumerated()), id: \.element.id) { idx, item in
                HStack {
                    Text("#\(idx + 1)")
                        .font(.caption.bold())
                        .foregroundStyle(.secondary)
                        .frame(width: 26, alignment: .leading)
                    Text(item.displayName)
                        .font(.subheadline)
                    Spacer()
                    Text("\(item.qty)x · \(Formatters.formatMoney(item.revenue, currency: currency))")
                        .font(.caption.bold())
                        .monospacedDigit()
                }
                if idx < list.count - 1 { Divider() }
            }
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private var registerAuditCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("Register & Shift Audit", systemImage: "shield.lefthalf.filled")
                    .font(.headline.bold())
                Spacer()
                NavigationLink("Security Log") {
                    AuditLogsView()
                }
                .font(.caption.weight(.semibold))
            }

            LabeledContent("Cash in Drawer", value: Formatters.formatMoney(payments.cashTotal, currency: currency))
            LabeledContent("UPI & Card", value: Formatters.formatMoney(payments.digitalTotal, currency: currency))
            LabeledContent("Discounts Given", value: Formatters.formatMoney(grossNet.discounts, currency: currency))
            LabeledContent("Tax Collected", value: Formatters.formatMoney(grossNet.taxCollected, currency: currency))

            let edited = paidOrders.filter(\.isEditedAfterClose)
            if !edited.isEmpty {
                Label("\(edited.count) settled invoice(s) edited after close", systemImage: "pencil.circle")
                    .font(.caption)
                    .foregroundStyle(.orange)
            }
            if !cancelledOrders.isEmpty {
                Label("\(cancelledOrders.count) closed without charge", systemImage: "nosign")
                    .font(.caption)
                    .foregroundStyle(.red)
            }
        }
        .cardSurface(padding: 16, cornerRadius: 20)
    }

    private func fetchReports() async {
        isLoading = true
        defer { isLoading = false }

        let sIso = Formatters.isoString(from: bounds.start)
        let eIso = Formatters.isoString(from: bounds.end)

        let paidCols = "id,invoice_number,order_type,table_name,status,fulfillment_status,customer_name,customer_phone,payment_method,total_amount,subtotal,discount_type,discount_value,discount_amount,tax_amount,whatsapp_status,created_at,closed_at,updated_at,amount_received"

        do {
            async let paidReq: [Order] = SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: paidCols),
                    URLQueryItem(name: "status", value: "eq.paid"),
                    URLQueryItem(name: "closed_at", value: "gte.\(sIso)"),
                    URLQueryItem(name: "closed_at", value: "lte.\(eIso)"),
                    URLQueryItem(name: "order", value: "closed_at.asc")
                ]
            )
            async let cancelledReq: [Order] = SupabaseClient.shared.get(
                table: "orders",
                query: [
                    URLQueryItem(name: "select", value: "id,invoice_number,order_type,table_name,customer_name,customer_phone,status,total_amount,subtotal,discount_amount,tax_amount,created_at,closed_at,updated_at"),
                    URLQueryItem(name: "status", value: "eq.cancelled"),
                    URLQueryItem(name: "closed_at", value: "gte.\(sIso)"),
                    URLQueryItem(name: "closed_at", value: "lte.\(eIso)"),
                    URLQueryItem(name: "order", value: "closed_at.desc")
                ]
            )
            async let itemsReq: [ReportOrderItemRow] = SupabaseClient.shared.get(
                table: "order_items",
                query: [
                    URLQueryItem(name: "select", value: "id,order_id,quantity,unit_price,total_price,item_name,variant_name,created_at,orders!inner(status,closed_at,invoice_number,order_type,table_name)"),
                    URLQueryItem(name: "orders.status", value: "eq.paid"),
                    URLQueryItem(name: "orders.closed_at", value: "gte.\(sIso)"),
                    URLQueryItem(name: "orders.closed_at", value: "lte.\(eIso)")
                ]
            )
            async let custCountReq: Int = SupabaseClient.shared.headCount(
                table: "customers",
                query: [
                    URLQueryItem(name: "created_at", value: "gte.\(sIso)"),
                    URLQueryItem(name: "created_at", value: "lte.\(eIso)")
                ]
            )

            let (p, c, it, cc) = try await (paidReq, cancelledReq, itemsReq, custCountReq)
            paidOrders = p
            cancelledOrders = c
            itemRows = it
            newCustomersCount = cc
        } catch {}
    }

    private func prepareExport() async {
        isExporting = true
        defer { isExporting = false }
        do {
            var auditLogs: [AuditLogEntry]? = nil
            if authStore.can(.auditView) {
                auditLogs = try? await SupabaseClient.shared.get(
                    table: "audit_log",
                    query: [
                        URLQueryItem(name: "select", value: "id,event_type,actor_email,target_email,metadata,created_at"),
                        URLQueryItem(name: "created_at", value: "gte.\(Formatters.isoString(from: bounds.start))"),
                        URLQueryItem(name: "created_at", value: "lte.\(Formatters.isoString(from: bounds.end))"),
                        URLQueryItem(name: "order", value: "created_at.desc"),
                        URLQueryItem(name: "limit", value: "500")
                    ]
                )
            }
            exportURL = try ReportExporter.exportReportsCSV(
                periodLabel: preset.rawValue,
                paidOrders: paidOrders,
                cancelledOrders: cancelledOrders,
                itemRows: itemRows,
                grossNet: grossNet,
                peak: peak,
                channels: channels,
                payments: payments,
                topItems: rankedItems.byQty,
                auditLogs: auditLogs,
                currency: currency
            )
        } catch {
            exportError = error.localizedDescription
        }
    }
}
