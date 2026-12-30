import Foundation

enum ESCPOSBuilder {
    static func buildReceiptData(
        order: Order,
        shop: ShopSettings,
        printer: PrinterSettings
    ) -> Data {
        let copies = max(1, min(3, printer.copies))
        var single = Data()
        let cols = printer.paperSize.thermalColumns

        // ESC @ (Reset) + ESC M n (Font)
        single.append(contentsOf: [0x1B, 0x40])
        let fontN: UInt8 = printer.textSize == .small ? 0x01 : 0x00
        single.append(contentsOf: [0x1B, 0x4D, fontN])

        // Center header
        single.append(contentsOf: [0x1B, 0x61, 0x01])
        single.append(contentsOf: [0x1B, 0x45, 0x01]) // Bold on
        if printer.textSize == .large {
            single.append(contentsOf: [0x1D, 0x21, 0x11]) // Double W & H
        } else {
            single.append(contentsOf: [0x1D, 0x21, 0x01]) // Double H
        }
        appendLine(&single, Formatters.sanitizeAscii(shop.shopName.nilIfEmpty ?? "My Restaurant"))

        single.append(contentsOf: [0x1D, 0x21, 0x00]) // Normal size
        single.append(contentsOf: [0x1B, 0x45, 0x00]) // Bold off

        if let addr = shop.address.nilIfEmpty {
            appendWrapped(&single, Formatters.sanitizeAscii(addr), cols: cols)
        }
        if let ph = shop.phone.nilIfEmpty {
            appendLine(&single, "Tel: \(Formatters.sanitizeAscii(ph))")
        }
        if let em = shop.email.nilIfEmpty {
            appendLine(&single, Formatters.sanitizeAscii(em))
        }
        if let gst = shop.gstNo.nilIfEmpty {
            appendLine(&single, "GST/Tax ID: \(Formatters.sanitizeAscii(gst))")
        }
        for key in shop.customFields.keys.sorted() {
            if let k = key.nilIfEmpty, let val = shop.customFields[key]?.nilIfEmpty {
                appendWrapped(&single, "\(Formatters.sanitizeAscii(k)): \(Formatters.sanitizeAscii(val))", cols: cols)
            }
        }

        // Left align body
        single.append(contentsOf: [0x1B, 0x61, 0x00])
        let dash = String(repeating: "-", count: cols)
        appendLine(&single, dash)

        appendPair(&single, left: "Bill No", right: Formatters.sanitizeAscii(order.invoiceNumber ?? "-"), cols: cols)
        appendPair(&single, left: "Date", right: Formatters.sanitizeAscii(Formatters.shortDateTime(from: order.closedAt ?? order.createdAt)), cols: cols)
        appendPair(&single, left: "Order", right: Formatters.sanitizeAscii(order.tableName?.nilIfEmpty ?? order.resolvedOrderType.displayName), cols: cols)
        appendPair(&single, left: "Guest", right: Formatters.sanitizeAscii(order.displayGuestName), cols: cols)
        appendLine(&single, dash)

        let items = order.orderItems ?? []
        if cols <= 32 {
            // 58mm stacked layout
            for item in items {
                let title = Formatters.sanitizeAscii(item.displayTitle)
                appendWrapped(&single, title, cols: cols)
                let qtyRate = "  \(item.quantity) x \(asciiMoney(item.unitPrice, currency: shop.currency))"
                let amt = asciiMoney(item.totalPrice, currency: shop.currency)
                appendPair(&single, left: qtyRate, right: amt, cols: cols)
            }
        } else {
            // 80mm 4-column table (20 + 4 + 11 + 13 = 48)
            appendLine(&single, padCols(name: "ITEM", qty: "QTY", rate: "RATE", amt: "AMT"))
            appendLine(&single, dash)
            for item in items {
                let name = Formatters.sanitizeAscii(item.displayTitle)
                let qty = "\(item.quantity)"
                let rate = asciiMoney(item.unitPrice, currency: shop.currency)
                let amt = asciiMoney(item.totalPrice, currency: shop.currency)
                appendLine(&single, padCols(name: String(name.prefix(20)), qty: qty, rate: rate, amt: amt))
                if name.count > 20 {
                    appendWrapped(&single, "  " + String(name.dropFirst(20)), cols: cols)
                }
            }
        }

        appendLine(&single, dash)
        let subtotal = order.subtotal ?? order.totalAmount
        appendPair(&single, left: "Subtotal", right: asciiMoney(subtotal, currency: shop.currency), cols: cols)
        if let disc = order.discountAmount, disc > 0 {
            appendPair(&single, left: "Discount", right: "-" + asciiMoney(disc, currency: shop.currency), cols: cols)
        }
        let pct = Int((shop.taxRate * 100).rounded())
        appendPair(&single, left: "Tax (\(pct)%)", right: asciiMoney(order.taxAmount ?? 0, currency: shop.currency), cols: cols)

        single.append(contentsOf: [0x1B, 0x45, 0x01])
        appendPair(&single, left: "GRAND TOTAL", right: asciiMoney(order.totalAmount, currency: shop.currency), cols: cols)
        single.append(contentsOf: [0x1B, 0x45, 0x00])

        appendLine(&single, dash)
        let pb = order.paymentBreakdown
        let method = Formatters.sanitizeAscii((order.paymentMethod ?? "CASH").uppercased())
        appendPair(&single, left: "Paid via", right: pb.isSplit ? "SPLIT" : method, cols: cols)
        if pb.isSplit {
            appendPair(&single, left: "  Cash", right: asciiMoney(pb.cashAmount, currency: shop.currency), cols: cols)
            appendPair(&single, left: "  UPI", right: asciiMoney(pb.upiAmount, currency: shop.currency), cols: cols)
        } else if let rec = order.amountReceived, rec > 0 {
            appendPair(&single, left: "Tendered", right: asciiMoney(rec, currency: shop.currency), cols: cols)
            if rec > order.totalAmount {
                appendPair(&single, left: "Change", right: asciiMoney(rec - order.totalAmount, currency: shop.currency), cols: cols)
            }
        }

        // Center footer
        single.append(contentsOf: [0x1B, 0x61, 0x01])
        appendLine(&single, dash)
        if let footer = shop.footerMessage.nilIfEmpty {
            appendWrapped(&single, Formatters.sanitizeAscii(footer), cols: cols)
        }
        appendLine(&single, "Powered by Digitize")
        appendLine(&single, "")
        appendLine(&single, "")
        appendLine(&single, "")
        appendLine(&single, "")

        // Partial cut GS V 66 0
        single.append(contentsOf: [0x1D, 0x56, 0x42, 0x00])

        var combined = Data()
        for _ in 0..<copies {
            combined.append(single)
        }
        return combined
    }

