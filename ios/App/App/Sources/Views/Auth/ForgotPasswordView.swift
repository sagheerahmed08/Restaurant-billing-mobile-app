import SwiftUI

struct ForgotPasswordView: View {
    let initialEmail: String

    @Environment(AuthStore.self) private var authStore
    @Environment(\.dismiss) private var dismiss

    @State private var email: String
    @State private var code: String = ""
    @State private var codeSent = false
    @State private var cooldownSeconds = 0
    @State private var timer: Timer?
    @State private var isSubmitting = false
    @State private var statusMessage: String?
    @State private var errorMessage: String?

    init(initialEmail: String = "") {
        self.initialEmail = initialEmail
        _email = State(initialValue: initialEmail)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Email address", text: $email)
                        .keyboardType(.emailAddress)
                        .textContentType(.emailAddress)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("Account Email")
                } footer: {
                    Text("We'll send a one-time recovery code if an active account matches this address.")
                }

                if codeSent {
                    Section {
                        TextField("Enter 6–8 digit code", text: $code)
                            .keyboardType(.numberPad)
                            .textContentType(.oneTimeCode)

                        if cooldownSeconds > 0 {
                            Text("Resend available in \(cooldownSeconds)s")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        } else {
                            Button("Resend recovery code") {
                                Task { await sendRecovery() }
                            }
                        }
                    } header: {
                        Text("Recovery Code")
                    }
                }

                if let statusMessage {
                    Section {
                        Label(statusMessage, systemImage: "checkmark.circle.fill")
                            .foregroundStyle(.green)
                    }
                }

                if let errorMessage {
                    Section {
                        Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.red)
                    }
                }

                Section {
                    Button {
                        Task { await handleSubmit() }
                    } label: {
                        HStack {
                            Spacer()
                            if isSubmitting {
                                ProgressView()
                            } else {
                                Text(codeSent ? "Verify Code" : "Send Reset Code")
                                    .font(.headline)
                            }
                            Spacer()
                        }
                    }
                    .disabled(isSubmitting)
                }
            }
            .navigationTitle("Reset Password")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
            .onDisappear { timer?.invalidate() }
        }
    }

    private func handleSubmit() async {
        if !codeSent {
            await sendRecovery()
        } else {
            let trimmedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
            let trimmedCode = code.trimmingCharacters(in: .whitespacesAndNewlines)
            guard trimmedCode.count >= 6 else {
                errorMessage = "Enter the 6–8 digit verification code."
                return
            }
            isSubmitting = true
            errorMessage = nil
            defer { isSubmitting = false }
            do {
                try await authStore.verifyEmailOtp(email: trimmedEmail, code: trimmedCode, rememberMe: KeychainService.shared.isRememberMeEnabled, isRecovery: true)
                HapticService.notification(.success)
                dismiss()
            } catch {
                errorMessage = error.localizedDescription
                HapticService.notification(.error)
            }
        }
    }

    private func sendRecovery() async {
        let trimmedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedEmail.isEmpty, trimmedEmail.contains("@") else {
            errorMessage = "Enter a valid email address."
            return
        }
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }
        do {
            try await SupabaseClient.shared.resetPasswordForEmail(email: trimmedEmail)
            codeSent = true
            statusMessage = "If an account exists for \(trimmedEmail), a recovery code has been sent."
            startCooldown()
            HapticService.notification(.success)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }

    private func startCooldown() {
        timer?.invalidate()
        cooldownSeconds = 60
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
            Task { @MainActor in
                if cooldownSeconds > 0 {
                    cooldownSeconds -= 1
                } else {
                    timer?.invalidate()
                }
            }
        }
    }
}
