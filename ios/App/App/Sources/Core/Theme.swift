import SwiftUI

enum AppAccentTheme: String, CaseIterable, Codable, Identifiable {
    case `default` = "default"
    case green = "green"
    case purple = "purple"
    case orange = "orange"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .default: return "Ocean Blue"
        case .green: return "Emerald"
        case .purple: return "Royal Purple"
        case .orange: return "Warm Amber"
        }
    }

    var color: Color {
        switch self {
        case .default: return Color(red: 0.145, green: 0.388, blue: 0.922) // #2563EB
        case .green: return Color(red: 0.063, green: 0.725, blue: 0.506)   // #10B981
        case .purple: return Color(red: 0.545, green: 0.361, blue: 0.965)  // #8B5CF6
        case .orange: return Color(red: 0.961, green: 0.620, blue: 0.043)  // #F59E0B
        }
    }
}

enum AppSpacing {
    static let xs: CGFloat = 4
    static let sm: CGFloat = 8
    static let md: CGFloat = 16
    static let lg: CGFloat = 24
    static let xl: CGFloat = 32
    static let minTouchTarget: CGFloat = 44
}

struct MinTouchTargetModifier: ViewModifier {
    func body(content: Content) -> some View {
        content
            .frame(minWidth: AppSpacing.minTouchTarget, minHeight: AppSpacing.minTouchTarget)
    }
}

struct CardSurfaceModifier: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(AppSpacing.md)
            .background(Color(.secondarySystemGroupedBackground))
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

extension View {
    func minTouchTarget() -> some View {
        modifier(MinTouchTargetModifier())
    }

    func cardSurface() -> some View {
        modifier(CardSurfaceModifier())
    }
}

struct PoweredByWatermark: View {
    var versionText: String? = nil

    var body: some View {
        Text(versionText.map { "Powered by Digitize · v\($0)" } ?? "Powered by Digitize")
            .font(.caption2)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .accessibilityLabel(versionText.map { "Powered by Digitize, version \($0)" } ?? "Powered by Digitize")
    }
}

struct InitialsAvatar: View {
    let name: String
    var color: Color = .accentColor
    var size: CGFloat = 42

    private var initials: String {
        let parts = name
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .split(separator: " ")
        if parts.count >= 2 {
            return String(parts[0].prefix(1) + parts[1].prefix(1)).uppercased()
        }
        return String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2)).uppercased().ifEmpty("?")
    }

    var body: some View {
        Text(initials)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(color)
            .frame(width: size, height: size)
            .background(color.opacity(0.14))
            .clipShape(Circle())
            .accessibilityHidden(true)
    }
}

private extension String {
    func ifEmpty(_ fallback: String) -> String {
        isEmpty ? fallback : self
    }
}
