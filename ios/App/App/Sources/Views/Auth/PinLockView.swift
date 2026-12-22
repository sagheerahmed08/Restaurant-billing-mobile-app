import SwiftUI

struct PinLockView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ShopSettingsStore.self) private var settingsStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var pin = ""
    @State private var isVerifying = false
    @State private var errorMessage: String?

    private let columns = Array(repeating: GridItem(.fixed(76), spacing: 18), count: 3)
    private var accentColor: Color { settingsStore.settings.theme.color(for: colorScheme) }

    var body: some View {
        ZStack {
            DigiDineCanvasBackground(accent: accentColor)

            VStack(spacing: AppSpacing.lg) {
                Spacer()

                VStack(spacing: 8) {
                    Circle()
                        .fill(accentColor.opacity(0.14))
                        .frame(width: 68, height: 68)
                        .overlay(
                            Image(systemName: "lock.shield.fill")
                                .font(.system(size: 30))
                                .foregroundStyle(accentColor)
                        )

                    Text("POS Locked")
                        .font(.title2.bold())

                    if let staff = authStore.staff {
                        Text("\(staff.displayName) · \(staff.role?.displayName ?? "Staff")")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }

                // 6-dot PIN indicator
                HStack(spacing: 14) {
                    ForEach(0..<6, id: \.self) { index in
                        Circle()
                            .fill(index < pin.count ? accentColor : DigiPalette.mutedSurface(colorScheme))
                            .frame(width: 14, height: 14)
                            .overlay(
                                Circle().stroke(DigiPalette.border(colorScheme), lineWidth: index < pin.count ? 0 : 1)
                            )
                    }
                }
                .accessibilityLabel("Entered \(pin.count) digits")
                .padding(.vertical, 8)

                if let errorMessage {
                    Text(errorMessage)
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(.red)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal)
                }

                // Keypad
                LazyVGrid(columns: columns, spacing: 16) {
                    ForEach(1...9, id: \.self) { digit in
                        digitButton("\(digit)")
                    }
                    Button {
                        pin = ""
                        errorMessage = nil
                        HapticService.selection()
                    } label: {
                        Text("Clear")
                            .font(.subheadline.weight(.semibold))
                            .frame(width: 72, height: 72)
                            .foregroundStyle(.secondary)
                    }
                    .accessibilityLabel("Clear PIN")

                    digitButton("0")

                    Button {
                        if !pin.isEmpty {
                            pin.removeLast()
                            HapticService.selection()
                        }
                    } label: {
                        Image(systemName: "delete.left")
                            .font(.title3)
                            .frame(width: 72, height: 72)
                            .foregroundStyle(.primary)
                    }
                    .accessibilityLabel("Backspace")
                }

                Button {
                    Task { await submitPin() }
                } label: {
                    HStack {
                        if isVerifying {
                            ProgressView().tint(.white)
                        } else {
                            Text("Unlock POS")
                                .font(.headline)
                        }
                    }
                    .frame(maxWidth: 260, minHeight: 50)
                    .background(pin.count >= 4 ? accentColor : DigiPalette.mutedSurface(colorScheme))
                    .foregroundStyle(pin.count >= 4 ? .white : .secondary)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .disabled(pin.count < 4 || isVerifying)

                Spacer()

                Button("Sign out & switch account", role: .destructive) {
                    Task { await authStore.signOut() }
                }
                .font(.subheadline.weight(.medium))
                .frame(minHeight: 44)
                .padding(.bottom, AppSpacing.md)
            }
            .padding()
        }
    }

    private func digitButton(_ digit: String) -> some View {
        Button {
            guard pin.count < 6 else { return }
            pin.append(digit)
            errorMessage = nil
            HapticService.impact(.light)
            if pin.count == 6 {
                Task { await submitPin() }
            }
        } label: {
            Text(digit)
                .font(.title2.weight(.semibold))
                .frame(width: 72, height: 72)
                .background(DigiPalette.card(colorScheme))
                .foregroundStyle(.primary)
                .clipShape(Circle())
                .overlay(Circle().stroke(DigiPalette.border(colorScheme), lineWidth: 1))
                .shadow(color: .black.opacity(0.08), radius: 4, y: 2)
        }
    }

    private func submitPin() async {
        guard pin.count >= 4 else { return }
        isVerifying = true
        errorMessage = nil
        defer { isVerifying = false }
        do {
            let res = try await authStore.verifyPin(pin)
            if res.ok {
                pin = ""
                HapticService.notification(.success)
            } else {
                pin = ""
                if res.reason == "locked" {
                    errorMessage = "Too many attempts. PIN is locked for 15 minutes."
                } else if let rem = res.attemptsRemaining {
                    errorMessage = "Incorrect PIN. \(rem) attempt\(rem == 1 ? "" : "s") remaining."
                } else if res.reason == "no_pin" {
                    errorMessage = "No POS PIN is set for this account."
                } else {
                    errorMessage = res.reason ?? "Incorrect PIN."
                }
                HapticService.notification(.error)
            }
        } catch {
            pin = ""
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }
}
