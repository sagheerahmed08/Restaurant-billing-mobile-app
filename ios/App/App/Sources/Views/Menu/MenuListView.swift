import SwiftUI

struct MenuListView: View {
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme

    enum FormSheetMode: Identifiable {
        case add
        case edit(MenuItem)
        var id: String {
            switch self {
            case .add: return "add"
            case .edit(let item): return item.id
            }
        }
        var item: MenuItem? {
            if case .edit(let item) = self { return item }
            return nil
        }
    }

    @State private var searchQuery = ""
    @State private var selectedCategory = "All"
    @State private var availabilityFilter: AvailabilityFilter = .all
    @State private var formMode: FormSheetMode?
    @State private var errorMessage: String?

    enum AvailabilityFilter: String, CaseIterable, Identifiable {
        case all = "All"
        case active = "Active"
        case inactive = "Inactive"
        var id: String { rawValue }
    }

    private var currency: CurrencyConfig { settingsStore.settings.currency }
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    private var categoryNames: [String] {
        var names = ["All"] + posStore.categories.map(\.name)
        let known = Set(posStore.categories.map(\.name))
        if posStore.menuItems.contains(where: { !known.contains($0.category) }) {
            names.append("Other")
        }
        return names
    }

    private var scopedByAvailability: [MenuItem] {
        posStore.menuItems.filter { item in
            switch availabilityFilter {
            case .all: return true
            case .active: return item.isAvailable
            case .inactive: return !item.isAvailable
            }
        }
    }

    private var filteredItems: [MenuItem] {
        let known = Set(posStore.categories.map(\.name))
        return scopedByAvailability.filter { item in
            let matchCat: Bool = {
                if selectedCategory == "All" { return true }
                if selectedCategory == "Other" { return !known.contains(item.category) }
                return item.category == selectedCategory
            }()
            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
            let matchQuery = q.isEmpty || item.name.localizedCaseInsensitiveContains(q) || item.category.localizedCaseInsensitiveContains(q)
            return matchCat && matchQuery
        }
    }