    static func testOrder(shop: ShopSettings) -> Order {
        let items = [
            OrderItem(id: "t1", itemName: "Paneer Tikka Masala", variantName: nil, unitPrice: 280, quantity: 1, totalPrice: 280),
            OrderItem(id: "t2", itemName: "Butter Naan", variantName: nil, unitPrice: 55, quantity: 3, totalPrice: 165),
            OrderItem(id: "t3", itemName: "Masala Chai", variantName: "Large", unitPrice: 40, quantity: 2, totalPrice: 80)
        ]
        let totals = Formatters.computeOrderTotals(
            itemTotals: items.map(\.totalPrice),
            discountType: .flat,
            discountValue: 0,
            taxRate: shop.taxRate
        )
        return Order(
            id: "test-receipt",
            tableName: "Dine In",
            orderType: OrderType.dineIn.rawValue,
            status: "paid",
            fulfillmentStatus: "completed",
            invoiceNumber: "TEST-0001",
            customerName: "Sample Guest",
            subtotal: totals.subtotal,
            discountType: "flat",
            discountValue: 0,
            discountAmount: totals.discountAmount,
            taxAmount: totals.taxAmount,
            totalAmount: totals.totalAmount,
            paymentMethod: "CASH",
            amountReceived: totals.totalAmount + 50,
            createdAt: Formatters.isoString(from: Date()),
            closedAt: Formatters.isoString(from: Date()),
            orderItems: items
        )
    }

