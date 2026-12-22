import SwiftUI

struct CounterOrderView: View {
    let orderType: OrderType
    let queuedOrderId: String?
    var onDone: () -> Void

    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass

    @State private var step = 1 // 1 = Items, 2 = Payment, 3 = Settled
    @State private var searchQuery = ""
    @State private var selectedCategory = "All"
    @State private var cart: [CartItem] = []
    @State private var customerName = ""
    @State private var customerPhone = ""
    @State private var discountType: DiscountType = .flat
    @State private var discountValueString = ""
    @State private var isLoadingOrder = false
    @State private var loadError: String?

    @State private var variantPickerItem: MenuItem?
    @State private var flashItemId: String?
    @State private var showCartSheet = false
    @State private var settledOrder: Order?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var taxRate: Double { settingsStore.settings.taxRate }

    private var categoryNames: [String] {
        var names = ["All"] + posStore.categories.map(\.name)
        let known = Set(posStore.categories.map(\.name))
        if posStore.menuItems.contains(where: { $0.isAvailable && !known.contains($0.category) }) {
            names.append("Other")
        }
        return names
    }

    private var filteredItems: [MenuItem] {
        let available = posStore.menuItems.filter(\.isAvailable)
        let known = Set(posStore.categories.map(\.name))
        return available.filter { item in
            let matchesCategory: Bool
            if selectedCategory == "All" {
                matchesCategory = true
            } else if selectedCategory == "Other" {
                matchesCategory = !known.contains(item.category)
            } else {
                matchesCategory = item.category == selectedCategory
            }
            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
            let matchesSearch = q.isEmpty || item.name.localizedCaseInsensitiveContains(q) || item.category.localizedCaseInsensitiveContains(q)
            return matchesCategory && matchesSearch
        }
    }

    private var totals: ComputedOrderTotals {
        Formatters.computeOrderTotals(
            itemTotals: cart.map(\.totalPrice),
            discountType: discountType,
            discountValue: Double(discountValueString) ?? 0,
            taxRate: taxRate
        )
    }

    private var totalItemCount: Int {
        cart.reduce(0) { $0 + $1.quantity }
    }

