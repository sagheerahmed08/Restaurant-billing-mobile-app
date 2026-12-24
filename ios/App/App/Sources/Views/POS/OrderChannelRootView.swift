import SwiftUI

enum POSRoute: Hashable {
    case counter(orderId: String?)
    case invoice(String)
}

enum QueueTabFilter: String, Hashable {
    case active
    case completed
}

struct OrderChannelRootView: View {
    let orderType: OrderType

    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    @State private var navPath = NavigationPath()
    @State private var selectedTab: QueueTabFilter = .active
    @State private var forceShowQueue = false
    @State private var counterInstanceId = UUID()
    @State private var closingOrder: Order?
    @State private var actionError: String?

    private var openOrders: [Order] {
        orderType == .dineIn ? posStore.dineInOpen : posStore.takeawayOpen
    }

    private var completedOrders: [Order] {
        orderType == .dineIn ? posStore.dineInCompletedToday : posStore.takeawayCompletedToday
    }

    private var shouldShowEmbeddedMenu: Bool {
        openOrders.isEmpty && !forceShowQueue
    }

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        NavigationStack(path: $navPath) {
            Group {
                if shouldShowEmbeddedMenu {
                    // Matches OrderQueueView.jsx: when nothing is waiting in the queue,
                    // go directly to taking a new Dine In / Take Away order.
                    CounterOrderView(
                        orderType: orderType,
                        queuedOrderId: nil,
                        isEmbeddedRoot: true,
                        completedTodayCount: completedOrders.count,
                        onViewCompletedToday: {
                            selectedTab = .completed
                            forceShowQueue = true
                        },
                        onDone: {
                            forceShowQueue = false
                            counterInstanceId = UUID()
                        }
                    )
                    .id(counterInstanceId)
                } else {
                    queueContent
                }
            }
            .navigationDestination(for: POSRoute.self) { route in
                switch route {
                case .counter(let orderId):
                    CounterOrderView(orderType: orderType, queuedOrderId: orderId) {
                        if !navPath.isEmpty { navPath.removeLast() }
                        forceShowQueue = false
                    }
                case .invoice(let inv):
                    OrderDetailView(invoiceNumber: inv)
                }
            }
            .confirmationDialog(
                "Close Order Without Charge?",
                isPresented: Binding(get: { closingOrder != nil }, set: { if !$0 { closingOrder = nil } }),
                titleVisibility: .visible
            ) {
                Button("Close Without Charge", role: .destructive) {
                    if let target = closingOrder {
                        Task { await performCloseFree(target) }
                    }
                }
                Button("Cancel", role: .cancel) { closingOrder = nil }
            } message: {
                Text("This cancels \(closingOrder?.invoiceNumber ?? "the order") and logs it as closed without payment.")
            }
            .alert("Action Error", isPresented: Binding(get: { actionError != nil }, set: { if !$0 { actionError = nil } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(actionError ?? "")
            }
            .task {
                await posStore.fetchQueue(for: orderType)
            }
        }
    }

    private var queueContent: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                // PageHeader matching PageHeader.jsx + OrderQueueView.jsx
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(orderType.displayName)
                            .font(.system(size: 28, weight: .bold))
                            .tracking(-0.4)
                        Text(orderType == .dineIn ? "In-house dining orders" : "Counter and pickup orders")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button {
                        if openOrders.isEmpty {
                            forceShowQueue = false
                            counterInstanceId = UUID()
                        } else {
                            navPath.append(POSRoute.counter(orderId: nil))
                        }
                    } label: {
                        Label("New", systemImage: "plus")
                            .font(.subheadline.weight(.semibold))
                            .padding(.horizontal, 14)
                            .frame(minHeight: 40)
                            .background(accentColor)
                            .foregroundStyle(.white)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
                .padding(.horizontal, AppSpacing.md)

                DigiFilterPills(
                    options: [
                        DigiPillOption(value: .active, label: "Active", count: openOrders.count),
                        DigiPillOption(value: .completed, label: "Completed today", count: completedOrders.count)
                    ],
                    selection: $selectedTab
                )

                let list = selectedTab == .active ? openOrders : completedOrders
                if list.isEmpty {
                    VStack(spacing: 12) {
                        Image(systemName: orderType == .dineIn ? "fork.knife" : "bag")
                            .font(.system(size: 36))
                            .foregroundStyle(accentColor.opacity(0.55))

                        Text(selectedTab == .active ? "Nothing in the queue" : "Nothing completed today")
                            .font(.headline)

                        Text(
                            selectedTab == .active
                                ? (orderType == .dineIn ? "Start an order for seated guests." : "Start an order for a walk-in customer.")
                                : "\(orderType.displayName) orders settled today appear here."
                        )
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)

                        Button("Take New \(orderType.displayName) Order") {
                            forceShowQueue = false
                            counterInstanceId = UUID()
                        }
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 18)
                        .frame(minHeight: 44)
                        .background(accentColor)
                        .foregroundStyle(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .padding(.top, 4)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 32)
                    .cardSurface(padding: AppSpacing.lg, cornerRadius: 20)
                    .padding(.horizontal, AppSpacing.md)
                } else {
                    let cols = sizeClass == .regular
                        ? [GridItem(.adaptive(minimum: 340, maximum: 540), spacing: 12)]
                        : [GridItem(.flexible(), spacing: 12)]
                    LazyVGrid(columns: cols, spacing: 12) {
                        ForEach(list) { order in
                            queueCard(order: order, isOpen: selectedTab == .active)
                                .frame(maxHeight: .infinity, alignment: .top)
                        }
                    }
                    .padding(.horizontal, AppSpacing.md)
                }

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
            await posStore.fetchQueue(for: orderType)
        }
    }

    @ViewBuilder
    private func queueCard(order: Order, isOpen: Bool) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(accentColor.opacity(0.12))
                    .frame(width: 40, height: 40)
                    .overlay(
                        Image(systemName: orderType == .dineIn ? "fork.knife" : "bag.fill")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(accentColor)
                    )

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 8) {
                        Text(order.displayGuestName)
                            .font(.subheadline.weight(.bold))
                        StatusStageBadge(order: order)
                    }
                    Text("\(order.invoiceNumber ?? "Order") · \(order.itemsCount) item\(order.itemsCount == 1 ? "" : "s") · \(Formatters.relativeTime(from: order.closedAt ?? order.createdAt))")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                Spacer()

                Text(Formatters.formatMoney(order.totalAmount, currency: currency))
                    .font(.headline.weight(.bold))
                    .monospacedDigit()
            }

            if isOpen {
                HStack(spacing: 8) {
                    if order.resolvedFulfillment == .pending {
                        Button("Start") {
                            Task { await advance(order) }
                        }
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 12)
                        .frame(minHeight: 42)
                        .background(DigiPalette.mutedSurface(colorScheme))
                        .foregroundStyle(.primary)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    } else if order.resolvedFulfillment == .preparing {
                        Button("Mark Ready") {
                            Task { await advance(order) }
                        }
                        .font(.caption.weight(.semibold))
                        .padding(.horizontal, 12)
                        .frame(minHeight: 42)
                        .background(Color.green.opacity(0.14))
                        .foregroundStyle(Color.green)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }

                    Button {
                        navPath.append(POSRoute.counter(orderId: order.id))
                    } label: {
                        Text(authStore.can(.ordersSettle) ? "Edit / Settle" : "Edit Items")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: 42)
                            .background(accentColor)
                            .foregroundStyle(.white)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }

                    if authStore.can(.ordersCloseFree) {
                        Button {
                            closingOrder = order
                        } label: {
                            Image(systemName: "xmark.circle")
                                .font(.title3)
                                .foregroundStyle(.red)
                                .frame(minWidth: 44, minHeight: 44)
                        }
                        .accessibilityLabel("Close without charge")
                    }
                }
            } else {
                Button {
                    if let inv = order.invoiceNumber {
                        navPath.append(POSRoute.invoice(inv))
                    }
                } label: {
                    HStack {
                        Text("View Invoice")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(accentColor)
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .frame(minHeight: 36)
                }
            }
        }
        .cardSurface(padding: 14, cornerRadius: 20)
    }

    private func advance(_ order: Order) async {
        do {
            try await posStore.advanceFulfillmentStage(order: order)
        } catch {
            actionError = error.localizedDescription
        }
    }

    private func performCloseFree(_ order: Order) async {
        do {
            try await posStore.closeOrderWithoutCharge(order: order)
            closingOrder = nil
        } catch {
            actionError = error.localizedDescription
            closingOrder = nil
        }
    }
}

struct StatusStageBadge: View {
    let order: Order

    private var config: (label: String, color: Color) {
        if order.status == "cancelled" {
            return ("Not Charged", .red)
        }
        if order.status == "paid" {
            return ("Paid", .green)
        }
        switch order.resolvedFulfillment {
        case .pending: return ("Pending", .orange)
        case .preparing: return ("Preparing", .blue)
        case .ready: return ("Ready", .green)
        case .completed: return ("Completed", .green)
        case .cancelled: return ("Cancelled", .red)
        }
    }

    var body: some View {
        Text(config.label)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(config.color.opacity(0.16))
            .foregroundStyle(config.color)
            .clipShape(Capsule())
    }
}
