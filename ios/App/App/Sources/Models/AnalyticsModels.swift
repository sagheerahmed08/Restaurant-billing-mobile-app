import Foundation

struct GrossNetMetrics: Equatable {
    var grossSales: Double
    var discounts: Double
    var netSales: Double
    var taxCollected: Double
    var totalCollected: Double
    var discountRatePct: Double
    var effectiveTaxPct: Double
}

struct HourBucket: Identifiable, Equatable {
    var hour: Int
    var label: String
    var count: Int
    var value: Double
    var intensity: Double

    var id: Int { hour }
}

struct DayBucket: Identifiable, Equatable {
    var weekday: Int
    var label: String
    var count: Int
    var value: Double

    var id: Int { weekday }
}

struct PeakMetrics: Equatable {
    var isMultiDay: Bool
    var peakHour: HourBucket?
    var peakDay: DayBucket?
    var bestDateLabel: String?
    var bestDateValue: Double
    var bestDateCount: Int
    var hourlyBuckets: [HourBucket]
}

struct ChannelStats: Equatable {
    var count: Int
    var value: Double
    var aov: Double
    var revenuePct: Double
    var countPct: Double
}

struct ChannelRatioMetrics: Equatable {
    var dineIn: ChannelStats
    var takeaway: ChannelStats
    var revenueRatioText: String
    var countRatioText: String
}

struct PaymentBreakdownRow: Identifiable, Equatable {
    var method: String
    var count: Int
    var value: Double
    var sharePct: Double

    var id: String { method }
}

struct PaymentSummary: Equatable {
    var rows: [PaymentBreakdownRow]
    var cashTotal: Double
    var digitalTotal: Double
    var cashChangeReturned: Double
    var totalCollected: Double
}

struct TopSellingItem: Identifiable, Equatable {
    var key: String
    var itemName: String
    var variantName: String?
    var qty: Int
    var revenue: Double

    var id: String { key }
    var displayName: String {
        if let variantName, !variantName.isEmpty {
            return "\(itemName) (\(variantName))"
        }
        return itemName
    }
}

struct SalesBucket: Identifiable, Equatable {
    var id: String
    var label: String
    var revenue: Double
    var ordersCount: Int
    var sortDate: Date
}

enum ReportAnalytics {
    static func computeGrossNetSales(orders: [Order]) -> GrossNetMetrics {
        var grossSum = 0.0
        var discountSum = 0.0
        var taxSum = 0.0
        var totalSum = 0.0

        for o in orders {
            let total = o.totalAmount
            let tax = o.taxAmount ?? 0
            let discount = o.discountAmount ?? 0
            let storedSub = o.subtotal ?? 0
            let gross = (storedSub == 0 && total > 0) ? max(0, total - tax + discount) : storedSub
            grossSum += gross
            discountSum += discount
            taxSum += tax
            totalSum += total
        }

        let grossSales = Formatters.roundMoney(grossSum)
        let discounts = Formatters.roundMoney(discountSum)
        let netSales = Formatters.roundMoney(max(0, grossSales - discounts))
        let taxCollected = Formatters.roundMoney(taxSum)
        let totalCollected = Formatters.roundMoney(totalSum)
        let discountRatePct = grossSales > 0 ? (discounts / grossSales) * 100 : 0
        let effectiveTaxPct = netSales > 0 ? (taxCollected / netSales) * 100 : 0

        return GrossNetMetrics(
            grossSales: grossSales,
            discounts: discounts,
            netSales: netSales,
            taxCollected: taxCollected,
            totalCollected: totalCollected,
            discountRatePct: discountRatePct,
            effectiveTaxPct: effectiveTaxPct
        )
    }

