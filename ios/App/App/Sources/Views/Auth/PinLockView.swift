import SwiftUI

struct PinLockView: View {
    @Environment(AuthStore.self) private var authStore

    @State private var pin = ""
    @State private var isVerifying = false
    @State private var errorMessage: String?

    private let columns = Array(repeating: GridItem(.fixed(76), spacing: 18), count: 3)

    var body: some View {
        ZStack {
            Color(.systemGroupedBackground)
                .ignoresSafeArea()

            VStack(spacing: AppSpacing.lg) {
                Spacer()

                VStack(spacing: 8) {
                    Image(systemName: "lock.shield.fill")
                        .font(.system(size: 40))
                        .foregroundStyle(Color.accentColor)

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
                            .fill(index < pin.count ? Color.accentColor : Color.secondary.opacity(0.25))
                            .frame(width: 14, height: 14)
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
                            ProgressView()
                        } else {
                            Text("Unlock POS")
                                .font(.headline)
                        }
                    }
                    .frame(maxWidth: 260, minHeight: 50)
                    .background(pin.count >= 4 ? Color.accentColor : Color.secondary.opacity(0.3))
                    .foregroundStyle(.white)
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
                .background(Color(.secondarySystemGroupedBackground))
                .foregroundStyle(.primary)
                .clipShape(Circle())
                .shadow(color: .black.opacity(0.05), radius: 4, y: 2)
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