    var body: some View {
        Group {
            if step == 3, let settledOrder {
                SettledBillView(order: settledOrder) {
                    onDone()
                }
            } else if step == 2 {
                PaymentWorkspaceView(
                    orderType: orderType,
                    queuedOrderId: queuedOrderId,
                    cart: $cart,
                    customerName: $customerName,
                    customerPhone: $customerPhone,
                    discountType: $discountType,
                    discountValueString: $discountValueString,
                    onBack: { step = 1 },
                    onCompleted: { completedOrder in
                        if completedOrder.status == "paid" {
                            settledOrder = completedOrder
                            step = 3
                        } else {
                            onDone()
                        }
                    }
                )
            } else {
                orderWorkspace
            }
        }
        .navigationTitle(step == 1 ? (queuedOrderId == nil ? "New \(orderType.displayName)" : "Edit \(orderType.displayName)") : (step == 2 ? "Payment" : "Bill Settled"))
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $variantPickerItem) { item in
            VariantSelectionSheet(item: item, currency: currency) { variant in
                addToCart(item: item, variant: variant)
            }
        }
        .sheet(isPresented: $showCartSheet) {
            NavigationStack {
                cartListView
                    .navigationTitle("Order Items (\(totalItemCount))")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .topBarTrailing) {
                            Button("Done") { showCartSheet = false }
                        }
                    }
            }
            .presentationDetents([.medium, .large])
        }
        .alert("Unable to Load Order", isPresented: Binding(get: { loadError != nil }, set: { if !$0 { loadError = nil } })) {
            Button("OK") { onDone() }
        } message: {
            Text(loadError ?? "")
        }
        .task {
            if let queuedOrderId {
                await loadExistingOrder(id: queuedOrderId)
            }
        }
    }

    @ViewBuilder
    private var orderWorkspace: some View {
        if sizeClass == .regular {
            // Side-by-side split POS workspace for iPad / landscape regular width
            HStack(spacing: 0) {
                menuBrowser
                    .frame(maxWidth: .infinity)
                Divider()
                VStack(spacing: 0) {
                    cartListView
                    Divider()
                    checkoutFooter
                }
                .frame(width: 340)
                .background(Color(.secondarySystemGroupedBackground))
            }
        } else {
            VStack(spacing: 0) {
                menuBrowser
                if !cart.isEmpty {
                    Divider()
                    compactMobileFooter
                }
            }
        }
    }

    private var menuBrowser: some View {
        VStack(spacing: 0) {
            // Category pills
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(categoryNames, id: \.self) { category in
                        let selected = selectedCategory == category
                        Button {
                            selectedCategory = category
                            HapticService.selection()
                        } label: {
                            Text(category)
                                .font(.subheadline.weight(selected ? .semibold : .regular))
                                .padding(.horizontal, 14)
                                .frame(minHeight: 36)
                                .background(selected ? Color.accentColor : Color(.secondarySystemGroupedBackground))
                                .foregroundStyle(selected ? .white : .primary)
                                .clipShape(Capsule())
                        }
                    }
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.vertical, 8)
            }
            .background(Color(.systemGroupedBackground))

            if filteredItems.isEmpty {
                ContentUnavailableView.search(text: searchQuery)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                let columns = sizeClass == .regular
                    ? [GridItem(.adaptive(minimum: 155), spacing: 12)]
                    : [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

                ScrollView {
                    LazyVGrid(columns: columns, spacing: 12) {
                        ForEach(filteredItems) { item in
                            menuItemCard(item)
                        }
                    }
                    .padding(AppSpacing.md)
                }
                .background(Color(.systemGroupedBackground))
            }
        }
        .searchable(text: $searchQuery, prompt: "Search menu...")
    }

    private func menuItemCard(_ item: MenuItem) -> some View {
        let qtyInCart = cart.filter { $0.menuItemId == item.id }.reduce(0) { $0 + $1.quantity }
        let isFlashing = flashItemId == item.id

        return Button {
            handleMenuTap(item)
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                ZStack(alignment: .topTrailing) {
                    AsyncImage(url: URL(string: item.imageUrl ?? "")) { phase in
                        switch phase {
                        case .success(let image):
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fill)
                        default:
                            ZStack {
                                Color(.tertiarySystemGroupedBackground)
                                Image(systemName: "fork.knife")
                                    .font(.title2)
                                    .foregroundStyle(.secondary)
                            }
                        }
                    }
                    .frame(height: 92)
                    .frame(maxWidth: .infinity)
                    .clipped()

                    if qtyInCart > 0 {
                        Text("\(qtyInCart)")
                            .font(.caption.bold())
                            .foregroundStyle(.white)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(Color.accentColor)
                            .clipShape(Capsule())
                            .padding(6)
                    }
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text(item.name)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)

                    HStack {
                        let suffix = item.sortedVariants.isEmpty ? "" : "+"
                        Text("\(Formatters.formatMoney(item.displayStartingPrice, currency: currency))\(suffix)")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(Color.accentColor)
                        Spacer()
                        Image(systemName: "plus.circle.fill")
                            .font(.title3)
                            .foregroundStyle(Color.accentColor)
                    }
                }
                .padding(.horizontal, 10)
                .padding(.bottom, 10)
            }
            .background(isFlashing ? Color.accentColor.opacity(0.18) : Color(.secondarySystemGroupedBackground))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(qtyInCart > 0 ? Color.accentColor.opacity(0.45) : Color.clear, lineWidth: 1.5)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(item.name), \(Formatters.formatMoney(item.displayStartingPrice, currency: currency))")
    }

    private var cartListView: some View {
        List {
            if cart.isEmpty {
                ContentUnavailableView(
                    "Empty Order",
                    systemImage: "cart",
                    description: Text("Tap items from the menu to add them to this bill.")
                )
            } else {
                ForEach(cart) { item in
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.itemName)
                                .font(.subheadline.weight(.semibold))
                            if let variant = item.variantName {
                                Text(variant)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Text(Formatters.formatMoney(item.unitPrice, currency: currency))
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }

                        Spacer()

                        HStack(spacing: 6) {
                            Button {
                                adjustQty(for: item.id, delta: -1)
                            } label: {
                                Image(systemName: item.quantity == 1 ? "trash" : "minus.circle")
                                    .frame(width: 36, height: 36)
                            }
                            .tint(item.quantity == 1 ? .red : .accentColor)

                            Text("\(item.quantity)")
                                .font(.subheadline.bold())
                                .frame(minWidth: 24)

                            Button {
                                adjustQty(for: item.id, delta: 1)
                            } label: {
                                Image(systemName: "plus.circle.fill")
                                    .frame(width: 36, height: 36)
                            }
                            .tint(.accentColor)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .listStyle(.plain)
    }

    private var checkoutFooter: some View {
        VStack(spacing: 10) {
            HStack {
                Text("Subtotal (\(totalItemCount) items)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(Formatters.formatMoney(totals.subtotal, currency: currency))
                    .font(.headline.bold())
            }
            Button {
                step = 2
            } label: {
                Text("Next: Payment →")
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(cart.isEmpty ? Color.secondary.opacity(0.3) : Color.accentColor)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .disabled(cart.isEmpty)
        }
        .padding(AppSpacing.md)
    }

    private var compactMobileFooter: some View {
        HStack(spacing: 12) {
            Button {
                showCartSheet = true
            } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(totalItemCount) item\(totalItemCount == 1 ? "" : "s")")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    HStack(spacing: 4) {
                        Text(Formatters.formatMoney(totals.totalAmount, currency: currency))
                            .font(.headline.bold())
                            .foregroundStyle(.primary)
                        Image(systemName: "chevron.up")
                            .font(.caption.bold())
                            .foregroundStyle(.secondary)
                    }
                }
                .frame(minHeight: 44)
            }

            Spacer()

            Button {
                step = 2
            } label: {
                Text("Next: Payment")
                    .font(.headline)
                    .padding(.horizontal, 20)
                    .frame(minHeight: 48)
                    .background(Color.accentColor)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
        .padding(.horizontal, AppSpacing.md)
        .padding(.vertical, 8)
        .background(.bar)
    }

    private func handleMenuTap(_ item: MenuItem) {
        let variants = item.sortedVariants
        if variants.isEmpty {
            addToCart(item: item, variant: nil)
        } else {
            variantPickerItem = item
        }
    }

    private func addToCart(item: MenuItem, variant: MenuItemVariant?) {
        HapticService.impact(.light)
        let key = "\(item.id)__\(variant?.name ?? "")"
        if let idx = cart.firstIndex(where: { $0.id == key }) {
            cart[idx].quantity += 1
        } else {
            cart.append(CartItem(
                menuItemId: item.id,
                itemName: item.name,
                variantName: variant?.name,
                unitPrice: variant?.price ?? item.price,
                quantity: 1
            ))
        }
        flashItemId = item.id
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.18) {
            if flashItemId == item.id { flashItemId = nil }
        }
    }

    private func adjustQty(for id: String, delta: Int) {
        guard let idx = cart.firstIndex(where: { $0.id == id }) else { return }
        let next = cart[idx].quantity + delta
        if next <= 0 {
            cart.remove(at: idx)
        } else {
            cart[idx].quantity = next
        }
        HapticService.selection()
    }

    private func loadExistingOrder(id: String) async {
        isLoadingOrder = true
        defer { isLoadingOrder = false }
        do {
            let order = try await posStore.fetchFullOrder(id: id)
            guard order.status == "open" else {
                loadError = "Order \(order.invoiceNumber ?? "") is already settled."
                return
            }
            customerName = order.customerName ?? ""
            customerPhone = order.customerPhone ?? ""
            if let dt = DiscountType(rawValue: order.discountType ?? "flat") {
                discountType = dt
            }
            if let dv = order.discountValue, dv > 0 {
                discountValueString = dv.truncatingRemainder(dividingBy: 1) == 0 ? "\(Int(dv))" : String(format: "%.2f", dv)
            }
            cart = (order.orderItems ?? []).map {
                CartItem(
                    menuItemId: $0.menuItemId ?? $0.id,
                    itemName: $0.itemName,
                    variantName: $0.variantName,
                    unitPrice: $0.unitPrice,
                    quantity: $0.quantity
                )
            }
        } catch {
            loadError = error.localizedDescription
        }
    }
}

struct VariantSelectionSheet: View {
    let item: MenuItem
    let currency: CurrencyConfig
    let onSelect: (MenuItemVariant) -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List(item.sortedVariants) { variant in
                Button {
                    onSelect(variant)
                    dismiss()
                } label: {
                    HStack {
                        Text(variant.name)
                            .font(.headline)
                            .foregroundStyle(.primary)
                        Spacer()
                        Text(Formatters.formatMoney(variant.price, currency: currency))
                            .font(.headline)
                            .foregroundStyle(Color.accentColor)
                    }
                    .frame(minHeight: 44)
                }
            }
            .navigationTitle(item.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }
}
