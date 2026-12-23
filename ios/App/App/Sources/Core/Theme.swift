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
        color(for: .light)
    }

    func color(for scheme: ColorScheme) -> Color {
        switch (self, scheme) {
        case (.default, .dark):
            return Color(red: 0.275, green: 0.545, blue: 0.980) // hsl(217.2 91.2% 62%)
        case (.default, _):
            return Color(red: 0.145, green: 0.388, blue: 0.922) // hsl(221.2 83.2% 53.3%)
        case (.green, .dark):
            return Color(red: 0.153, green: 0.808, blue: 0.412) // hsl(145 68% 48%)
        case (.green, _):
            return Color(red: 0.133, green: 0.773, blue: 0.369) // hsl(142.1 70.6% 45.3%)
        case (.purple, .dark):
            return Color(red: 0.608, green: 0.396, blue: 0.941) // hsl(264 82% 66%)
        case (.purple, _):
            return Color(red: 0.486, green: 0.227, blue: 0.929) // hsl(262.1 83.3% 57.8%)
        case (.orange, .dark):
            return Color(red: 0.961, green: 0.537, blue: 0.200) // hsl(26 92% 58%)
        case (.orange, _):
            return Color(red: 0.976, green: 0.451, blue: 0.086) // hsl(24.6 95% 53.1%)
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
    static let floatingBarClearance: CGFloat = 86
}

enum DigiPalette {
    static func canvas(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color(red: 0.047, green: 0.063, blue: 0.102) // hsl(222 30% 7%)
            : Color(red: 0.957, green: 0.969, blue: 0.988) // hsl(213 33% 97%)
    }

    static func card(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color(red: 0.086, green: 0.106, blue: 0.157).opacity(0.92) // hsl(222 25% 11.5% / 0.92)
            : Color.white.opacity(0.92)
    }

    static func popover(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color(red: 0.098, green: 0.122, blue: 0.176).opacity(0.90) // hsl(222 27% 13.5% / 0.90)
            : Color.white.opacity(0.88)
    }

    static func border(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color(red: 0.176, green: 0.208, blue: 0.271) // hsl(220 20% 22%)
            : Color(red: 0.843, green: 0.878, blue: 0.925) // hsl(214 32% 88%)
    }

    static func mutedSurface(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color(red: 0.125, green: 0.153, blue: 0.204) // hsl(221 22% 16%)
            : Color(red: 0.937, green: 0.953, blue: 0.976) // hsl(210 40% 96.1%)
    }

    static func glassSheen(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color.white.opacity(0.10) : Color.white.opacity(0.75)
    }
}

struct DigiDineCanvasBackground: View {
    @Environment(\.colorScheme) private var colorScheme
    var accent: Color = .accentColor

    var body: some View {
        ZStack {
            DigiPalette.canvas(colorScheme)

            RadialGradient(
                colors: [
                    accent.opacity(colorScheme == .dark ? 0.14 : 0.08),
                    .clear
                ],
                center: UnitPoint(x: 0.12, y: -0.05),
                startRadius: 10,
                endRadius: 420
            )

            RadialGradient(
                colors: [
                    Color(red: 0.545, green: 0.361, blue: 0.965).opacity(colorScheme == .dark ? 0.10 : 0.06),
                    .clear
                ],
                center: UnitPoint(x: 1.05, y: 0.12),
                startRadius: 10,
                endRadius: 380
            )
        }
        .ignoresSafeArea()
    }
}

struct MinTouchTargetModifier: ViewModifier {
    func body(content: Content) -> some View {
        content
            .frame(minWidth: AppSpacing.minTouchTarget, minHeight: AppSpacing.minTouchTarget)
    }
}

struct CardSurfaceModifier: ViewModifier {
    @Environment(\.colorScheme) private var colorScheme
    var padding: CGFloat = AppSpacing.md
    var cornerRadius: CGFloat = 20

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .background(DigiPalette.card(colorScheme))
            .overlay(alignment: .top) {
                LinearGradient(
                    colors: [.clear, DigiPalette.glassSheen(colorScheme), .clear],
                    startPoint: .leading,
                    endPoint: .trailing
                )
                .frame(height: 1)
                .padding(.horizontal, 14)
                .allowsHitTesting(false)
            }
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                    .allowsHitTesting(false)
            )
            .shadow(
                color: colorScheme == .dark
                    ? Color.black.opacity(0.45)
                    : Color(red: 0.12, green: 0.18, blue: 0.30).opacity(0.06),
                radius: colorScheme == .dark ? 16 : 12,
                x: 0,
                y: 6
            )
    }
}

