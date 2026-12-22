import SwiftUI

struct LoginView: View {
    enum LoginMode: String, CaseIterable {
        case password = "Password"
        case otp = "Email code"
    }

    @Environment(AuthStore.self) private var authStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var mode: LoginMode = .password
    @State private var email: String = KeychainService.shared.lastEmail
    @State private var password: String = ""
    @State private var showPassword = false
    @State private var rememberMe: Bool = KeychainService.shared.isRememberMeEnabled

    @State private var otpCode: String = ""
    @State private var otpSent = false
    @State private var resendSeconds = 0
    @State private var cooldownTimer: Timer?

    @State private var isSubmitting = false
    @State private var errorMessage: String?
    @State private var showForgotPassword = false

    private var videoResourceName: String {
        sizeClass == .regular ? "login-bg-landscape" : "login-bg-portrait"
    }

    private var posterResourceName: String {
        sizeClass == .regular ? "login-bg-landscape-poster" : "login-bg-portrait-poster"
    }

    var body: some View {
        ZStack {
            // Full-bleed edge-to-edge background layer behind Dynamic Island and Home Indicator
            Color(red: 0.047, green: 0.063, blue: 0.106)
                .ignoresSafeArea()

            BundleMediaImage(name: posterResourceName, ext: "jpg", contentMode: .fill)
                .ignoresSafeArea()

            if !reduceMotion {
                LoopingVideoPlayerView(resourceName: videoResourceName, posterName: posterResourceName)
                    .ignoresSafeArea()
            }

            LinearGradient(
                colors: [
                    Color.black.opacity(0.62),
                    Color.black.opacity(0.45),
                    Color(red: 0.047, green: 0.063, blue: 0.106).opacity(0.88)
                ],
                startPoint: .top,
                endPoint: .bottom
            )
            .ignoresSafeArea()

            ScrollView(showsIndicators: false) {
                VStack(spacing: AppSpacing.lg) {
                    Spacer(minLength: 12)

                    // Brand Header
                    VStack(spacing: AppSpacing.sm) {
                        if BundleMedia.image(named: "digidine-3d-filled", ext: "webp") != nil {
                            BundleMediaImage(name: "digidine-3d-filled", ext: "webp")
                                .frame(height: 58)
                                .shadow(color: .white.opacity(0.22), radius: 14)
                                .shadow(color: .black.opacity(0.6), radius: 10, y: 4)
                        } else {
                            Text("digidine")
                                .font(.system(size: 38, weight: .black, design: .rounded))
                                .foregroundStyle(.white)
                        }

                        Text("Sign in to take orders")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.white.opacity(0.88))
                    }
                    .accessibilityElement(children: .combine)

                    if let notice = authStore.sessionNotice {
                        bannerView(text: notice, isError: false)
                    }

                    // Glass Auth Card
                    VStack(spacing: AppSpacing.md) {
                        Picker("Sign-in method", selection: $mode) {
                            ForEach(LoginMode.allCases, id: \.self) { m in
                                Text(m.rawValue).tag(m)
                            }
                        }
                        .pickerStyle(.segmented)
                        .onChange(of: mode) { _, _ in
                            errorMessage = nil
                        }

                        if let errorMessage {
                            bannerView(text: errorMessage, isError: true)
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            Text("Email")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(.white.opacity(0.9))

                            TextField("you@restaurant.com", text: $email)
                                .textContentType(.emailAddress)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding(.horizontal, 14)
                                .frame(minHeight: 46)
                                .background(Color.white.opacity(0.08))
                                .foregroundStyle(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                                        .stroke(Color.white.opacity(0.16), lineWidth: 1)
                                )
                        }

                        if mode == .password {
                            passwordSection
                        } else {
                            otpSection
                        }

                        // Remember me + Forgot password row
                        HStack {
                            Button {
                                rememberMe.toggle()
                                HapticService.selection()
                            } label: {
                                Label {
                                    Text("Remember me")
                                        .font(.subheadline)
                                        .foregroundStyle(.white.opacity(0.9))
                                } icon: {
                                    Image(systemName: rememberMe ? "checkmark.square.fill" : "square")
                                        .foregroundStyle(rememberMe ? Color(red: 0.937, green: 0.694, blue: 0.424) : .white.opacity(0.6))
                                }
                            }
                            .frame(minHeight: 44)
                            .accessibilityLabel("Remember me, \(rememberMe ? "enabled" : "disabled")")

                            Spacer()

                            Button("Forgot password?") {
                                showForgotPassword = true
                            }
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(Color(red: 0.937, green: 0.694, blue: 0.424))
                            .frame(minHeight: 44)
                        }

                        Button {
                            Task { await handlePrimaryAction() }
                        } label: {
                            HStack(spacing: 8) {
                                if isSubmitting {
                                    ProgressView()
                                        .tint(.black)
                                } else {
                                    Text(primaryButtonTitle)
                                        .font(.headline)
                                    Image(systemName: "arrow.right")
                                        .font(.headline)
                                }
                            }
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .background(Color(red: 0.937, green: 0.694, blue: 0.424))
                            .foregroundStyle(.black)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .disabled(isSubmitting)
                        .opacity(isSubmitting ? 0.7 : 1.0)
                    }
                    .padding(AppSpacing.lg)
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 24, style: .continuous)
                            .stroke(Color.white.opacity(0.16), lineWidth: 1)
                    )
                    .frame(maxWidth: 420)
                    .environment(\.colorScheme, .dark)

                    PoweredByWatermark(versionText: AppConfig.shared.appVersion)
                        .foregroundStyle(.white.opacity(0.75))
                        .padding(.bottom, AppSpacing.sm)
                    Spacer(minLength: 12)
                }
                .padding(.horizontal, AppSpacing.md)
                .containerRelativeFrame(.vertical, alignment: .center)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .sheet(isPresented: $showForgotPassword) {
            ForgotPasswordView(initialEmail: email)
        }
        .onDisappear {
            cooldownTimer?.invalidate()
        }
    }