    static func computePeakMetrics(orders: [Order], startDate: Date?, endDate: Date?) -> PeakMetrics {
        let cal = Calendar.current
        let isMultiDay: Bool
        if let s = startDate, let e = endDate {
            let days = (e.timeIntervalSince(s) / 86400.0).rounded()
            isMultiDay = days > 1
        } else {
            isMultiDay = true
        }

        var hourCounts = [Int: (count: Int, value: Double)]()
        var weekdayCounts = [Int: (count: Int, value: Double)]()
        var dateCounts = [String: (count: Int, value: Double)]()
        let dayFormatter = DateFormatter()
        dayFormatter.dateFormat = "yyyy-MM-dd"

        for o in orders {
            guard let date = Formatters.parseDate(o.closedAt ?? o.createdAt) else { continue }
            let h = cal.component(.hour, from: date)
            let w = cal.component(.weekday, from: date) // 1=Sun ... 7=Sat
            let dKey = dayFormatter.string(from: date)
            let val = o.totalAmount

            let prevH = hourCounts[h] ?? (0, 0)
            hourCounts[h] = (prevH.count + 1, prevH.value + val)

            let prevW = weekdayCounts[w] ?? (0, 0)
            weekdayCounts[w] = (prevW.count + 1, prevW.value + val)

            let prevD = dateCounts[dKey] ?? (0, 0)
            dateCounts[dKey] = (prevD.count + 1, prevD.value + val)
        }

        let maxHourValue = hourCounts.values.map(\.value).max() ?? 0
        let hourFormatter = DateFormatter()
        hourFormatter.dateFormat = "ha"

        let hourlyBuckets: [HourBucket] = (0..<24).map { h in
            let entry = hourCounts[h] ?? (0, 0)
            var comps = DateComponents()
            comps.hour = h
            let d = cal.date(from: comps) ?? Date()
            let label = hourFormatter.string(from: d).lowercased()
            return HourBucket(
                hour: h,
                label: label,
                count: entry.count,
                value: Formatters.roundMoney(entry.value),
                intensity: maxHourValue > 0 ? entry.value / maxHourValue : 0
            )
        }

        let peakHour = hourlyBuckets
            .filter { $0.count > 0 }
            .max { lhs, rhs in
                lhs.value == rhs.value ? lhs.count < rhs.count : lhs.value < rhs.value
            }

        let weekdaySymbols = cal.weekdaySymbols
        let dayBuckets: [DayBucket] = weekdayCounts.map { (weekday, stats) in
            let name = (weekday >= 1 && weekday <= weekdaySymbols.count) ? weekdaySymbols[weekday - 1] : "Day"
            let rounded = Formatters.roundMoney(stats.value)
            return DayBucket(weekday: weekday, label: name, count: stats.count, value: rounded)
        }
        let peakDay = dayBuckets.max { lhs, rhs in
            lhs.value == rhs.value ? lhs.count < rhs.count : lhs.value < rhs.value
        }

        let bestDate = dateCounts.max { lhs, rhs in
            lhs.value.value == rhs.value.value ? lhs.value.count < rhs.value.count : lhs.value.value < rhs.value.value
        }

        var bestLabel: String?
        if let key = bestDate?.key, let d = dayFormatter.date(from: key) {
            let outDf = DateFormatter()
            outDf.dateFormat = "EEE, MMM d"
            bestLabel = outDf.string(from: d)
        }

        return PeakMetrics(
            isMultiDay: isMultiDay,
            peakHour: peakHour,
            peakDay: peakDay,
            bestDateLabel: bestLabel,
            bestDateValue: Formatters.roundMoney(bestDate?.value.value ?? 0),
            bestDateCount: bestDate?.value.count ?? 0,
            hourlyBuckets: hourlyBuckets
        )
    }

