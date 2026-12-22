import SwiftUI

enum MainTab: String, Hashable {
    case dashboard
    case dineIn
    case takeaway
    case menu
    case settings

    var title: String {
        switch self {
        case .dashboard: return "Dashboard"
        case .dineIn: return "Dine In"
        case .takeaway: return "Take Away"
        case .menu: return "Menu"
        case .settings: return "Settings"
        }
    }

    var systemImage: String {
        switch self {
        case .dashboard: return "square.grid.2x2"
        case .dineIn: return "fork.knife"
        case .takeaway: return "bag"
        case .menu: return "menucard"
        case .settings: return "gearshape"
        }
    }

    var selectedSystemImage: String {
        switch self {
        case .dashboard: return "square.grid.2x2.fill"
        case .dineIn: return "fork.knife"
        case .takeaway: return "bag.fill"
        case .menu: return "menucard.fill"
        case .settings: return "gearshape.fill"
        }
    }
}

struct MainTabView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(POSStore.self) private var posStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.verticalSizeClass) private var vSizeClass
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @SceneStorage("selectedMainTab") private var selectedTab: MainTab = .dashboard
    @Namespace private var navNamespace

    private var useSideRail: Bool {
        sizeClass == .regular || vSizeClass == .compact
    }

    private var accentColor: Color {
        settingsStore.settings.theme.color(for: colorScheme)
    }

    private var visibleTabs: [MainTab] {
        var tabs: [MainTab] = [.dashboard, .dineIn, .takeaway]
        if authStore.can(.menuManage) { tabs.append(.menu) }
        if authStore.can(.settingsAccess) { tabs.append(.settings) }
        return tabs
    }

    private func badgeCount(for tab: MainTab) -> Int {
        switch tab {
        case .dineIn: return posStore.openDineInOrdersCount
        case .takeaway: return posStore.openTakeawayOrdersCount
        default: return 0
        }
    }

    var body: some View {
        ZStack {
            DigiDineCanvasBackground(accent: accentColor)

            if useSideRail {
                tabContent
                    .safeAreaInset(edge: .leading, spacing: 0) {
                        sideFloatingRail
                            .padding(.leading, 12)
                            .padding(.vertical, 10)
                    }
            } else {
                tabContent
                    .safeAreaInset(edge: .bottom, spacing: 0) {
                        bottomFloatingPill
                            .padding(.horizontal, 16)
                            .padding(.top, 4)
                            .padding(.bottom, 6)
                    }
            }
        }
        .onChange(of: selectedTab) { _, _ in
            authStore.recordUserActivity()
            HapticService.selection()
        }
    }

    private var tabContent: some View {
        Group {
            switch selectedTab {
            case .dashboard:
                DashboardView(selectedTab: $selectedTab)
            case .dineIn:
                OrderChannelRootView(orderType: .dineIn)
            case .takeaway:
                OrderChannelRootView(orderType: .takeaway)
            case .menu:
                if authStore.can(.menuManage) {
                    MenuListView()
                } else {
                    DashboardView(selectedTab: $selectedTab)
                }
            case .settings:
                if authStore.can(.settingsAccess) {
                    SettingsHomeView()
                } else {
                    DashboardView(selectedTab: $selectedTab)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var bottomFloatingPill: some View {
        HStack(spacing: 4) {
            ForEach(visibleTabs, id: \.self) { tab in
                navButton(for: tab, isVertical: false)
            }
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 6)
        .frame(maxWidth: 460)
        .background {
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .fill(.ultraThinMaterial)
                .overlay(
                    RoundedRectangle(cornerRadius: 28, style: .continuous)
                        .fill(DigiPalette.popover(colorScheme))
                )
                .overlay(alignment: .top) {
                    LinearGradient(
                        colors: [.clear, DigiPalette.glassSheen(colorScheme), .clear],
                        startPoint: .leading,
                        endPoint: .trailing
                    )
                    .frame(height: 1)
                    .padding(.horizontal, 22)
                }
                .overlay(
                    RoundedRectangle(cornerRadius: 28, style: .continuous)
                        .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                )
                .allowsHitTesting(false)
        }
        .shadow(
            color: colorScheme == .dark
                ? Color.black.opacity(0.60)
                : Color(red: 0.14, green: 0.22, blue: 0.36).opacity(0.18),
            radius: 18,
            y: 8
        )
    }

    private var sideFloatingRail: some View {
        ScrollView(.vertical, showsIndicators: false) {
            VStack(spacing: 6) {
                ForEach(visibleTabs, id: \.self) { tab in
                    navButton(for: tab, isVertical: true)
                }
            }
            .padding(.horizontal, 6)
            .padding(.vertical, 8)
        }
        .frame(width: 76)
        .fixedSize(horizontal: false, vertical: true)
        .background {
            RoundedRectangle(cornerRadius: 28, style: .continuous)
                .fill(.ultraThinMaterial)
                .overlay(
                    RoundedRectangle(cornerRadius: 28, style: .continuous)
                        .fill(DigiPalette.popover(colorScheme))
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 28, style: .continuous)
                        .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                )
                .allowsHitTesting(false)
        }
        .shadow(
            color: colorScheme == .dark
                ? Color.black.opacity(0.60)
                : Color(red: 0.14, green: 0.22, blue: 0.36).opacity(0.18),
            radius: 18,
            y: 8
        )
    }

    private func navButton(for tab: MainTab, isVertical: Bool) -> some View {
        let active = selectedTab == tab
        let badge = badgeCount(for: tab)

        return Button {
            withAnimation(reduceMotion ? nil : .spring(response: 0.32, dampingFraction: 0.78)) {
                selectedTab = tab
            }
        } label: {
            VStack(spacing: 3) {
                ZStack(alignment: .topTrailing) {
                    Image(systemName: active ? tab.selectedSystemImage : tab.systemImage)
                        .font(.system(size: 18, weight: active ? .semibold : .medium))
                        .frame(width: 24, height: 22)

                    if badge > 0 {
                        Text("\(min(badge, 99))")
                            .font(.system(size: 9, weight: .bold))
                            .monospacedDigit()
                            .foregroundStyle(.white)
                            .padding(.horizontal, 4)
                            .padding(.vertical, 1)
                            .background(accentColor)
                            .clipShape(Capsule())
                            .offset(x: 9, y: -4)
                    }
                }

                Text(tab.title)
                    .font(.system(size: 10, weight: active ? .semibold : .medium))
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            .foregroundStyle(active ? accentColor : .secondary)
            .frame(maxWidth: .infinity)
            .frame(minHeight: isVertical ? (vSizeClass == .compact ? 44 : 54) : 50)
            .background {
                if active {
                    RoundedRectangle(cornerRadius: 20, style: .continuous)
                        .fill(accentColor.opacity(0.15))
                        .overlay(
                            RoundedRectangle(cornerRadius: 20, style: .continuous)
                                .stroke(accentColor.opacity(0.28), lineWidth: 1)
                        )
                        .matchedGeometryEffect(id: "floatingNavHighlight", in: navNamespace)
                        .allowsHitTesting(false)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(badge > 0 ? "\(tab.title), \(badge) active" : tab.title)
        .accessibilityAddTraits(active ? .isSelected : [])
    }
}
