import SwiftUI

struct ResetPasswordView: View {
    @Environment(AuthStore.self) private var authStore

    @State private var newPassword = ""
    @State private var confirmPassword = ""
    @State private var isSaving = false
    @State private var errorMessage: String?

    private var strengthScore: Int {
        let trimmed = newPassword.replacingOccurrences(of: " ", with: "")
        var score = 0
        if trimmed.count >= 8 { score += 1 }
        if trimmed.count >= 12 { score += 1 }
        if newPassword.range(of: "[A-Z]", options: .regularExpression) != nil &&
           newPassword.range(of: "[a-z]", options: .regularExpression) != nil { score += 1 }
        if newPassword.range(of: "[0-9!@#$%^&*]", options: .regularExpression) != nil { score += 1 }
        return score
    }

    private var strengthLabel: String {
        switch strengthScore {
        case 0...1: return "Weak"
        case 2: return "Fair"
        case 3: return "Good"
        default: return "Strong"
        }
    }

    private var strengthColor: Color {
        switch strengthScore {
        case 0...1: return .red
        case 2: return .orange
        case 3: return .blue
        default: return .green
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Create a New Password")
                            .font(.headline)
                        Text("Signed in as \(authStore.staff?.email ?? authStore.session?.user.email ?? ""). For security, update your password before accessing the POS.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)
                }

                Section {
                    SecureField("New password (min 8 chars)", text: $newPassword)
                        .textContentType(.newPassword)

                    if !newPassword.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack(spacing: 6) {
                                ForEach(1...4, id: \.self) { idx in
                                    Capsule()
                                        .fill(idx <= strengthScore ? strengthColor : Color.secondary.opacity(0.25))
                                        .frame(height: 5)
                                }
                            }
                            Text("Strength: \(strengthLabel)")
                                .font(.caption)
                                .foregroundStyle(strengthColor)
                        }
                        .padding(.vertical, 4)
                    }

                    SecureField("Confirm new password", text: $confirmPassword)
                        .textContentType(.newPassword)
                } header: {
                    Text("New Credentials")
                }

                if let errorMessage {
                    Section {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }

                Section {
                    Button {
                        Task { await savePassword() }
                    } label: {
                        HStack {
                            Spacer()
                            if isSaving { ProgressView() } else { Text("Update Password").font(.headline) }
                            Spacer()
                        }
                    }
                    .disabled(isSaving)

                    Button("Sign Out", role: .destructive) {
                        Task { await authStore.signOut() }
                    }
                }
            }
            .navigationTitle("Password Update")
            .navigationBarTitleDisplayMode(.large)
        }
    }

    private func savePassword() async {
        let nonSpace = newPassword.replacingOccurrences(of: " ", with: "")
        guard nonSpace.count >= 8 else {
            errorMessage = "Password must be at least 8 non-space characters."
            return
        }
        guard newPassword == confirmPassword else {
            errorMessage = "Passwords do not match."
            return
        }
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }
        do {
            try await authStore.completePasswordReset(newPassword: newPassword)
            HapticService.notification(.success)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }
}
