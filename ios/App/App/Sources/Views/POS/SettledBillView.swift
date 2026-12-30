import SwiftUI

struct SettledBillView: View {
    let order: Order
    let onDone: () -> Void

    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var isPrinting = false
    @State private var isSendingWhatsApp = false
    @State private var whatsAppSent = false
    @State private var shareSheetText: String?
    @State private var feedbackMessage: String?
    @State private var didAutoPrint = false

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        GeometryReader { geo in
            let safeHeight = geo.size.height.isFinite ? geo.size.height : 720
            let safeWidth = geo.size.width.isFinite ? geo.size.width : 400
            let isRegularLandscape = sizeClass == .regular && safeWidth > safeHeight
            let stackSpacing: CGFloat = sizeClass == .regular ? AppSpacing.md : 12
            ScrollView {
                VStack(spacing: stackSpacing) {
                    if sizeClass == .regular {
                        if isRegularLandscape {
                            let landscapeHeight = max(340, safeHeight - 125)
                            HStack(alignment: .top, spacing: 16) {
                                celebratoryBanner(fillHeight: true)
                                    .frame(maxWidth: .infinity)
                                    .frame(height: landscapeHeight)
                                ReceiptPreviewCard(order: order, shop: settingsStore.settings, fillAvailableHeight: true)
                                    .frame(maxWidth: .infinity)
                                    .frame(height: landscapeHeight, alignment: .top)
                            }
                            .frame(height: landscapeHeight)
                        } else {
                            VStack(spacing: AppSpacing.md) {
                                celebratoryBanner(fillHeight: false)
                                    .frame(maxWidth: .infinity, minHeight: 240)
                                ReceiptPreviewCard(order: order, shop: settingsStore.settings, fillAvailableHeight: false)
                                    .frame(maxWidth: .infinity)
                            }
                        }
                    } else {
                        celebratoryBanner(fillHeight: false)
                            .frame(maxWidth: .infinity)
                        ReceiptPreviewCard(order: order, shop: settingsStore.settings)
                            .frame(maxWidth: .infinity)
                    }

                    if let feedbackMessage {
                        Text(feedbackMessage)
                            .font(.footnote.weight(.medium))
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, alignment: .center)
                    }

                    actionBar

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.xs)
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 8)
                .frame(width: safeWidth)
                .frame(minHeight: max(0, safeHeight))
            }
            .scrollIndicators(.hidden)
        }
        .digiScreenBackground(accent: accentColor)
        .sheet(isPresented: Binding(get: { shareSheetText != nil }, set: { if !$0 { shareSheetText = nil } })) {
            if let text = shareSheetText {
                ActivityShareSheet(items: [text])
            }
        }
        .task {
            if settingsStore.printerSettings.autoPrint && !didAutoPrint {
                didAutoPrint = true
                await printNow()
            }
        }
    }

    private func celebratoryBanner(fillHeight: Bool) -> some View {
        let isCompact = sizeClass != .regular
        let iconSize: CGFloat = isCompact ? 48 : 56
        let amountSize: CGFloat = isCompact ? 32 : 36
        let minCardHeight: CGFloat = isCompact ? 176 : 204
        let innerPadding: CGFloat = isCompact ? 16 : 20

        return VStack(spacing: isCompact ? 6 : 8) {
            Circle()
                .fill(Color.green.opacity(0.22))
                .frame(width: iconSize, height: iconSize)
                .overlay(
                    Circle().stroke(Color.green.opacity(0.45), lineWidth: 1.5)
                )
                .overlay(
                    Image(systemName: "checkmark")
                        .font((isCompact ? Font.headline : Font.title2).bold())
                        .foregroundStyle(Color(red: 0.43, green: 0.91, blue: 0.65))
                )
                .shadow(color: Color.green.opacity(0.45), radius: 12)

            Text("Bill settled")
                .font(.title3.bold())
                .foregroundStyle(.white)
            Text("Invoice \(order.invoiceNumber ?? "")")
                .font(.caption)
                .foregroundStyle(.white.opacity(0.82))
            CountingMoneyText(target: order.totalAmount, currency: currency, appearDuration: 0.70)
                .font(.system(size: amountSize, weight: .bold))
                .foregroundStyle(.white)
            let breakdown = order.paymentBreakdown
            if breakdown.isSplit {
                Text("Paid by Split (Cash \(Formatters.formatMoney(breakdown.cashAmount, currency: currency)) + UPI \(Formatters.formatMoney(breakdown.upiAmount, currency: currency))) · \(order.resolvedOrderType.displayName)")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.white.opacity(0.82))
                    .multilineTextAlignment(.center)
            } else {
                Text("Paid by \(breakdown.displayTitle.uppercased()) · \(order.resolvedOrderType.displayName)")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.white.opacity(0.82))
            }
        }
        .multilineTextAlignment(.center)
        .padding(innerPadding)
        .frame(maxWidth: .infinity, minHeight: minCardHeight, maxHeight: fillHeight ? .infinity : nil)
        .background {
            ZStack {
                BundleMediaImage(name: "settled-banner-poster", ext: "jpg", contentMode: .fill)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                if !reduceMotion {
                    LoopingVideoPlayerView(resourceName: "settled-banner", posterName: "settled-banner-poster")
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                LinearGradient(
                    colors: [Color.black.opacity(0.30), Color.black.opacity(0.55)],
                    startPoint: .top,
                    endPoint: .bottom
                )
            }
            .clipped()
            .allowsHitTesting(false)
        }
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .stroke(Color.green.opacity(0.35), lineWidth: 1)
        )
    }

    private var actionBar: some View {
        Group {
            if sizeClass == .regular {
                // Single horizontal row on iPad so banner/receipt fill height cleanly and watermark stays visible.
                HStack(spacing: 12) {
                    backActionButton(width: 150)
                    whatsAppActionButton(height: 50)
                        .frame(maxWidth: .infinity)
                    printActionButton
                        .frame(maxWidth: .infinity)
                }
            } else {
                VStack(spacing: 10) {
                    whatsAppActionButton(height: 48)
                    HStack(spacing: 10) {
                        backActionButton(width: 128)
                        printActionButton
                    }
                }
            }
        }
    }

    private func backActionButton(width: CGFloat) -> some View {
        Button(action: onDone) {
            HStack(spacing: 6) {
                Image(systemName: "arrow.left")
                Text("Back")
            }
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.primary)
            .lineLimit(1)
            .frame(width: width, height: 50)
            .background(DigiPalette.card(colorScheme))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private func whatsAppActionButton(height: CGFloat) -> some View {
        Button {
            Task { await sendWhatsApp() }
        } label: {
            HStack(spacing: 8) {
                if isSendingWhatsApp { ProgressView().tint(.green) }
                Label(whatsAppButtonTitle, systemImage: "message.fill")
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, minHeight: height, maxHeight: height)
            .background(Color.green.opacity(0.16))
            .foregroundStyle(Color.green)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(Color.green.opacity(0.3), lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(isSendingWhatsApp)
    }

    private var printActionButton: some View {
        Button {
            Task { await printNow() }
        } label: {
            HStack(spacing: 8) {
                if isPrinting { ProgressView().tint(.white) }
                Label(isPrinting ? "Printing..." : "Print bill", systemImage: "printer.fill")
                    .font(.headline)
            }
            .lineLimit(1)
            .frame(maxWidth: .infinity, minHeight: 50, maxHeight: 50)
            .background(accentColor)
            .foregroundStyle(.white)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .shadow(color: accentColor.opacity(0.3), radius: 10, y: 4)
            .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(isPrinting)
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

    private var whatsAppButtonTitle: String {
        if whatsAppSent { return "Shared on WhatsApp" }
        let hasCloudApi = !settingsStore.settings.whatsappPhoneNumberId.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if hasCloudApi, order.customerPhone?.nilIfEmpty != nil {
            return "Send via WhatsApp"
        }
        return "Share via WhatsApp"
    }

    private func sendWhatsApp() async {
        isSendingWhatsApp = true
        feedbackMessage = nil
        defer { isSendingWhatsApp = false }
        do {
            let outcome = try await posStore.shareBillOnWhatsApp(order: order, shop: settingsStore.settings)
            switch outcome {
            case .sentCloudAPI:
                whatsAppSent = true
                feedbackMessage = "Bill sent to \(order.customerPhone ?? "customer") via WhatsApp."
                HapticService.notification(.success)
            case .openedWhatsApp:
                whatsAppSent = true
                HapticService.notification(.success)
            case .needsSystemShare(let text):
                shareSheetText = text
                HapticService.selection()
            }
        } catch {
            feedbackMessage = "WhatsApp failed: \(error.localizedDescription)"
            HapticService.notification(.error)
        }
    }
}

struct ActivityShareSheet: UIViewControllerRepresentable {
    let items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

struct ReceiptPreviewCard: View {
    let order: Order
    let shop: ShopSettings
    var fillAvailableHeight: Bool = false
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Invoice preview", systemImage: "doc.text")
                .font(.subheadline.weight(.bold))

            Group {
                if fillAvailableHeight {
                    ScrollView {
                        receiptPaperContent
                    }
                    .scrollIndicators(.hidden)
                } else {
                    receiptPaperContent
                }
            }
            .frame(maxWidth: .infinity, maxHeight: fillAvailableHeight ? .infinity : nil, alignment: .top)
            .background(Color.white)
            .foregroundStyle(Color.black)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
            )
        }
        .frame(maxHeight: fillAvailableHeight ? .infinity : nil, alignment: .top)
        .cardSurface(padding: 14, cornerRadius: 20)
    }

    private var receiptPaperContent: some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(spacing: 2) {
                Text(shop.shopName.nilIfEmpty ?? "My Restaurant")
                    .font(.headline.bold())
                if let addr = shop.address.nilIfEmpty {
                    Text(addr)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if let ph = shop.phone.nilIfEmpty {
                    Text("Tel: \(ph)")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                if let em = shop.email.nilIfEmpty {
                    Text(em)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                if let gst = shop.gstNo.nilIfEmpty {
                    Text("GST: \(gst)")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
                ForEach(shop.customFields.keys.sorted(), id: \.self) { key in
                    if let k = key.nilIfEmpty, let val = shop.customFields[key]?.nilIfEmpty {
                        Text("\(k): \(val)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .multilineTextAlignment(.center)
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
                let pb = order.paymentBreakdown
                if pb.isSplit {
                    LabeledContent("Paid via Split (Cash)", value: Formatters.formatMoney(pb.cashAmount, currency: shop.currency))
                    LabeledContent("Paid via Split (UPI)", value: Formatters.formatMoney(pb.upiAmount, currency: shop.currency))
                }
            }
            .font(.caption.monospaced())

            Text("Powered by Digitize")
                .font(.caption2.monospaced())
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity)
                .padding(.top, 4)
        }
        .padding(AppSpacing.md)
    }
}
