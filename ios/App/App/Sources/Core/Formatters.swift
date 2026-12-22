import Foundation

enum Formatters {
    private static let isoWithFractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoStandard: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    private static let fallbackFormatters: [DateFormatter] = {
        let formats = [
            "yyyy-MM-dd'T'HH:mm:ss.SSSSSSXXXXX",
            "yyyy-MM-dd'T'HH:mm:ss.SSSXXXXX",
            "yyyy-MM-dd'T'HH:mm:ssXXXXX",
            "yyyy-MM-dd HH:mm:ss.SSSSSSXXXXX",
            "yyyy-MM-dd HH:mm:ssXXXXX",
            "yyyy-MM-dd"
        ]
        return formats.map { fmt in
            let df = DateFormatter()
            df.locale = Locale(identifier: "en_US_POSIX")
            df.dateFormat = fmt
            return df
        }
    }()

    private static let inrNumberFormatter: NumberFormatter = {
        let nf = NumberFormatter()
        nf.numberStyle = .decimal
        nf.locale = Locale(identifier: "en_IN")
        nf.minimumFractionDigits = 2
        nf.maximumFractionDigits = 2
        return nf
    }()

    private static let usNumberFormatter: NumberFormatter = {
        let nf = NumberFormatter()
        nf.numberStyle = .decimal
        nf.locale = Locale(identifier: "en_US")
        nf.minimumFractionDigits = 2
        nf.maximumFractionDigits = 2
        return nf
    }()

    static func parseDate(_ raw: String?) -> Date? {
        guard let raw = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
            return nil
        }
        if let d = isoWithFractional.date(from: raw) { return d }
        if let d = isoStandard.date(from: raw) { return d }
        for df in fallbackFormatters {
            if let d = df.date(from: raw) { return d }
        }
        return nil
    }

    static func isoString(from date: Date) -> String {
        isoWithFractional.string(from: date)
    }

    static func roundMoney(_ value: Double) -> Double {
        guard value.isFinite else { return 0 }
        return ((value * 100).rounded()) / 100
    }

    static func formatMoney(_ amount: Double, currency: CurrencyConfig) -> String {
        let rounded = roundMoney(amount)
        let absValue = abs(rounded)
        let formatter = currency.name.uppercased() == "INR" ? inrNumberFormatter : usNumberFormatter
        let formatted = formatter.string(from: NSNumber(value: absValue)) ?? String(format: "%.2f", absValue)
        let prefix = rounded < 0 ? "-" : ""
        let symbol = currency.symbol.isEmpty ? "₹" : currency.symbol
        return "\(prefix)\(symbol)\(formatted)"
    }

    static func cashQuickFills(total: Double, currency: CurrencyConfig) -> [Double] {
        guard total > 0 else { return [] }
        let steps: [Double]
        switch currency.name.uppercased() {
        case "INR":
            steps = [100, 500, 2000]
        case "JPY":
            steps = [1000, 5000, 10000]
        case "USD", "EUR", "GBP":
            steps = [10, 20, 50, 100]
        default:
            steps = [10, 50, 100]
        }

        var values = Set<Double>()
        let exactCeil = ceil(total)
        values.insert(exactCeil)
        for step in steps {
            let roundedUp = ceil(total / step) * step
            if roundedUp >= total {
                values.insert(roundedUp)
            }
        }
        return values.sorted().prefix(4).map { $0 }
    }

    static func computeOrderTotals(
        itemTotals: [Double],
        discountType: DiscountType,
        discountValue: Double,
        taxRate: Double
    ) -> ComputedOrderTotals {
        let subtotal = roundMoney(itemTotals.reduce(0, +))
        let safeDiscount = max(0, discountValue.isFinite ? discountValue : 0)
        let rawDiscount: Double
        switch discountType {
        case .percent:
            let pct = min(100, max(0, safeDiscount))
            rawDiscount = subtotal * (pct / 100.0)
        case .flat:
            rawDiscount = min(subtotal, safeDiscount)
        }
        let discountAmount = roundMoney(rawDiscount)
        let taxable = roundMoney(max(0, subtotal - discountAmount))
        let taxAmount = roundMoney(taxable * max(0, taxRate))
        let totalAmount = roundMoney(taxable + taxAmount)
        return ComputedOrderTotals(
            subtotal: subtotal,
            discountAmount: discountAmount,
            taxAmount: taxAmount,
            totalAmount: totalAmount
        )
    }

    static func relativeTime(from raw: String?) -> String {
        guard let date = parseDate(raw) else { return "Just now" }
        let seconds = Int(Date().timeIntervalSince(date))
        if seconds < 45 { return "Just now" }
        if seconds < 3600 { return "\(max(1, seconds / 60))m ago" }
        if seconds < 86400 { return "\(seconds / 3600)h ago" }
        let df = DateFormatter()
        df.dateStyle = .medium
        df.timeStyle = .short
        return df.string(from: date)
    }

    static func shortDateTime(from raw: String?) -> String {
        guard let date = parseDate(raw) else { return "—" }
        let df = DateFormatter()
        df.dateFormat = "MMM d, yyyy 'at' hh:mm a"
        return df.string(from: date)
    }

    static func dayBounds(for date: Date) -> (start: Date, end: Date) {
        let cal = Calendar.current
        let start = cal.startOfDay(for: date)
        let end = cal.date(byAdding: DateComponents(day: 1, second: -1), to: start) ?? date
        return (start, end)
    }

    static func sanitizeAscii(_ input: String) -> String {
        var s = input
        s = s.replacingOccurrences(of: "₹", with: "Rs.")
        s = s.replacingOccurrences(of: "€", with: "EUR ")
        s = s.replacingOccurrences(of: "£", with: "GBP ")
        s = s.replacingOccurrences(of: "¥", with: "JPY ")
        s = s.replacingOccurrences(of: "—", with: "-")
        s = s.replacingOccurrences(of: "–", with: "-")
        s = s.replacingOccurrences(of: "•", with: "*")
        let asciiScalars = s.unicodeScalars.filter { $0.value >= 32 && $0.value <= 126 }
        return String(String.UnicodeScalarView(asciiScalars))
    }

    static func csvCell(_ raw: String) -> String {
        var value = raw
        if let first = value.first, "=+-@\t\r".contains(first) {
            value = "'" + value
        }
        let escaped = value.replacingOccurrences(of: "\"", with: "\"\"")
        return "\"\(escaped)\""
    }
}
