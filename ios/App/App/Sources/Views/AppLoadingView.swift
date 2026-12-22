import SwiftUI

struct AppLoadingView: View {
    let isDarkMode: Bool
    var onFinished: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var fillProgress: CGFloat = 0

    var body: some View {
        ZStack {
            RadialGradient(
                colors: isDarkMode
                    ? [
                        Color(red: 0.086, green: 0.125, blue: 0.220),
                        Color(red: 0.047, green: 0.063, blue: 0.106)
                    ]
                    : [
                        Color(red: 0.949, green: 0.969, blue: 1.0),
                        Color(red: 0.863, green: 0.902, blue: 0.980),
                        Color(red: 0.788, green: 0.855, blue: 0.988)
                    ],
                center: .center,
                startRadius: 24,
                endRadius: 520
            )
            .ignoresSafeArea()

            VStack {
                Spacer()

                ZStack {
                    logoLayer(filled: false)
                    logoLayer(filled: true)
                        .mask(
                            GeometryReader { geo in
                                Rectangle()
                                    .frame(width: max(0, geo.size.width * fillProgress))
                                    .frame(maxWidth: .infinity, alignment: .leading)
                            }
                        )
                }
                .frame(maxWidth: 260, maxHeight: 88)
                .accessibilityLabel("digidine")

                Spacer()

                VStack(spacing: 6) {
                    Text("a product of")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(isDarkMode ? Color.white.opacity(0.65) : Color(red: 0.24, green: 0.30, blue: 0.42))

                    if BundleMedia.image(named: "digitize-3d", ext: "webp") != nil {
                        BundleMediaImage(name: "digitize-3d", ext: "webp")
                            .frame(width: 100, height: 28)
                            .accessibilityLabel("digitize")
                    } else {
                        Text("digitize")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(Color(red: 0.145, green: 0.388, blue: 0.922))
                    }
                }
                .padding(.bottom, AppSpacing.lg)
            }
            .padding(.horizontal, AppSpacing.lg)
        }
        .task {
            if reduceMotion {
                fillProgress = 1.0
                try? await Task.sleep(nanoseconds: 250_000_000)
                onFinished()
            } else {
                withAnimation(.easeInOut(duration: 0.65)) {
                    fillProgress = 1.0
                }
                try? await Task.sleep(nanoseconds: 720_000_000)
                onFinished()
            }
        }
    }

    @ViewBuilder
    private func logoLayer(filled: Bool) -> some View {
        let name = filled ? "digidine-3d-filled" : "digidine-3d-unfilled"
        if BundleMedia.image(named: name, ext: "webp") != nil {
            BundleMediaImage(name: name, ext: "webp")
        } else {
            Text("digidine")
                .font(.system(size: 42, weight: .black, design: .rounded))
                .foregroundStyle(filled ? Color(red: 0.145, green: 0.388, blue: 0.922) : Color.gray.opacity(0.35))
        }
    }
}
