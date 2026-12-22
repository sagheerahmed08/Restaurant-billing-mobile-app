import SwiftUI

struct MenuListView: View {
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore

    @State private var searchQuery = ""
    @State private var selectedCategory = "All"
    @State private var availabilityFilter: AvailabilityFilter = .all
    @State private var editingItem: MenuItem?
    @State private var showForm = false
    @State private var errorMessage: String?

    enum AvailabilityFilter: String, CaseIterable, Identifiable {
        case all = "All"
        case active = "Active"
        case inactive = "Inactive"
        var id: String { rawValue }
    }

    private var currency: CurrencyConfig { settingsStore.settings.currency }

    private var categoryNames: [String] {
        var names = ["All"] + posStore.categories.map(\.name)
        let known = Set(posStore.categories.map(\.name))
        if posStore.menuItems.contains(where: { !known.contains($0.category) }) {
            names.append("Other")
        }
        return names
    }

    private var filteredItems: [MenuItem] {
        let known = Set(posStore.categories.map(\.name))
        return posStore.menuItems.filter { item in
            let matchCat: Bool = {
                if selectedCategory == "All" { return true }
                if selectedCategory == "Other" { return !known.contains(item.category) }
                return item.category == selectedCategory
            }()
            let matchAvail: Bool = {
                switch availabilityFilter {
                case .all: return true
                case .active: return item.isAvailable
                case .inactive: return !item.isAvailable
                }
            }()
            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
            let matchQuery = q.isEmpty || item.name.localizedCaseInsensitiveContains(q) || item.category.localizedCaseInsensitiveContains(q)
            return matchCat && matchAvail && matchQuery
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(categoryNames, id: \.self) { cat in
                            Button(cat) {
                                selectedCategory = cat
                                HapticService.selection()
                            }
                            .font(.caption.weight(selectedCategory == cat ? .semibold : .regular))
                            .padding(.horizontal, 12)
                            .frame(minHeight: 34)
                            .background(selectedCategory == cat ? Color.accentColor : Color(.secondarySystemGroupedBackground))
                            .foregroundStyle(selectedCategory == cat ? .white : .primary)
                            .clipShape(Capsule())
                        }
                    }
                    .padding(.horizontal, AppSpacing.md)
                    .padding(.top, 8)
                }

                Picker("Availability", selection: $availabilityFilter) {
                    ForEach(AvailabilityFilter.allCases) { f in
                        Text(f.rawValue).tag(f)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, AppSpacing.md)
                .padding(.vertical, 8)

                List {
                    if filteredItems.isEmpty {
                        ContentUnavailableView(
                            "No Menu Items",
                            systemImage: "menucard",
                            description: Text("Add dishes or adjust your search and category filters.")
                        )
                    } else {
                        ForEach(filteredItems) { item in
                            menuRow(item)
                                .swipeActions(edge: .trailing) {
                                    Button("Delete", role: .destructive) {
                                        Task { await deleteItem(item) }
                                    }
                                    Button("Edit") {
                                        editingItem = item
                                        showForm = true
                                    }
                                    .tint(.blue)
                                }
                                .swipeActions(edge: .leading) {
                                    Button(item.isAvailable ? "Deactivate" : "Activate") {
                                        Task { await toggleAvailability(item) }
                                    }
                                    .tint(item.isAvailable ? .orange : .green)
                                }
                        }
                    }

                    Section {
                        PoweredByWatermark()
                            .listRowBackground(Color.clear)
                    }
                }
                .listStyle(.insetGrouped)
                .refreshable {
                    await posStore.fetchMenu()
                }
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Menu")
            .navigationBarTitleDisplayMode(.large)
            .searchable(text: $searchQuery, prompt: "Search dishes...")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        editingItem = nil
                        showForm = true
                    } label: {
                        Image(systemName: "plus")
                            .frame(minWidth: 44, minHeight: 44)
                    }
                    .accessibilityLabel("Add menu item")
                }
            }
            .sheet(isPresented: $showForm) {
                MenuItemFormSheet(editingItem: editingItem)
            }
            .alert("Menu Error", isPresented: Binding(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(errorMessage ?? "")
            }
        }
    }

    private func menuRow(_ item: MenuItem) -> some View {
        Button {
            editingItem = item
            showForm = true
        } label: {
            HStack(spacing: 12) {
                AsyncImage(url: URL(string: item.imageUrl ?? "")) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().aspectRatio(contentMode: .fill)
                    default:
                        ZStack {
                            Color(.tertiarySystemGroupedBackground)
                            Image(systemName: "photo")
                                .foregroundStyle(.secondary)
                        }
                    }
                }
                .frame(width: 52, height: 52)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(item.name)
                            .font(.headline)
                            .foregroundStyle(.primary)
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
                }

                Spacer()

                Text(Formatters.formatMoney(item.displayStartingPrice, currency: currency) + (item.sortedVariants.isEmpty ? "" : "+"))
                    .font(.subheadline.bold())
                    .foregroundStyle(.primary)
            }
            .padding(.vertical, 2)
        }
        .buttonStyle(.plain)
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