    var body: some View {
        NavigationStack {
            GeometryReader { geo in
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                    // Header matching Menu.jsx
                    HStack(alignment: .top, spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Menu")
                                .font(.system(size: 28, weight: .bold))
                                .tracking(-0.4)
                            Text("Manage your menu items")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Button {
                            formMode = .add
                        } label: {
                            Label("Add Item", systemImage: "plus")
                                .font(.subheadline.weight(.semibold))
                                .padding(.horizontal, 14)
                                .frame(minHeight: 40)
                                .background(accentColor)
                                .foregroundStyle(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }
                    .padding(.horizontal, AppSpacing.md)

                    // Search Bar
                    HStack(spacing: 10) {
                        Image(systemName: "magnifyingglass")
                            .foregroundStyle(.secondary)
                        TextField("Search menu items...", text: $searchQuery)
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
                                ? scopedByAvailability.count
                                : scopedByAvailability.filter { cat == "Other" ? !known.contains($0.category) : $0.category == cat }.count
                            return DigiPillOption(value: cat, label: cat, count: count)
                        },
                        selection: $selectedCategory
                    )

                    DigiFilterPills(
                        options: AvailabilityFilter.allCases.map { DigiPillOption(value: $0, label: $0.rawValue) },
                        selection: $availabilityFilter,
                        compact: true
                    )

                    if filteredItems.isEmpty {
                        VStack(spacing: 12) {
                            Image(systemName: "fork.knife")
                                .font(.system(size: 34))
                                .foregroundStyle(accentColor.opacity(0.55))
                            Text("No Menu Items")
                                .font(.headline)
                            Text("Add dishes or adjust your search and category filters.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 32)
                        .cardSurface(padding: AppSpacing.lg, cornerRadius: 20)
                        .padding(.horizontal, AppSpacing.md)
                    } else {
                        let cols = sizeClass == .regular
                            ? [GridItem(.adaptive(minimum: 340, maximum: 520), spacing: 12)]
                            : [GridItem(.flexible(), spacing: 10)]
                        LazyVGrid(columns: cols, spacing: 10) {
                            ForEach(filteredItems) { item in
                                menuCard(item)
                            }
                        }
                        .padding(.horizontal, AppSpacing.md)
                    }

                    Spacer(minLength: 0)

                    PoweredByWatermark()
                        .padding(.bottom, AppSpacing.sm)
                }
                .padding(.top, 12)
                .frame(minHeight: geo.size.height)
            }
            .scrollIndicators(.hidden)
            }
            .digiScreenBackground(accent: accentColor)
            .toolbar(.hidden, for: .navigationBar)
            .refreshable {
                await posStore.fetchMenu()
            }
            .sheet(item: $formMode) { mode in
                MenuItemFormSheet(editingItem: mode.item)
            }
            .alert("Menu Error", isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(errorMessage ?? "")
            }
        }
    }

    private func menuCard(_ item: MenuItem) -> some View {
        let initial = String(item.name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(1)).uppercased()
        return HStack(spacing: 12) {
            AsyncImage(url: URL(string: item.imageUrl ?? "")) { phase in
                switch phase {
                case .success(let image):
                    image.resizable().aspectRatio(contentMode: .fill)
                default:
                    ZStack {
                        LinearGradient(
                            colors: [accentColor.opacity(0.18), accentColor.opacity(0.06)],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                        Text(initial.isEmpty ? "?" : initial)
                            .font(.headline.bold())
                            .foregroundStyle(accentColor)
                    }
                }
            }
            .frame(width: 54, height: 54)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(item.name)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    if !item.isAvailable {
                        Text("Inactive")
                            .font(.caption2.bold())
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color.red.opacity(0.15))
                            .foregroundStyle(.red)
                            .clipShape(Capsule())
                    }
                }
                Text("\(item.category)\(item.sortedVariants.isEmpty ? "" : " · \(item.sortedVariants.count) variants")")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }

            Spacer()

            Text(Formatters.formatMoney(item.displayStartingPrice, currency: currency) + (item.sortedVariants.isEmpty ? "" : "+"))
                .font(.subheadline.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(accentColor)

            Menu {
                Button {
                    formMode = .edit(item)
                } label: {
                    Label("Edit Item", systemImage: "pencil")
                }

                Button {
                    Task { await toggleAvailability(item) }
                } label: {
                    Label(item.isAvailable ? "Mark Unavailable" : "Mark Available", systemImage: item.isAvailable ? "eye.slash" : "eye")
                }

                Divider()

                Button(role: .destructive) {
                    Task { await deleteItem(item) }
                } label: {
                    Label("Delete Item", systemImage: "trash")
                }
            } label: {
                Image(systemName: "ellipsis")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(.secondary)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel("More actions for \(item.name)")
        }
        .cardSurface(padding: 12, cornerRadius: 18)
        .onTapGesture {
            formMode = .edit(item)
        }
    }

    private func toggleAvailability(_ item: MenuItem) async {
        do {
            try await posStore.toggleMenuItemAvailability(item)
            HapticService.selection()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func deleteItem(_ item: MenuItem) async {
        do {
            try await posStore.deleteMenuItem(item)
            HapticService.notification(.warning)
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

struct MenuItemFormSheet: View {
    let editingItem: MenuItem?

    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.dismiss) private var dismiss

    @State private var name = ""
    @State private var category = ""
    @State private var priceText = ""
    @State private var descriptionText = ""
    @State private var imageUrl = ""
    @State private var isAvailable = true
    @State private var variants: [(id: UUID, name: String, priceText: String)] = []
    @State private var newCategoryName = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Dish Details") {
                    TextField("Item name", text: $name)
                    TextField("Base price (\(settingsStore.settings.currency.symbol))", text: $priceText)
                        .keyboardType(.decimalPad)
                    Toggle("Available for Ordering", isOn: $isAvailable)
                }

                Section("Category") {
                    Picker("Category", selection: $category) {
                        ForEach(posStore.categories) { cat in
                            Text(cat.name).tag(cat.name)
                        }
                        if !category.isEmpty && !posStore.categories.contains(where: { $0.name == category }) {
                            Text(category).tag(category)
                        }
                    }

                    HStack {
                        TextField("New category name", text: $newCategoryName)
                        Button("Add") {
                            Task { await createCategory() }
                        }
                        .disabled(newCategoryName.trimmingCharacters(in: .whitespaces).isEmpty)
                    }

                    if !category.isEmpty && posStore.categories.contains(where: { $0.name == category }) {
                        Button("Delete Category '\(category)'", role: .destructive) {
                            Task { await removeCategory(category) }
                        }
                    }
                }

                Section("Portions / Variants (Optional)") {
                    ForEach($variants, id: \.id) { $v in
                        HStack {
                            TextField("Variant (e.g. Half)", text: $v.name)
                            TextField("Price", text: $v.priceText)
                                .keyboardType(.decimalPad)
                                .multilineTextAlignment(.trailing)
                                .frame(width: 90)
                        }
                    }
                    .onDelete { idx in
                        variants.remove(atOffsets: idx)
                    }

                    Button {
                        variants.append((UUID(), "", ""))
                    } label: {
                        Label("Add Variant", systemImage: "plus.circle")
                    }
                }

                Section("Description & Photo") {
                    TextField("Description (optional)", text: $descriptionText, axis: .vertical)
                        .lineLimit(2...4)
                    TextField("Image URL (https://...)", text: $imageUrl)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }

                if let errorMessage {
                    Section {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle(editingItem == nil ? "Add Menu Item" : "Edit Menu Item")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        Task { await save() }
                    }
                    .disabled(isSaving)
                }
            }
            .onAppear {
                if let item = editingItem {
                    name = item.name
                    category = item.category
                    priceText = item.price > 0 ? String(format: "%.2f", item.price) : ""
                    descriptionText = item.description ?? ""
                    imageUrl = item.imageUrl ?? ""
                    isAvailable = item.isAvailable
                    variants = item.sortedVariants.map { (UUID(), $0.name, String(format: "%.2f", $0.price)) }
                } else {
                    category = posStore.categories.first?.name ?? ""
                }
            }
        }
    }

    private func createCategory() async {
        let trimmed = newCategoryName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        do {
            try await posStore.addCategory(name: trimmed)
            category = trimmed
            newCategoryName = ""
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func removeCategory(_ cat: String) async {
        do {
            try await posStore.deleteCategory(name: cat)
            category = posStore.categories.first?.name ?? ""
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func save() async {
        let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanName.isEmpty else {
            errorMessage = "Enter a dish name."
            return
        }
        guard !category.isEmpty else {
            errorMessage = "Select or add a category."
            return
        }
        let parsedVariants = variants.compactMap { v -> (name: String, price: Double)? in
            let vn = v.name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !vn.isEmpty, let vp = Double(v.priceText) else { return nil }
            return (vn, vp)
        }
        let basePrice = Double(priceText) ?? 0
        if basePrice <= 0 && parsedVariants.isEmpty {
            errorMessage = "Enter a base price or at least one variant with a price."
            return
        }

        isSaving = true
        errorMessage = nil
        defer { isSaving = false }
        do {
            try await posStore.saveMenuItem(
                editingId: editingItem?.id,
                name: cleanName,
                category: category,
                price: basePrice,
                description: descriptionText,
                imageUrl: imageUrl,
                isAvailable: isAvailable,
                variants: parsedVariants
            )
            HapticService.notification(.success)
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }
}
