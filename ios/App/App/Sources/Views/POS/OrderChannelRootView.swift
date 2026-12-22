import SwiftUI

enum POSRoute: Hashable {
    case counter(orderId: String?)
    case invoice(String)
}

struct OrderChannelRootView: View {
    let orderType: OrderType

    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore

    @State private var navPath = NavigationPath()
    @State private var selectedSegment = 0 // 0 = Active, 1 = Completed today
    @State private var closingOrder: Order?
    @State private var actionError: String?

    private var openOrders: [Order] {
        orderType == .dineIn ? posStore.dineInOpen : posStore.takeawayOpen
    }

    private var completedOrders: [Order] {
        orderType == .dineIn ? posStore.dineInCompletedToday : posStore.takeawayCompletedToday
    }

    private var currency: CurrencyConfig { settingsStore.settings.currency }

    var body: some View {
        NavigationStack(path: $navPath) {
            VStack(spacing: 0) {
                Picker("Queue View", selection: $selectedSegment) {
                    Text("Active (\(openOrders.count))").tag(0)
                    Text("Completed Today (\(completedOrders.count))").tag(1)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, AppSpacing.md)
                .padding(.vertical, 8)

                List {
                    let list = selectedSegment == 0 ? openOrders : completedOrders
                    if list.isEmpty {
                        Section {
                            ContentUnavailableView {
                                Label(
                                    selectedSegment == 0 ? "No Active \(orderType.displayName) Orders" : "No Completed Orders Today",
                                    systemImage: selectedSegment == 0 ? (orderType == .dineIn ? "fork.knife" : "bag") : "checkmark.circle"
                                )
                            } description: {
                                Text(selectedSegment == 0 ? "Start a new order anytime from the button below." : "Settled orders from today appear here.")
                            } actions: {
                                if selectedSegment == 0 {
                                    Button("Take New Order") {
                                        navPath.append(POSRoute.counter(orderId: nil))
                                    }
                                    .buttonStyle(.borderedProminent)
                                    .frame(minHeight: 44)
                                }
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 24)
                        }
                    } else {
                        ForEach(list) { order in
                            queueRow(order: order, isOpen: selectedSegment == 0)
                        }
                    }
                }
                .listStyle(.insetGrouped)
                .refreshable {
                    await posStore.fetchQueue(for: orderType)
                }

                // Bottom Thumb-Zone Primary CTA
                VStack(spacing: 0) {
                    Divider()
                    Button {
                        navPath.append(POSRoute.counter(orderId: nil))
                    } label: {
                        Label("New \(orderType.displayName) Order", systemImage: "plus.circle.fill")
                            .font(.headline)
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .background(Color.accentColor)
                            .foregroundStyle(.white)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .padding(.horizontal, AppSpacing.md)
                    .padding(.vertical, 10)
                    .background(.bar)
                }
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle(orderType.displayName)
            .navigationBarTitleDisplayMode(.large)
            .navigationDestination(for: POSRoute.self) { route in
                switch route {
                case .counter(let orderId):
                    CounterOrderView(orderType: orderType, queuedOrderId: orderId) {
                        navPath.removeLast()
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

    @ViewBuilder
    private func queueRow(order: Order, isOpen: Bool) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 8) {
                        Text(order.invoiceNumber ?? "Order")
                            .font(.headline)
                        StatusStageBadge(order: order)
                    }
                    Text("\(order.displayGuestName) · \(order.itemsCount) items · \(Formatters.relativeTime(from: order.closedAt ?? order.createdAt))")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Text(Formatters.formatMoney(order.totalAmount, currency: currency))
                    .font(.headline.weight(.bold))
            }

            if isOpen {
                HStack(spacing: 8) {
                    if order.resolvedFulfillment == .pending {
                        Button("Start") {
                            Task { await advance(order) }
                        }
                        .buttonStyle(.bordered)
                        .frame(minHeight: 40)
                    } else if order.resolvedFulfillment == .preparing {
                        Button("Mark Ready") {
                            Task { await advance(order) }
                        }
                        .buttonStyle(.bordered)
                        .tint(.green)
                        .frame(minHeight: 40)
                    }

                    if authStore.can(.ordersSettle) {
                        Button {
                            navPath.append(POSRoute.counter(orderId: order.id))
                        } label: {
                            Text("Edit / Settle")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .frame(minHeight: 40)
                    } else {
                        Button {
                            navPath.append(POSRoute.counter(orderId: order.id))
                        } label: {
                            Text("Edit Items")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .frame(minHeight: 40)
                    }

                    if authStore.can(.ordersCloseFree) {
                        Button {
                            closingOrder = order
                        } label: {
                            Image(systemName: "xmark.circle")
                                .frame(minWidth: 40, minHeight: 40)
                        }
                        .tint(.red)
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
                            .font(.subheadline.weight(.medium))
                        Spacer()
                        Image(systemName: "chevron.right")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .frame(minHeight: 36)
                }
            }
        }
        .padding(.vertical, 4)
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
        case .pending: return ("Queued", .orange)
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