    static func computeChannelRatio(orders: [Order]) -> ChannelRatioMetrics {
        var dineCount = 0
        var dineVal = 0.0
        var takeCount = 0
        var takeVal = 0.0

        for o in orders {
            if o.resolvedOrderType == .takeaway {
                takeCount += 1
                takeVal += o.totalAmount
            } else {
                dineCount += 1
                dineVal += o.totalAmount
            }
        }

        let totalVal = dineVal + takeVal
        let totalCount = dineCount + takeCount

        let dineStats = ChannelStats(
            count: dineCount,
            value: Formatters.roundMoney(dineVal),
            aov: dineCount > 0 ? Formatters.roundMoney(dineVal / Double(dineCount)) : 0,
            revenuePct: totalVal > 0 ? (dineVal / totalVal) * 100 : 0,
            countPct: totalCount > 0 ? (Double(dineCount) / Double(totalCount)) * 100 : 0
        )
        let takeStats = ChannelStats(
            count: takeCount,
            value: Formatters.roundMoney(takeVal),
            aov: takeCount > 0 ? Formatters.roundMoney(takeVal / Double(takeCount)) : 0,
            revenuePct: totalVal > 0 ? (takeVal / totalVal) * 100 : 0,
            countPct: totalCount > 0 ? (Double(takeCount) / Double(totalCount)) * 100 : 0
        )

        func formatRatio(a: Double, b: Double, labelA: String, labelB: String) -> String {
            if a == 0 && b == 0 { return "—" }
            if a > 0 && b == 0 { return "100% \(labelA)" }
            if b > 0 && a == 0 { return "100% \(labelB)" }
            if a >= b {
                return String(format: "%.1f : 1", a / b)
            }
            return String(format: "1 : %.1f", b / a)
        }

        return ChannelRatioMetrics(
            dineIn: dineStats,
            takeaway: takeStats,
            revenueRatioText: formatRatio(a: dineVal, b: takeVal, labelA: "Dine-In", labelB: "Takeaway"),
            countRatioText: formatRatio(a: Double(dineCount), b: Double(takeCount), labelA: "Dine-In", labelB: "Takeaway")
        )
    }

    static func computePaymentSummary(orders: [Order]) -> PaymentSummary {
        var groups: [String: (count: Int, value: Double)] = [:]
        var cashTotal = 0.0
        var changeReturned = 0.0
        var totalCollected = 0.0

        for o in orders {
            let val = o.totalAmount
            totalCollected += val
            let breakdown = o.paymentBreakdown

            if breakdown.isSplit {
                if breakdown.cashAmount > 0 {
                    let prevCash = groups["Cash"] ?? (0, 0)
                    groups["Cash"] = (prevCash.count + 1, prevCash.value + breakdown.cashAmount)
                    cashTotal += breakdown.cashAmount
                }
                if breakdown.upiAmount > 0 {
                    let prevUpi = groups["UPI"] ?? (0, 0)
                    groups["UPI"] = (prevUpi.count + 1, prevUpi.value + breakdown.upiAmount)
                }
            } else {
                let raw = (o.paymentMethod ?? "CASH").uppercased()
                let label: String
                switch raw {
                case "UPI": label = "UPI"
                case "CARD": label = "Card"
                case "CASH": label = "Cash"
                default: label = raw.capitalized
                }

                let prev = groups[label] ?? (0, 0)
                groups[label] = (prev.count + 1, prev.value + val)

                if raw == "CASH" {
                    cashTotal += val
                    if let rec = o.amountReceived, rec > val {
                        changeReturned += (rec - val)
                    }
                }
            }
        }

        let rows = groups.map { (method, stats) in
            PaymentBreakdownRow(
                method: method,
                count: stats.count,
                value: Formatters.roundMoney(stats.value),
                sharePct: totalCollected > 0 ? (stats.value / totalCollected) * 100 : 0
            )
        }.sorted { $0.value > $1.value }

        let roundedCollected = Formatters.roundMoney(totalCollected)
        let roundedCash = Formatters.roundMoney(cashTotal)
        return PaymentSummary(
            rows: rows,
            cashTotal: roundedCash,
            digitalTotal: Formatters.roundMoney(max(0, roundedCollected - roundedCash)),
            cashChangeReturned: Formatters.roundMoney(changeReturned),
            totalCollected: roundedCollected
        )
    }