    private static func asciiMoney(_ amount: Double, currency: CurrencyConfig) -> String {
        Formatters.sanitizeAscii(Formatters.formatMoney(amount, currency: currency))
    }

    private static func appendLine(_ data: inout Data, _ text: String) {
        if let bytes = (text + "\n").data(using: .ascii) {
            data.append(bytes)
        }
    }

    private static func appendWrapped(_ data: inout Data, _ text: String, cols: Int) {
        var remaining = text
        while remaining.count > cols {
            appendLine(&data, String(remaining.prefix(cols)))
            remaining = String(remaining.dropFirst(cols))
        }
        appendLine(&data, remaining)
    }

    private static func appendPair(_ data: inout Data, left: String, right: String, cols: Int) {
        let space = cols - left.count - right.count
        if space >= 1 {
            appendLine(&data, left + String(repeating: " ", count: space) + right)
        } else {
            appendLine(&data, String(left.prefix(max(1, cols - right.count - 1))) + " " + right)
        }
    }

    private static func padCols(name: String, qty: String, rate: String, amt: String) -> String {
        let c1 = name.padding(toLength: 20, withPad: " ", startingAt: 0)
        let c2 = String(repeating: " ", count: max(0, 4 - qty.count)) + qty
        let c3 = String(repeating: " ", count: max(0, 11 - rate.count)) + rate
        let c4 = String(repeating: " ", count: max(0, 13 - amt.count)) + amt
        return c1 + c2 + c3 + c4
    }
}

