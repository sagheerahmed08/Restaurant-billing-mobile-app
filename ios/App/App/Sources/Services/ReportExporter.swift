import Foundation

enum ReportExporter {
    static func exportReportsCSV(
        periodLabel: String,
        paidOrders: [Order],
        cancelledOrders: [Order],
        itemRows: [ReportOrderItemRow],
        grossNet: GrossNetMetrics,
        peak: PeakMetrics,
        channels: ChannelRatioMetrics,
        payments: PaymentSummary,
        topItems: [TopSellingItem],
        auditLogs: [AuditLogEntry]?,
        currency: CurrencyConfig
    ) throws -> URL {
        var lines: [String] = []

        func addRow(_ cols: [String]) {
            lines.append(cols.map { Formatters.csvCell($0) }.joined(separator: ","))
        }

        // 1. Summary
        addRow(["SECTION", "SUMMARY", periodLabel])
        addRow(["Gross Sales", Formatters.formatMoney(grossNet.grossSales, currency: currency)])
        addRow(["Discounts Given", Formatters.formatMoney(grossNet.discounts, currency: currency)])
        addRow(["Net Sales (Excl. Tax)", Formatters.formatMoney(grossNet.netSales, currency: currency)])
        addRow(["Tax Collected", Formatters.formatMoney(grossNet.taxCollected, currency: currency)])
        addRow(["Total Collected", Formatters.formatMoney(grossNet.totalCollected, currency: currency)])
        addRow(["Total Paid Orders", "\(paidOrders.count)"])
        addRow(["Cancelled / Closed Free Orders", "\(cancelledOrders.count)"])
        addRow(["Peak Hour", peak.peakHour?.label ?? "—"])
        addRow(["Peak Day", peak.peakDay?.label ?? "—"])
        addRow([])

        // 2. Paid Orders
        addRow(["SECTION", "PAID ORDERS"])
        addRow([
            "Invoice Number", "Order Type", "Status", "Fulfillment", "Customer Name", "Customer Phone",
            "Payment Method", "Cash Amount", "UPI Amount", "Subtotal", "Discount Type", "Discount Value", "Discount Amount", "Tax Amount",
            "Total Amount", "Amount Received", "Change Returned", "WhatsApp Status", "Created At", "Closed At",
            "Updated At", "Edited After Close"
        ])
        for o in paidOrders {
            let pb = o.paymentBreakdown
            let change: Double = {
                guard !pb.isSplit, pb.cashAmount > 0, let rec = o.amountReceived, rec > o.totalAmount else { return 0 }
                return Formatters.roundMoney(rec - o.totalAmount)
            }()
            addRow([
                o.invoiceNumber ?? "",
                o.resolvedOrderType.displayName,
                o.status,
                o.fulfillmentStatus ?? "",
                o.displayGuestName,
                o.customerPhone ?? "",
                o.paymentMethod ?? "",
                String(format: "%.2f", pb.cashAmount),
                String(format: "%.2f", pb.upiAmount),
                String(format: "%.2f", o.subtotal ?? 0),
                o.discountType ?? "",
                String(format: "%.2f", o.discountValue ?? 0),
                String(format: "%.2f", o.discountAmount ?? 0),
                String(format: "%.2f", o.taxAmount ?? 0),
                String(format: "%.2f", o.totalAmount),
                o.amountReceived.map { String(format: "%.2f", $0) } ?? "",
                String(format: "%.2f", change),
                o.whatsappStatus ?? "",
                o.createdAt ?? "",
                o.closedAt ?? "",
                o.updatedAt ?? "",
                o.isEditedAfterClose ? "YES" : "NO"
            ])
        }
        addRow([])

        // 3. Itemized Sales
        addRow(["SECTION", "ITEMIZED SALES"])
        addRow(["Invoice", "Order Type", "Closed At", "Item Name", "Variant", "Quantity", "Unit Price", "Total Price"])
        for row in itemRows {
            addRow([
                row.orders?.invoiceNumber ?? "",
                row.orders?.orderType == OrderType.takeaway.rawValue ? "Take Away" : "Dine In",
                row.orders?.closedAt ?? row.createdAt ?? "",
                row.itemName ?? "",
                row.variantName ?? "",
                "\(row.quantity ?? 0)",
                String(format: "%.2f", row.unitPrice ?? 0),
                String(format: "%.2f", row.totalPrice ?? 0)
            ])
        }
        addRow([])

        // 4. Top Items
        addRow(["SECTION", "TOP SELLING ITEMS"])
        addRow(["Rank", "Item", "Variant", "Qty Sold", "Revenue", "Share %"])
        let totalRev = max(0.01, topItems.reduce(0) { $0 + $1.revenue })
        for (idx, item) in topItems.enumerated() {
            addRow([
                "\(idx + 1)",
                item.itemName,
                item.variantName ?? "",
                "\(item.qty)",
                String(format: "%.2f", item.revenue),
                String(format: "%.1f%%", (item.revenue / totalRev) * 100)
            ])
        }
        addRow([])

        // 5. Payments & Channels
        addRow(["SECTION", "PAYMENTS & CHANNELS"])
        addRow(["Category", "Name", "Count", "Amount", "Share %", "Notes"])
        for p in payments.rows {
            addRow([
                "Payment Method",
                p.method,
                "\(p.count)",
                String(format: "%.2f", p.value),
                String(format: "%.1f%%", p.sharePct),
                p.method == "Cash" ? "Change returned: \(Formatters.formatMoney(payments.cashChangeReturned, currency: currency))" : ""
            ])
        }
        addRow(["Channel", "Dine In", "\(channels.dineIn.count)", String(format: "%.2f", channels.dineIn.value), String(format: "%.1f%%", channels.dineIn.revenuePct), "AOV: \(Formatters.formatMoney(channels.dineIn.aov, currency: currency))"])
        addRow(["Channel", "Take Away", "\(channels.takeaway.count)", String(format: "%.2f", channels.takeaway.value), String(format: "%.1f%%", channels.takeaway.revenuePct), "AOV: \(Formatters.formatMoney(channels.takeaway.aov, currency: currency))"])
        addRow([])

        // 6. Peak Hours
        addRow(["SECTION", "PEAK HOURS"])
        addRow(["Hour", "Orders", "Revenue", "Intensity %"])
        for h in peak.hourlyBuckets where h.count > 0 {
            addRow([h.label, "\(h.count)", String(format: "%.2f", h.value), String(format: "%.0f%%", h.intensity * 100)])
        }
        addRow([])

        // 7. Audit Exceptions
        addRow(["SECTION", "AUDIT EXCEPTIONS"])
        addRow(["Type", "Invoice", "Order Type", "Customer", "Amount", "Timestamp"])
        for o in paidOrders where o.isEditedAfterClose {
            addRow(["Edited Paid", o.invoiceNumber ?? "", o.resolvedOrderType.displayName, o.displayGuestName, String(format: "%.2f", o.totalAmount), o.updatedAt ?? ""])
        }
        for o in cancelledOrders {
            addRow(["Cancelled / Void", o.invoiceNumber ?? "", o.resolvedOrderType.displayName, o.displayGuestName, String(format: "%.2f", o.totalAmount), o.closedAt ?? o.createdAt ?? ""])
        }

        // 8. Security Audit Log
        if let logs = auditLogs, !logs.isEmpty {
            addRow([])
            addRow(["SECTION", "SECURITY AUDIT LOG"])
            addRow(["ID", "Event Type", "Actor", "Target", "Metadata", "Created At"])
            for l in logs {
                let metaStr = l.metadata?.map { "\($0.key)=\($0.value.readableString)" }.sorted().joined(separator: "; ") ?? ""
                addRow([l.id, l.eventType, l.actorEmail ?? "", l.targetEmail ?? "", metaStr, l.createdAt ?? ""])
            }
        }

        let filename = "digidine-reports-\(Int(Date().timeIntervalSince1970)).csv"
        return try writeBOMCSV(lines: lines, filename: filename)
    }