    @ViewBuilder
    private var passwordSection: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Password")
                .font(.subheadline.weight(.medium))
                .foregroundStyle(.white.opacity(0.9))

            HStack(spacing: 8) {
                Group {
                    if showPassword {
                        TextField("Enter password", text: $password)
                    } else {
                        SecureField("Enter password", text: $password)
                    }
                }
                .textContentType(.password)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .foregroundStyle(.white)

                Button {
                    showPassword.toggle()
                } label: {
                    Image(systemName: showPassword ? "eye.slash" : "eye")
                        .foregroundStyle(.white.opacity(0.75))
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel(showPassword ? "Hide password" : "Show password")
            }
            .padding(.leading, 14)
            .padding(.trailing, 4)
            .frame(minHeight: 46)
            .background(Color.white.opacity(0.08))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(Color.white.opacity(0.16), lineWidth: 1)
            )
        }
    }

    @ViewBuilder
    private var otpSection: some View {
        if otpSent {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("Verification Code")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.white.opacity(0.9))
                    Spacer()
                    if resendSeconds > 0 {
                        Text("Resend in \(resendSeconds)s")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.65))
                    } else {
                        Button("Resend code") {
                            Task { await sendOtpCode() }
                        }
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color(red: 0.937, green: 0.694, blue: 0.424))
                        .frame(minHeight: 36)
                    }
                }

                TextField("Enter 6–8 digit code", text: $otpCode)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 46)
                    .background(Color.white.opacity(0.08))
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .stroke(Color.white.opacity(0.16), lineWidth: 1)
                    )
            }
        }
    }

    private var primaryButtonTitle: String {
        switch mode {
        case .password: return "Sign In"
        case .otp: return otpSent ? "Verify & Sign In" : "Send Code"
        }
    }

    @ViewBuilder
    private func bannerView(text: String, isError: Bool) -> some View {
        HStack(spacing: 10) {
            Image(systemName: isError ? "exclamationmark.triangle.fill" : "info.circle.fill")
                .foregroundStyle(isError ? Color.red : Color.blue)
            Text(text)
                .font(.footnote)
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(12)
        .background((isError ? Color.red : Color.blue).opacity(0.22))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func handlePrimaryAction() async {
        let trimmedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedEmail.isEmpty, trimmedEmail.contains("@") else {
            errorMessage = "Enter a valid email address."
            HapticService.notification(.error)
            return
        }

        if mode == .password {
            guard !password.isEmpty else {
                errorMessage = "Enter your password."
                HapticService.notification(.error)
                return
            }
            isSubmitting = true
            errorMessage = nil
            defer { isSubmitting = false }
            do {
                try await authStore.signInWithPassword(email: trimmedEmail, password: password, rememberMe: rememberMe)
                HapticService.notification(.success)
            } catch {
                errorMessage = error.localizedDescription
                HapticService.notification(.error)
            }
        } else {
            if !otpSent {
                await sendOtpCode()
            } else {
                let code = otpCode.trimmingCharacters(in: .whitespacesAndNewlines)
                guard code.count >= 6 else {
                    errorMessage = "Enter the 6–8 digit verification code sent to your email."
                    HapticService.notification(.error)
                    return
                }
                isSubmitting = true
                errorMessage = nil
                defer { isSubmitting = false }
                do {
                    try await authStore.verifyEmailOtp(email: trimmedEmail, code: code, rememberMe: rememberMe, isRecovery: false)
                    HapticService.notification(.success)
                } catch {
                    errorMessage = error.localizedDescription
                    HapticService.notification(.error)
                }
            }
        }
    }

    private func sendOtpCode() async {
        let trimmedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }
        do {
            try await SupabaseClient.shared.sendEmailOtp(email: trimmedEmail)
            otpSent = true
            startResendCooldown()
            HapticService.notification(.success)
        } catch {
            errorMessage = error.localizedDescription
            HapticService.notification(.error)
        }
    }

    private func startResendCooldown() {
        cooldownTimer?.invalidate()
        resendSeconds = 60
        cooldownTimer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
            Task { @MainActor in
                if resendSeconds > 0 {
                    resendSeconds -= 1
                } else {
                    cooldownTimer?.invalidate()
                }
            }
        }
    }
}
