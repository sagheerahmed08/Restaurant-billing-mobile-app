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
        ScrollView {
            VStack(alignment: .leading, spacing: AppSpacing.md) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(ReportRangePreset.allCases) { p in
                            Button(p.rawValue) {
                                preset = p
                                HapticService.selection()
                            }
                            .font(.caption.weight(preset == p ? .semibold : .regular))
                            .padding(.horizontal, 12)
                            .frame(minHeight: 36)
                            .background(preset == p ? Color.accentColor : Color(.secondarySystemGroupedBackground))
                            .foregroundStyle(preset == p ? .white : .primary)
                            .clipShape(Capsule())
                        }
                    }
                    .padding(.horizontal, AppSpacing.md)
                }

                if preset == .custom {
                    HStack {
                        DatePicker("From", selection: $customStart, displayedComponents: .date).labelsHidden()
                        Text("to").font(.caption).foregroundStyle(.secondary)
                        DatePicker("To", selection: $customEnd, displayedComponents: .date).labelsHidden()
                    }
                    .padding(.horizontal, AppSpacing.md)
                }

                // 4 Summary Tiles
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                    summaryCard(title: "Total Collected", value: Formatters.formatMoney(grossNet.totalCollected, currency: currency), subtitle: "\(paidOrders.count) paid orders", color: .blue)
                    summaryCard(title: "Net Sales", value: Formatters.formatMoney(grossNet.netSales, currency: currency), subtitle: "Excl. tax & discounts", color: .green)
                    summaryCard(
                        title: "Avg Order Value",
                        value: Formatters.formatMoney(paidOrders.isEmpty ? 0 : grossNet.totalCollected / Double(paidOrders.count), currency: currency),
                        subtitle: "\(newCustomersCount) new customers",
                        color: .purple
                    )
                    summaryCard(
                        title: "Most Selling Item",
                        value: rankedItems.byQty.first?.displayName ?? "—",
                        subtitle: rankedItems.byQty.first.map { "\($0.qty) sold · \(Formatters.formatMoney($0.revenue, currency: currency))" } ?? "No items",
                        color: .orange
                    )
                }
                .padding(.horizontal, AppSpacing.md)
                .redacted(reason: isLoading ? .placeholder : [])

                if paidOrders.isEmpty && !isLoading {
                    ContentUnavailableView(
                        "No Paid Orders in Range",
                        systemImage: "chart.bar.doc.horizontal",
                        description: Text("Try selecting 7 Days, 30 Days, or a custom date window.")
                    )
                    .padding()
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

                PoweredByWatermark()
                    .padding(.bottom, AppSpacing.md)
            }
            .padding(.top, 8)
        }
        .background(Color(.systemGroupedBackground))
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

    private func summaryCard(title: String, value: String, subtitle: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption.weight(.medium))
                .foregroundStyle(.secondary)
            Text(value)
                .font(.headline.bold())
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text(subtitle)
                .font(.caption2)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .cardSurface()
    }

    private var salesTrendCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Sales Trend")
                .font(.headline)
            Chart(series) { b in
                AreaMark(x: .value("Period", b.label), y: .value("Revenue", b.revenue))
                    .foregroundStyle(LinearGradient(colors: [Color.accentColor.opacity(0.35), .clear], startPoint: .top, endPoint: .bottom))
                    .interpolationMethod(.catmullRom)
                LineMark(x: .value("Period", b.label), y: .value("Revenue", b.revenue))
                    .foregroundStyle(Color.accentColor)
                    .interpolationMethod(.catmullRom)
            }
            .frame(height: 170)
        }
        .cardSurface()
    }

    private var peakTimingCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Sales Peak Time & Day")
                .font(.headline)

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
                    .foregroundStyle(bucket.hour == peak.peakHour?.hour ? Color.orange : Color.accentColor.opacity(0.7))
                    .cornerRadius(4)
            }
            .frame(height: 130)
        }
        .cardSurface()
    }

    private var grossNetCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Net & Gross Sales")
                .font(.headline)
            LabeledContent("Gross Sales", value: Formatters.formatMoney(grossNet.grossSales, currency: currency))
            LabeledContent("Discounts (\(String(format: "%.1f", grossNet.discountRatePct))%)", value: "-\(Formatters.formatMoney(grossNet.discounts, currency: currency))")
                .foregroundStyle(.orange)
            LabeledContent("Net Sales (Excl. Tax)", value: Formatters.formatMoney(grossNet.netSales, currency: currency))
            LabeledContent("Tax Collected (\(String(format: "%.1f", grossNet.effectiveTaxPct))%)", value: Formatters.formatMoney(grossNet.taxCollected, currency: currency))
            Divider()
            LabeledContent("Total Collected", value: Formatters.formatMoney(grossNet.totalCollected, currency: currency))
                .font(.headline)
        }
        .cardSurface()
    }

    private var channelRatioCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Dine-In vs Takeaway Ratio")
                .font(.headline)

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
        .cardSurface()
    }

    private var paymentCollectionsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("All Payment Amounts Collected")
                .font(.headline)

            ForEach(payments.rows) { row in
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text("\(row.method) (\(row.count))")
                            .font(.subheadline.weight(.medium))
                        Spacer()
                        Text("\(Formatters.formatMoney(row.value, currency: currency)) · \(String(format: "%.0f", row.sharePct))%")
                            .font(.subheadline.bold())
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
        .cardSurface()
    }

    private var topItemsCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Top Selling Items")
                    .font(.headline)
                Spacer()
                Picker("Sort", selection: $rankByRevenue) {
                    Text("By Qty").tag(false)
                    Text("By Revenue").tag(true)
                }
                .pickerStyle(.segmented)
                .frame(width: 170)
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
                }
                if idx < list.count - 1 { Divider() }
            }
        }
        .cardSurface()
    }

    private var registerAuditCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("Register & Shift Audit", systemImage: "shield.lefthalf.filled")
                    .font(.headline)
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
        .cardSurface()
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