    static func rankSellingItems(rows: [ReportOrderItemRow]) -> (byQty: [TopSellingItem], byRevenue: [TopSellingItem]) {
        var map: [String: TopSellingItem] = [:]
        for row in rows {
            let name = row.itemName ?? "Item"
            let variant = row.variantName?.nilIfEmpty
            let key = "\(name)__\(variant ?? "")"
            let qty = row.quantity ?? 0
            let rev = row.totalPrice ?? (Double(qty) * (row.unitPrice ?? 0))

            if var existing = map[key] {
                existing.qty += qty
                existing.revenue = Formatters.roundMoney(existing.revenue + rev)
                map[key] = existing
            } else {
                map[key] = TopSellingItem(
                    key: key,
                    itemName: name,
                    variantName: variant,
                    qty: qty,
                    revenue: Formatters.roundMoney(rev)
                )
            }
        }
        let all = Array(map.values)
        let byQty = all.sorted { lhs, rhs in
            lhs.qty == rhs.qty ? lhs.revenue > rhs.revenue : lhs.qty > rhs.qty
        }
        let byRev = all.sorted { lhs, rhs in
            lhs.revenue == rhs.revenue ? lhs.qty > rhs.qty : lhs.revenue > rhs.revenue
        }
        return (byQty, byRev)
    }

    static func buildSalesSeries(orders: [Order], startDate: Date?, endDate: Date?) -> [SalesBucket] {
        let cal = Calendar.current
        let spanDays: Int
        if let s = startDate, let e = endDate {
            spanDays = max(1, Int((e.timeIntervalSince(s) / 86400.0).rounded()))
        } else {
            spanDays = 1
        }

        if spanDays <= 1 {
            let baseDay = cal.startOfDay(for: startDate ?? Date())
            var map: [Int: (rev: Double, count: Int)] = [:]
            for o in orders {
                guard let d = Formatters.parseDate(o.closedAt ?? o.createdAt) else { continue }
                let h = cal.component(.hour, from: d)
                let prev = map[h] ?? (0, 0)
                map[h] = (prev.rev + o.totalAmount, prev.count + 1)
            }
            return (0..<24).map { h in
                let entry = map[h] ?? (0, 0)
                let dt = cal.date(byAdding: .hour, value: h, to: baseDay) ?? baseDay
                return SalesBucket(
                    id: "h-\(h)",
                    label: "\(h)",
                    revenue: Formatters.roundMoney(entry.rev),
                    ordersCount: entry.count,
                    sortDate: dt
                )
            }
        } else {
            let start = cal.startOfDay(for: startDate ?? Date())
            let end = cal.startOfDay(for: endDate ?? Date())
            let keyDf = DateFormatter()
            keyDf.dateFormat = "yyyy-MM-dd"
            let labelDf = DateFormatter()
            labelDf.dateFormat = "d/M"

            var map: [String: (rev: Double, count: Int)] = [:]
            for o in orders {
                guard let d = Formatters.parseDate(o.closedAt ?? o.createdAt) else { continue }
                let key = keyDf.string(from: d)
                let prev = map[key] ?? (0, 0)
                map[key] = (prev.rev + o.totalAmount, prev.count + 1)
            }

            var buckets: [SalesBucket] = []
            var cursor = start
            while cursor <= end {
                let key = keyDf.string(from: cursor)
                let entry = map[key] ?? (0, 0)
                buckets.append(
                    SalesBucket(
                        id: key,
                        label: labelDf.string(from: cursor),
                        revenue: Formatters.roundMoney(entry.rev),
                        ordersCount: entry.count,
                        sortDate: cursor
                    )
                )
                guard let next = cal.date(byAdding: .day, value: 1, to: cursor), next > cursor else { break }
                cursor = next
            }
            return buckets
        }
    }
}
