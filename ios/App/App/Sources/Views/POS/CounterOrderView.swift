import SwiftUI

struct CounterOrderView: View {
    let orderType: OrderType
    let queuedOrderId: String?
    var isEmbeddedRoot: Bool = false
    var completedTodayCount: Int = 0
    var onViewCompletedToday: (() -> Void)? = nil
    var onDone: () -> Void

    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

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

    // Inline modal state for multi-variant selection (avoids .sheet dismissal bugs)
    @State private var pendingVariantItem: MenuItem?
    @State private var selectedVariantId: String = ""
    @State private var flashItemId: String?
    @State private var showCartSheet = false
    @State private var settledOrder: Order?

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var taxRate: Double { settingsStore.settings.taxRate }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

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
        ZStack {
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

            if let variantItem = pendingVariantItem {
                variantModalOverlay(for: variantItem)
                    .transition(.opacity)
                    .zIndex(50)
            }
        }
        .navigationTitle(step == 1 ? (queuedOrderId == nil ? "New \(orderType.displayName)" : "Edit \(orderType.displayName)") : (step == 2 ? "Payment" : "Bill Settled"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(isEmbeddedRoot ? .hidden : .visible, for: .navigationBar)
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
            HStack(alignment: .top, spacing: 14) {
                menuBrowser
                    .frame(maxWidth: .infinity, maxHeight: .infinity)

                VStack(spacing: 0) {
                    // Header bar inside Order card (matches OrderWorkspace.jsx)
                    HStack {
                        HStack(spacing: 8) {
                            Text("Order")
                                .font(.headline.bold())
                            if totalItemCount > 0 {
                                Text("\(totalItemCount) item\(totalItemCount == 1 ? "" : "s")")
                                    .font(.caption.weight(.semibold))
                                    .monospacedDigit()
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(DigiPalette.mutedSurface(colorScheme))
                                    .foregroundStyle(.secondary)
                                    .clipShape(Capsule())
                            }
                        }
                        Spacer()
                        if !cart.isEmpty {
                            Button("Clear") {
                                cart.removeAll()
                                HapticService.selection()
                            }
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.red)
                        }
                    }
                    .padding(.horizontal, AppSpacing.md)
                    .padding(.top, 14)
                    .padding(.bottom, 10)

                    Divider()

                    cartListView
                        .frame(maxWidth: .infinity, maxHeight: .infinity)

                    Divider()

                    checkoutFooter
                }
                .frame(width: 348)
                .frame(maxHeight: .infinity)
                .cardSurface(padding: 0, cornerRadius: 22)
                .padding(.top, 12)
                .padding(.trailing, AppSpacing.md)
                .padding(.bottom, 12)
            }
            .digiScreenBackground(accent: accentColor)
        } else {
            menuBrowser
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    if !cart.isEmpty {
                        compactMobileFooter
                    }
                }
                .digiScreenBackground(accent: accentColor)
        }
    }

    private var menuBrowser: some View {
        VStack(spacing: 10) {
            if isEmbeddedRoot {
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(orderType.displayName)
                            .font(.system(size: 28, weight: .bold))
                            .tracking(-0.4)
                        Text(totalItemCount == 0 ? "No items in order" : "\(totalItemCount) item\(totalItemCount == 1 ? "" : "s") in order")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    if let onViewCompletedToday {
                        Button(action: onViewCompletedToday) {
                            HStack(spacing: 6) {
                                Image(systemName: "clock.arrow.circlepath")
                                    .font(.caption.weight(.semibold))
                                Text("Completed today")
                                    .font(.caption.weight(.semibold))
                                if completedTodayCount > 0 {
                                    Text("\(completedTodayCount)")
                                        .font(.caption2.bold())
                                        .monospacedDigit()
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .padding(.horizontal, 12)
                            .frame(minHeight: 38)
                            .background(DigiPalette.card(colorScheme))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                                    .allowsHitTesting(false)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.top, 12)
            }

            // Inline Search bar (works cleanly in both embedded root and pushed mode)
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(.secondary)
                TextField("Search menu...", text: $searchQuery)
                    .autocorrectionDisabled()
                if !searchQuery.isEmpty {
                    Button {
                        searchQuery = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(.secondary)
                    }
                    .accessibilityLabel("Clear search")
                }
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(DigiPalette.card(colorScheme))
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                    .allowsHitTesting(false)
            )
            .padding(.horizontal, AppSpacing.md)

            DigiFilterPills(
                options: categoryNames.map { cat in
                    let known = Set(posStore.categories.map(\.name))
                    let count = cat == "All"
                        ? posStore.menuItems.filter(\.isAvailable).count
                        : posStore.menuItems.filter { $0.isAvailable && (cat == "Other" ? !known.contains($0.category) : $0.category == cat) }.count
                    return DigiPillOption(value: cat, label: cat, count: count)
                },
                selection: $selectedCategory
            )

            if filteredItems.isEmpty {
                VStack {
                    Spacer(minLength: 0)
                    ContentUnavailableView.search(text: searchQuery)
                    Spacer(minLength: 0)
                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                let columns = sizeClass == .regular
                    ? [GridItem(.adaptive(minimum: 155), spacing: 12)]
                    : [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

                GeometryReader { geo in
                    ScrollView {
                        VStack(spacing: 0) {
                            LazyVGrid(columns: columns, spacing: 12) {
                                ForEach(filteredItems) { item in
                                    menuItemCard(item)
                                }
                            }
                            .padding(AppSpacing.md)

                            Spacer(minLength: 0)

                            PoweredByWatermark()
                                .padding(.bottom, AppSpacing.sm)
                        }
                        .frame(minHeight: geo.size.height)
                    }
                    .scrollIndicators(.hidden)
                    .refreshable {
                        await posStore.fetchMenu()
                    }
                }
            }
        }
    }

    private func menuItemCard(_ item: MenuItem) -> some View {
        let qtyInCart = cart.filter { $0.menuItemId == item.id }.reduce(0) { $0 + $1.quantity }
        let isFlashing = flashItemId == item.id
        let initial = String(item.name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()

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
                                LinearGradient(
                                    colors: [accentColor.opacity(0.18), accentColor.opacity(0.06)],
                                    startPoint: .topLeading,
                                    endPoint: .bottomTrailing
                                )
                                Text(initial.isEmpty ? "?" : initial)
                                    .font(.title.bold())
                                    .foregroundStyle(accentColor.opacity(0.65))
                            }
                        }
                    }
                    .frame(height: 92)
                    .frame(maxWidth: .infinity)
                    .clipped()

                    if qtyInCart > 0 {
                        Text("\(qtyInCart)")
                            .font(.caption.bold())
                            .monospacedDigit()
                            .foregroundStyle(.white)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(accentColor)
                            .clipShape(Capsule())
                            .padding(6)
                    }
                }

                VStack(alignment: .leading, spacing: 6) {
                    Text(item.name)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)

                    HStack {
                        let suffix = item.sortedVariants.isEmpty ? "" : "+"
                        Text("\(Formatters.formatMoney(item.displayStartingPrice, currency: currency))\(suffix)")
                            .font(.subheadline.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(accentColor)
                        Spacer()
                        Circle()
                            .fill(isFlashing ? accentColor : accentColor.opacity(0.12))
                            .frame(width: 28, height: 28)
                            .overlay(
                                Image(systemName: "plus")
                                    .font(.caption.bold())
                                    .foregroundStyle(isFlashing ? Color.white : accentColor)
                            )
                    }
                }
                .padding(.horizontal, 10)
                .padding(.bottom, 10)
            }
            .background(isFlashing ? accentColor.opacity(0.16) : DigiPalette.card(colorScheme))
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(qtyInCart > 0 ? accentColor.opacity(0.55) : DigiPalette.border(colorScheme), lineWidth: qtyInCart > 0 ? 1.5 : 1)
                    .allowsHitTesting(false)
            )
            .shadow(color: Color.black.opacity(colorScheme == .dark ? 0.35 : 0.05), radius: 8, y: 4)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(item.name), \(Formatters.formatMoney(item.displayStartingPrice, currency: currency))")
    }

    private func variantModalOverlay(for item: MenuItem) -> some View {
        let variants = item.sortedVariants
        return ZStack {
            Color.black.opacity(0.55)
                .ignoresSafeArea()
                .onTapGesture {
                    pendingVariantItem = nil
                }

            VStack(alignment: .leading, spacing: 14) {
                Text("Select Variant for \(item.name)")
                    .font(.headline.bold())
                    .foregroundStyle(.primary)

                VStack(spacing: 8) {
                    ForEach(variants) { variant in
                        let selected = selectedVariantId == variant.id
                        Button {
                            selectedVariantId = variant.id
                            HapticService.selection()
                        } label: {
                            HStack {
                                Text(variant.name)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(.primary)
                                Spacer()
                                Text(Formatters.formatMoney(variant.price, currency: currency))
                                    .font(.subheadline.bold())
                                    .monospacedDigit()
                                    .foregroundStyle(selected ? accentColor : .secondary)
                            }
                            .padding(.horizontal, 14)
                            .frame(minHeight: 46)
                            .background(selected ? accentColor.opacity(0.14) : DigiPalette.mutedSurface(colorScheme))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .stroke(selected ? accentColor : DigiPalette.border(colorScheme), lineWidth: selected ? 1.5 : 1)
                                    .allowsHitTesting(false)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }

                HStack(spacing: 10) {
                    Button("Cancel") {
                        pendingVariantItem = nil
                    }
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 46)
                    .background(DigiPalette.mutedSurface(colorScheme))
                    .foregroundStyle(.primary)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                    Button("Add to Order") {
                        if let picked = variants.first(where: { $0.id == selectedVariantId }) ?? variants.first {
                            addToCart(item: item, variant: picked)
                        }
                        pendingVariantItem = nil
                    }
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 46)
                    .background(accentColor)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
            .padding(AppSpacing.md)
            .background(DigiPalette.popover(colorScheme))
            .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                    .allowsHitTesting(false)
            )
            .shadow(color: .black.opacity(0.45), radius: 24, y: 12)
            .frame(maxWidth: 380)
            .padding(.horizontal, AppSpacing.md)
        }
    }

    private var cartListView: some View {
        ScrollView {
            if cart.isEmpty {
                VStack(spacing: 10) {
                    Image(systemName: "cart")
                        .font(.system(size: 32))
                        .foregroundStyle(accentColor.opacity(0.5))
                    Text("No items yet")
                        .font(.subheadline.weight(.semibold))
                    Text("Tap dishes on the menu to add them to this bill.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 48)
                .padding(.horizontal, AppSpacing.md)
            } else {
                LazyVStack(spacing: 8) {
                    ForEach(cart) { item in
                        HStack(spacing: 10) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text("\(item.itemName)\(item.variantName.map { " (\($0))" } ?? "")")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(.primary)
                                    .fixedSize(horizontal: false, vertical: true)
                                Text("\(Formatters.formatMoney(item.unitPrice, currency: currency)) × \(item.quantity) = \(Formatters.formatMoney(item.totalPrice, currency: currency))")
                                    .font(.caption)
                                    .monospacedDigit()
                                    .foregroundStyle(.secondary)
                            }

                            Spacer(minLength: 6)

                            HStack(spacing: 4) {
                                Button {
                                    adjustQty(for: item.id, delta: -1)
                                } label: {
                                    Image(systemName: "minus")
                                        .font(.caption.bold())
                                        .frame(width: 32, height: 32)
                                        .background(DigiPalette.card(colorScheme))
                                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                }
                                .foregroundStyle(.primary)

                                Text("\(item.quantity)")
                                    .font(.subheadline.bold())
                                    .monospacedDigit()
                                    .frame(minWidth: 22)

                                Button {
                                    adjustQty(for: item.id, delta: 1)
                                } label: {
                                    Image(systemName: "plus")
                                        .font(.caption.bold())
                                        .frame(width: 32, height: 32)
                                        .background(DigiPalette.card(colorScheme))
                                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                }
                                .foregroundStyle(accentColor)

                                Button {
                                    adjustQty(for: item.id, delta: -item.quantity)
                                } label: {
                                    Image(systemName: "trash")
                                        .font(.caption.bold())
                                        .frame(width: 32, height: 32)
                                        .background(Color.red.opacity(0.12))
                                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                                }
                                .foregroundStyle(.red)
                                .accessibilityLabel("Remove \(item.itemName)")
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal, 12)
                        .padding(.vertical, 10)
                        .background(DigiPalette.mutedSurface(colorScheme))
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                                .allowsHitTesting(false)
                        )
                    }
                }
                .padding(12)
            }
        }
        .scrollIndicators(.hidden)
    }

    private var checkoutFooter: some View {
        VStack(spacing: 10) {
            HStack {
                HStack(spacing: 4) {
                    Text("Subtotal (")
                    CountingIntText(target: totalItemCount, suffix: " items)", countFromZeroOnAppear: false, changeDuration: 0.25)
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
                Spacer()
                CountingMoneyText(target: totals.subtotal, currency: currency, countFromZeroOnAppear: false, changeDuration: 0.30)
                    .font(.headline.bold())
            }
            Button {
                step = 2
            } label: {
                Text("Next: Payment →")
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(cart.isEmpty ? Color.secondary.opacity(0.3) : accentColor)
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
                    CountingIntText(
                        target: totalItemCount,
                        suffix: totalItemCount == 1 ? " item" : " items",
                        countFromZeroOnAppear: false,
                        changeDuration: 0.25
                    )
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    HStack(spacing: 4) {
                        CountingMoneyText(target: totals.totalAmount, currency: currency, countFromZeroOnAppear: false, changeDuration: 0.30)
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
                    .background(accentColor)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
        .padding(.horizontal, AppSpacing.md)
        .padding(.vertical, 10)
        .background(.ultraThinMaterial)
        .background(DigiPalette.popover(colorScheme))
        .overlay(alignment: .top) {
            Divider()
        }
    }

    private func handleMenuTap(_ item: MenuItem) {
        let variants = item.sortedVariants
        if variants.isEmpty {
            addToCart(item: item, variant: nil)
        } else {
            selectedVariantId = variants.first?.id ?? ""
            pendingVariantItem = item
            HapticService.selection()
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