extension View {
    func minTouchTarget() -> some View {
        modifier(MinTouchTargetModifier())
    }

    func cardSurface(padding: CGFloat = AppSpacing.md, cornerRadius: CGFloat = 20) -> some View {
        modifier(CardSurfaceModifier(padding: padding, cornerRadius: cornerRadius))
    }

    func digiScreenBackground(accent: Color = .accentColor) -> some View {
        background(DigiDineCanvasBackground(accent: accent))
    }
}

struct DigiPillOption<Value: Hashable>: Identifiable {
    let value: Value
    let label: String
    var count: Int? = nil
    var tint: Color? = nil
    var id: Value { value }
}

struct DigiFilterPills<Value: Hashable>: View {
    let options: [DigiPillOption<Value>]
    @Binding var selection: Value
    var compact: Bool = false

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var pillNamespace

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(options) { option in
                        let isSelected = selection == option.value
                        let fill = option.tint ?? Color.accentColor
                        Button {
                            withAnimation(reduceMotion ? nil : .spring(response: 0.32, dampingFraction: 0.78)) {
                                selection = option.value
                            }
                            HapticService.selection()
                        } label: {
                            HStack(spacing: 6) {
                                Text(option.label)
                                    .font((compact ? Font.caption : Font.subheadline).weight(isSelected ? .semibold : .medium))
                                if let count = option.count {
                                    Text("\(count)")
                                        .font(.caption2.weight(.bold))
                                        .monospacedDigit()
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 2)
                                        .background(isSelected ? Color.white.opacity(0.22) : DigiPalette.mutedSurface(colorScheme))
                                        .clipShape(Capsule())
                                }
                            }
                            .padding(.horizontal, compact ? 12 : 14)
                            .frame(minHeight: compact ? 40 : 44)
                            .foregroundStyle(isSelected ? Color.white : (option.tint ?? .primary.opacity(0.82)))
                            .background {
                                if isSelected {
                                    Capsule()
                                        .fill(fill)
                                        .matchedGeometryEffect(id: "activePill", in: pillNamespace)
                                        .shadow(color: fill.opacity(0.32), radius: 6, y: 2)
                                } else {
                                    Capsule()
                                        .fill(DigiPalette.card(colorScheme))
                                        .overlay(
                                            Capsule().stroke(DigiPalette.border(colorScheme), lineWidth: 1)
                                        )
                                }
                            }
                            .contentShape(Capsule())
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(isSelected ? .isSelected : [])
                        .id(option.value)
                    }
                }
                .padding(.horizontal, AppSpacing.md)
                .padding(.vertical, 4)
            }
            .onChange(of: selection) { _, newValue in
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.25)) {
                    proxy.scrollTo(newValue, anchor: .center)
                }
            }
        }
    }
}

struct DigiSkeletonBox: View {
    var height: CGFloat = 100
    var cornerRadius: CGFloat = 20

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pulse = false

    var body: some View {
        RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
            .fill(DigiPalette.mutedSurface(colorScheme))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(DigiPalette.border(colorScheme).opacity(0.6), lineWidth: 1)
            )
            .frame(height: height)
            .opacity(reduceMotion ? 0.65 : (pulse ? 0.45 : 0.85))
            .onAppear {
                guard !reduceMotion else { return }
                withAnimation(.easeInOut(duration: 1.0).repeatForever(autoreverses: true)) {
                    pulse = true
                }
            }
    }
}