    static func exportAuditCSV(logs: [AuditLogEntry], staff: [StaffMember]) throws -> URL {
        var lines: [String] = []
        func addRow(_ cols: [String]) {
            lines.append(cols.map { Formatters.csvCell($0) }.joined(separator: ","))
        }

        addRow(["SECTION", "SECURITY EVENTS"])
        addRow(["ID", "Event Type", "Actor Email", "Target Email", "Metadata", "Created At"])
        for l in logs {
            let meta = l.metadata?.map { "\($0.key)=\($0.value.readableString)" }.sorted().joined(separator: "; ") ?? ""
            addRow([l.id, l.eventType, l.actorEmail ?? "", l.targetEmail ?? "", meta, l.createdAt ?? ""])
        }
        addRow([])

        addRow(["SECTION", "STAFF SNAPSHOT"])
        addRow(["Name", "Email", "Role", "Active", "PIN Configured", "Can Edit Invoices", "Created At"])
        for s in staff {
            addRow([
                s.fullName ?? "",
                s.email,
                s.role?.displayName ?? "None",
                (s.isActive ?? false) ? "YES" : "NO",
                s.hasPin ? "YES" : "NO",
                (s.canEditInvoices ?? false) ? "YES" : "NO",
                s.createdAt ?? ""
            ])
        }

        let filename = "digidine-audit-log-\(Int(Date().timeIntervalSince1970)).csv"
        return try writeBOMCSV(lines: lines, filename: filename)
    }

    private static func writeBOMCSV(lines: [String], filename: String) throws -> URL {
        let bom = "\u{FEFF}"
        let content = bom + lines.joined(separator: "\r\n")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
        try content.write(to: url, atomically: true, encoding: .utf8)
        return url
    }
}
