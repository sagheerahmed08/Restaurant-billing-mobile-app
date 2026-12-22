import SwiftUI

struct AppLoadingView: View {
    let isDarkMode: Bool
    var onFinished: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var fillProgress: CGFloat = 0

    var body: some View {
        ZStack {
            LinearGradient(
                colors: isDarkMode
                    ? [Color(red: 0.047, green: 0.063, blue: 0.106), Color(red: 0.075, green: 0.106, blue: 0.180)]
                    : [Color(red: 0.945, green: 0.965, blue: 1.0), Color(red: 0.788, green: 0.855, blue: 0.988)],
                startPoint: .top,
                endPoint: .bottom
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
                                    .frame(width: geo.size.width * fillProgress)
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
                        .foregroundStyle(isDarkMode ? Color.white.opacity(0.65) : Color.black.opacity(0.55))

                    BundleMediaImage(name: "digitize-3d", ext: "webp")
                        .frame(width: 96, height: 28)
                        .accessibilityLabel("digitize")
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
                withAnimation(.easeInOut(duration: 0.6)) {
                    fillProgress = 1.0
                }
                try? await Task.sleep(nanoseconds: 650_000_000)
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