struct PoweredByWatermark: View {
    var versionText: String? = nil

    var body: some View {
        Group {
            if let versionText {
                (Text("Powered by ") + Text("Digitize").fontWeight(.semibold) + Text(" · v\(versionText)"))
            } else {
                (Text("Powered by ") + Text("Digitize").fontWeight(.semibold))
            }
        }
        .font(.caption2.weight(.medium))
        .tracking(0.3)
        .foregroundStyle(.secondary.opacity(0.75))
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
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

struct TimelineCountingText: View {
    let target: Double
    var countFromZeroOnAppear: Bool = true
    var appearDuration: Double = 0.90
    var changeDuration: Double = 0.45
    let format: (Double) -> String

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var startValue: Double = 0
    @State private var endValue: Double = 0
    @State private var activeDuration: Double = 0.90
    @State private var animationStart: Date?
    @State private var isAnimating = false

    private func easedValue(at date: Date) -> Double {
        guard isAnimating, let start = animationStart, !reduceMotion, activeDuration > 0 else {
            return endValue
        }
        let elapsed = max(0, date.timeIntervalSince(start))
        let progress = min(1.0, elapsed / activeDuration)
        let eased = 1.0 - pow(1.0 - progress, 4)
        return progress >= 1.0 ? endValue : startValue + (endValue - startValue) * eased
    }

    var body: some View {
        TimelineView(.animation(paused: !isAnimating || reduceMotion)) { timeline in
            Text(format(reduceMotion ? target : easedValue(at: timeline.date)))
                .monospacedDigit()
        }
        .onAppear {
            if reduceMotion {
                startValue = target
                endValue = target
                isAnimating = false
                return
            }
            if countFromZeroOnAppear && target != 0 {
                startValue = 0
                endValue = target
                activeDuration = appearDuration
                animationStart = Date()
                isAnimating = true
            } else {
                startValue = target
                endValue = target
                isAnimating = false
            }
        }
        .onChange(of: target) { _, newValue in
            if reduceMotion {
                startValue = newValue
                endValue = newValue
                isAnimating = false
                return
            }
            let current = easedValue(at: Date())
            guard abs(current - newValue) > 0.0001 else {
                startValue = newValue
                endValue = newValue
                isAnimating = false
                return
            }
            startValue = current
            endValue = newValue
            activeDuration = changeDuration
            animationStart = Date()
            isAnimating = true
        }
        .task(id: animationStart) {
            guard isAnimating, activeDuration > 0 else { return }
            try? await Task.sleep(nanoseconds: UInt64((activeDuration + 0.06) * 1_000_000_000))
            if !Task.isCancelled {
                startValue = endValue
                isAnimating = false
            }
        }
    }
}

struct CountingMoneyText: View {
    let target: Double
    let currency: CurrencyConfig
    var prefix: String = ""
    var countFromZeroOnAppear: Bool = true
    var appearDuration: Double = 0.90
    var changeDuration: Double = 0.40

    var body: some View {
        TimelineCountingText(
            target: target,
            countFromZeroOnAppear: countFromZeroOnAppear,
            appearDuration: appearDuration,
            changeDuration: changeDuration
        ) { value in
            prefix + Formatters.formatMoney(value, currency: currency)
        }
    }
}

struct CountingIntText: View {
    let target: Int
    var prefix: String = ""
    var suffix: String = ""
    var countFromZeroOnAppear: Bool = true
    var appearDuration: Double = 0.75
    var changeDuration: Double = 0.35

    var body: some View {
        TimelineCountingText(
            target: Double(target),
            countFromZeroOnAppear: countFromZeroOnAppear,
            appearDuration: appearDuration,
            changeDuration: changeDuration
        ) { value in
            "\(prefix)\(Int(value.rounded()))\(suffix)"
        }
    }
}

private extension String {
    func ifEmpty(_ fallback: String) -> String {
        isEmpty ? fallback : self
    }
}