enum ReceiptHTMLBuilder {
    static func buildHTML(order: Order, shop: ShopSettings, printer: PrinterSettings) -> String {
        let widthMM: Int
        let baseFontPt: Int
        switch printer.paperSize {
        case .mm58:
            widthMM = 54
            baseFontPt = printer.textSize == .small ? 8 : (printer.textSize == .large ? 11 : 9)
        case .a4:
            widthMM = 180
            baseFontPt = printer.textSize == .small ? 11 : (printer.textSize == .large ? 14 : 12)
        case .mm80:
            widthMM = 74
            baseFontPt = printer.textSize == .small ? 9 : (printer.textSize == .large ? 12 : 10)
        }

        let itemsHTML = (order.orderItems ?? []).map { item -> String in
            let title = escapeHTML(item.displayTitle)
            let rate = escapeHTML(Formatters.formatMoney(item.unitPrice, currency: shop.currency))
            let total = escapeHTML(Formatters.formatMoney(item.totalPrice, currency: shop.currency))
            return """
            <tr>
              <td style="padding:3px 0;">\(title)</td>
              <td style="text-align:center;padding:3px 4px;">\(item.quantity)</td>
              <td style="text-align:right;padding:3px 4px;">\(rate)</td>
              <td style="text-align:right;padding:3px 0;font-weight:600;">\(total)</td>
            </tr>
            """
        }.joined()

        let customRows = shop.customFields.keys.sorted().compactMap { key -> String? in
            guard let val = shop.customFields[key]?.nilIfEmpty else { return nil }
            return "<div style='font-size:0.9em;'>\(escapeHTML(key)): \(escapeHTML(val))</div>"
        }.joined()

        let discRow: String
        if let disc = order.discountAmount, disc > 0 {
            discRow = "<tr><td colspan='3'>Discount</td><td style='text-align:right;'>-\(escapeHTML(Formatters.formatMoney(disc, currency: shop.currency)))</td></tr>"
        } else {
            discRow = ""
        }

        let pct = Int((shop.taxRate * 100).rounded())
        let subtotal = Formatters.formatMoney(order.subtotal ?? order.totalAmount, currency: shop.currency)
        let tax = Formatters.formatMoney(order.taxAmount ?? 0, currency: shop.currency)
        let total = Formatters.formatMoney(order.totalAmount, currency: shop.currency)
        let copies = max(1, min(3, printer.copies))
        let htmlPb = order.paymentBreakdown
        let splitHTML = htmlPb.isSplit
            ? "<div style='display:flex;justify-content:space-between;font-size:0.9em;'><span>Cash</span><span>\(escapeHTML(Formatters.formatMoney(htmlPb.cashAmount, currency: shop.currency)))</span></div><div style='display:flex;justify-content:space-between;font-size:0.9em;'><span>UPI</span><span>\(escapeHTML(Formatters.formatMoney(htmlPb.upiAmount, currency: shop.currency)))</span></div>"
            : ""

        let singleCopy = """
        <div class="receipt" style="width:\(widthMM)mm;margin:0 auto;padding:8px 4px;font-family:'SF Mono',ui-monospace,Menlo,monospace;font-size:\(baseFontPt)pt;color:#111;">
          <div style="text-align:center;margin-bottom:8px;">
            <div style="font-size:1.35em;font-weight:800;">\(escapeHTML(shop.shopName.nilIfEmpty ?? "My Restaurant"))</div>
            \(shop.address.nilIfEmpty.map { "<div>\(escapeHTML($0))</div>" } ?? "")
            \(shop.phone.nilIfEmpty.map { "<div>Tel: \(escapeHTML($0))</div>" } ?? "")
            \(shop.email.nilIfEmpty.map { "<div>\(escapeHTML($0))</div>" } ?? "")
            \(shop.gstNo.nilIfEmpty.map { "<div>GST/Tax ID: \(escapeHTML($0))</div>" } ?? "")
            \(customRows)
          </div>
          <div style="border-top:1px dashed #444;border-bottom:1px dashed #444;padding:6px 0;margin:6px 0;">
            <div style="display:flex;justify-content:space-between;"><span>Bill No</span><strong>\(escapeHTML(order.invoiceNumber ?? "-"))</strong></div>
            <div style="display:flex;justify-content:space-between;"><span>Date</span><span>\(escapeHTML(Formatters.shortDateTime(from: order.closedAt ?? order.createdAt)))</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Order</span><span>\(escapeHTML(order.tableName?.nilIfEmpty ?? order.resolvedOrderType.displayName))</span></div>
            <div style="display:flex;justify-content:space-between;"><span>Guest</span><span>\(escapeHTML(order.displayGuestName))</span></div>
          </div>
          <table style="width:100%;border-collapse:collapse;">
            <thead>
              <tr style="border-bottom:1px dashed #444;">
                <th style="text-align:left;padding-bottom:4px;">ITEM</th>
                <th style="text-align:center;padding-bottom:4px;">QTY</th>
                <th style="text-align:right;padding-bottom:4px;">RATE</th>
                <th style="text-align:right;padding-bottom:4px;">AMT</th>
              </tr>
            </thead>
            <tbody>\(itemsHTML)</tbody>
          </table>
          <table style="width:100%;border-top:1px dashed #444;margin-top:6px;padding-top:6px;">
            <tr><td colspan="3">Subtotal</td><td style="text-align:right;">\(escapeHTML(subtotal))</td></tr>
            \(discRow)
            <tr><td colspan="3">Tax (\(pct)%)</td><td style="text-align:right;">\(escapeHTML(tax))</td></tr>
            <tr style="font-size:1.15em;font-weight:800;"><td colspan="3" style="padding-top:4px;">GRAND TOTAL</td><td style="text-align:right;padding-top:4px;">\(escapeHTML(total))</td></tr>
          </table>
          <div style="border-top:1px dashed #444;margin-top:8px;padding-top:6px;">
            <div style="display:flex;justify-content:space-between;">
              <span>Paid via</span><strong>\(escapeHTML(htmlPb.isSplit ? "SPLIT" : (order.paymentMethod ?? "CASH").uppercased()))</strong>
            </div>
            \(splitHTML)
          </div>
          <div style="text-align:center;margin-top:10px;padding-top:8px;border-top:1px dashed #444;">
            \(shop.footerMessage.nilIfEmpty.map { "<div>\(escapeHTML($0))</div>" } ?? "")
            <div style="font-size:0.82em;color:#555;margin-top:4px;">Powered by Digitize</div>
          </div>
        </div>
        """

        let body = (0..<copies).map { _ in singleCopy }.joined(separator: "<div style='page-break-after:always;'></div>")
        return "<!DOCTYPE html><html><head><meta charset='utf-8'></head><body style='margin:0;background:#fff;'>\(body)</body></html>"
    }

    private static func escapeHTML(_ raw: String) -> String {
        raw
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
    }
}
