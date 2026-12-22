import SwiftUI

enum MainTab: String, Hashable {
    case dashboard
    case dineIn
    case takeaway
    case menu
    case settings
}

struct MainTabView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(POSStore.self) private var posStore
    @SceneStorage("selectedMainTab") private var selectedTab: MainTab = .dashboard

    var body: some View {
        TabView(selection: $selectedTab) {
            DashboardView(selectedTab: $selectedTab)
                .tabItem {
                    Label("Dashboard", systemImage: "square.grid.2x2")
                }
                .tag(MainTab.dashboard)

            OrderChannelRootView(orderType: .dineIn)
                .tabItem {
                    Label("Dine In", systemImage: "fork.knife")
                }
                .badge(posStore.openDineInOrdersCount)
                .tag(MainTab.dineIn)

            OrderChannelRootView(orderType: .takeaway)
                .tabItem {
                    Label("Take Away", systemImage: "bag")
                }
                .badge(posStore.openTakeawayOrdersCount)
                .tag(MainTab.takeaway)

            if authStore.can(.menuManage) {
                MenuListView()
                    .tabItem {
                        Label("Menu", systemImage: "menucard")
                    }
                    .tag(MainTab.menu)
            }

            if authStore.can(.settingsAccess) {
                SettingsHomeView()
                    .tabItem {
                        Label("Settings", systemImage: "gearshape")
                    }
                    .tag(MainTab.settings)
            }
        }
        .onChange(of: selectedTab) { _, _ in
            authStore.recordUserActivity()
            HapticService.selection()
        }
    }
}
