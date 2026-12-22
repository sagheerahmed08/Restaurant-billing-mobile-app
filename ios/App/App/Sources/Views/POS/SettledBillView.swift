import SwiftUI

struct SettledBillView: View {
    let order: Order
    let onDone: () -> Void

    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var isPrinting = false
    @State private var isSendingWhatsApp = false
    @State private var whatsAppSent = false
    @State private var feedbackMessage: String?
    @State private var didAutoPrint = false

    private var currency: CurrencyConfig { settingsStore.settings.currency }

    var body: some View {
        ScrollView {
            VStack(spacing: AppSpacing.md) {
                // Celebratory Hero Banner
                ZStack {
                    if reduceMotion {
                        BundleMediaImage(name: "settled-banner-poster", ext: "jpg", contentMode: .fill)
                    } else {
                        LoopingVideoPlayerView(resourceName: "settled-banner", posterName: "settled-banner-poster")
                    }
                    LinearGradient(
                        colors: [Color.black.opacity(0.45), Color.black.opacity(0.68)],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                    VStack(spacing: 6) {
                        Image(systemName: "checkmark.seal.fill")
                            .font(.system(size: 38))
                            .foregroundStyle(.green)
                        Text("Bill Settled")
                            .font(.title3.bold())
                            .foregroundStyle(.white)
                        Text("Invoice \(order.invoiceNumber ?? "")")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.85))
                        Text(Formatters.formatMoney(order.totalAmount, currency: currency))
                            .font(.largeTitle.bold())
                            .foregroundStyle(.white)
                        Text("Paid by \((order.paymentMethod ?? "CASH").uppercased()) · \(order.resolvedOrderType.displayName)")
                            .font(.caption.weight(.medium))
                            .foregroundStyle(.white.opacity(0.8))
                    }
                    .padding()
                }
                .frame(height: 196)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                .padding(.horizontal, AppSpacing.md)

                // Thermal Receipt Preview Card
                ReceiptPreviewCard(order: order, shop: settingsStore.settings)
                    .padding(.horizontal, AppSpacing.md)

                if let feedbackMessage {
                    Text(feedbackMessage)
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, AppSpacing.md)
                }

                // Bottom Action Buttons
                VStack(spacing: 10) {
                    Button {
                        Task { await printNow() }
                    } label: {
                        HStack {
                            if isPrinting { ProgressView().tint(.white) }
                            Label(isPrinting ? "Printing..." : "Print Bill", systemImage: "printer.fill")
                                .font(.headline)
                        }
                        .frame(maxWidth: .infinity, minHeight: 50)
                        .background(Color.accentColor)
                        .foregroundStyle(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .disabled(isPrinting)

                    if let phone = order.customerPhone?.nilIfEmpty {
                        Button {
                            Task { await sendWhatsApp(phone: phone) }
                        } label: {
                            HStack {
                                if isSendingWhatsApp { ProgressView() }
                                Label(whatsAppSent ? "Sent on WhatsApp" : "Send via WhatsApp", systemImage: "message.fill")
                                    .font(.subheadline.weight(.semibold))
                            }
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .background(Color.green.opacity(0.16))
                            .foregroundStyle(.green)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .disabled(isSendingWhatsApp || whatsAppSent)
                    }

                    Button("Done · Back to Counter", action: onDone)
                        .font(.subheadline.weight(.semibold))
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(Color(.secondarySystemGroupedBackground))
                        .foregroundStyle(.primary)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .padding(.horizontal, AppSpacing.md)

                PoweredByWatermark()
                    .padding(.bottom, AppSpacing.md)
            }
            .padding(.top, 8)
        }
        .background(Color(.systemGroupedBackground))
        .task {
            if settingsStore.printerSettings.autoPrint && !didAutoPrint {
                didAutoPrint = true
                await printNow()
            }
        }
    }

    private func printNow() async {
        isPrinting = true
        feedbackMessage = nil
        defer { isPrinting = false }
        do {
            try await ReceiptPrinterCoordinator.printOrder(
                order,
                shop: settingsStore.settings,
                printer: settingsStore.printerSettings
            )
            HapticService.notification(.success)
        } catch {
            feedbackMessage = "Print failed: \(error.localizedDescription)"
            HapticService.notification(.error)
        }
    }

    private func sendWhatsApp(phone: String) async {
        isSendingWhatsApp = true
        feedbackMessage = nil
        defer { isSendingWhatsApp = false }
        do {
            try await posStore.sendWhatsAppBill(order: order, shop: settingsStore.settings)
            whatsAppSent = true
            feedbackMessage = "Bill sent to \(phone) via WhatsApp."
            HapticService.notification(.success)
        } catch {
            feedbackMessage = "WhatsApp failed: \(error.localizedDescription)"
            HapticService.notification(.error)
        }
    }
}

struct ReceiptPreviewCard: View {
    let order: Order
    let shop: ShopSettings

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Invoice Preview")
                .font(.headline)

            VStack(alignment: .leading, spacing: 8) {
                VStack(spacing: 2) {
                    Text(shop.shopName)
                        .font(.headline.bold())
                    Text(shop.address)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    if let gst = shop.gstNo.nilIfEmpty {
                        Text("GST: \(gst)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity)

                Divider()

                Group {
                    LabeledContent("Bill No", value: order.invoiceNumber ?? "-")
                    LabeledContent("Date", value: Formatters.shortDateTime(from: order.closedAt ?? order.createdAt))
                    LabeledContent("Order", value: order.tableName?.nilIfEmpty ?? order.resolvedOrderType.displayName)
                    LabeledContent("Guest", value: order.displayGuestName)
                }
                .font(.caption.monospaced())

                Divider()

                ForEach(order.orderItems ?? []) { item in
                    HStack {
                        Text("\(item.displayTitle) × \(item.quantity)")
                            .font(.caption.monospaced())
                        Spacer()
                        Text(Formatters.formatMoney(item.totalPrice, currency: shop.currency))
                            .font(.caption.monospaced().bold())
                    }
                }

                Divider()

                Group {
                    LabeledContent("Subtotal", value: Formatters.formatMoney(order.subtotal ?? order.totalAmount, currency: shop.currency))
                    if let disc = order.discountAmount, disc > 0 {
                        LabeledContent("Discount", value: "-\(Formatters.formatMoney(disc, currency: shop.currency))")
                    }
                    LabeledContent("Tax", value: Formatters.formatMoney(order.taxAmount ?? 0, currency: shop.currency))
                    LabeledContent("GRAND TOTAL", value: Formatters.formatMoney(order.totalAmount, currency: shop.currency))
                        .font(.subheadline.monospaced().bold())
                }
                .font(.caption.monospaced())

                Text("Powered by Digitize")
                    .font(.caption2.monospaced())
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 4)
            }
            .padding(AppSpacing.md)
            .background(Color(.tertiarySystemGroupedBackground))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .cardSurface()
    }
}
