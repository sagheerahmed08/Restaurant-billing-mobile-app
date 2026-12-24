import SwiftUI

struct LoginView: View {
    enum LoginMode: String, CaseIterable {
        case password = "Password"
        case otp = "Email code"
    }

    enum Field {
        case email, password, otp
    }

    @Environment(AuthStore.self) private var authStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.horizontalSizeClass) private var hSizeClass
    @Environment(\.verticalSizeClass) private var vSizeClass
    @Namespace private var modeNamespace

    @State private var mode: LoginMode = .password
    @State private var email = KeychainService.shared.lastEmail
    @State private var password = ""
    @State private var showPassword = false
    @State private var rememberMe = KeychainService.shared.isRememberMeEnabled

    @State private var otpSent = false
    @State private var otpCode = ""
    @State private var resendSeconds = 0
    @State private var cooldownTimer: Timer?

    @State private var isSubmitting = false
    @State private var errorMessage: String?
    @State private var showForgotPassword = false
    @FocusState private var focusedField: Field?

    private let amber = Color(red: 0.937, green: 0.694, blue: 0.424)

    private var videoResourceName: String {
        (vSizeClass == .compact || hSizeClass == .regular) ? "login-bg-landscape" : "login-bg-portrait"
    }

    private var posterResourceName: String {
        (vSizeClass == .compact || hSizeClass == .regular) ? "login-bg-landscape-poster" : "login-bg-portrait-poster"
    }

    var body: some View {
        ZStack {
            // Full-bleed edge-to-edge background layer behind Dynamic Island & Home Indicator
            Color(red: 0.047, green: 0.063, blue: 0.106)
                .ignoresSafeArea()

            BundleMediaImage(name: posterResourceName, ext: "jpg", contentMode: .fill)
                .ignoresSafeArea()
                .allowsHitTesting(false)

            if !reduceMotion {
                LoopingVideoPlayerView(resourceName: videoResourceName, posterName: posterResourceName)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
            }

            LinearGradient(
                colors: [
                    Color.black.opacity(0.65),
                    Color.black.opacity(0.45),
                    Color(red: 0.047, green: 0.063, blue: 0.106).opacity(0.90)
                ],
                startPoint: .top,
                endPoint: .bottom
            )
            .ignoresSafeArea()
            .allowsHitTesting(false)

            ScrollView(showsIndicators: false) {
                VStack(spacing: AppSpacing.lg) {
                    Spacer(minLength: 16)

                    // Brand Header
                    VStack(spacing: 10) {
                        if BundleMedia.image(named: "digidine-3d-unfilled", ext: "webp") != nil {
                            BundleMediaImage(name: "digidine-3d-unfilled", ext: "webp")
                                .frame(height: 56)
                                .brightness(0.14)
                                .shadow(color: .white.opacity(0.28), radius: 14)
                                .shadow(color: .black.opacity(0.75), radius: 10, y: 4)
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
                            .frame(maxWidth: 420)
                    }

                    // Frosted Obsidian Auth Card (exact DigiDine Login.jsx UI)
                    VStack(spacing: AppSpacing.md) {
                        // Custom Warm-Amber Pill Switcher
                        HStack(spacing: 4) {
                            ForEach(LoginMode.allCases, id: \.self) { m in
                                let active = mode == m
                                Button {
                                    withAnimation(reduceMotion ? nil : .spring(response: 0.28, dampingFraction: 0.8)) {
                                        mode = m
                                        errorMessage = nil
                                    }
                                    HapticService.selection()
                                } label: {
                                    Text(m.rawValue)
                                        .font(.subheadline.weight(active ? .semibold : .medium))
                                        .frame(maxWidth: .infinity, minHeight: 42)
                                        .foregroundStyle(active ? Color.black : Color.white.opacity(0.80))
                                        .background {
                                            if active {
                                                RoundedRectangle(cornerRadius: 11, style: .continuous)
                                                    .fill(amber)
                                                    .matchedGeometryEffect(id: "loginTabPill", in: modeNamespace)
                                            }
                                        }
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(4)
                        .background(Color.black.opacity(0.32))
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 14, style: .continuous)
                                .stroke(Color.white.opacity(0.10), lineWidth: 1)
                        )

                        if let errorMessage {
                            bannerView(text: errorMessage, isError: true)
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            Text("Email")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(.white.opacity(0.92))

                            TextField("you@restaurant.com", text: $email)
                                .focused($focusedField, equals: .email)
                                .textContentType(.emailAddress)
                                .keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .submitLabel(mode == .password ? .next : .done)
                                .onSubmit {
                                    if mode == .password { focusedField = .password }
                                }
                                .padding(.horizontal, 14)
                                .frame(minHeight: 48)
                                .background(Color.white.opacity(0.06))
                                .foregroundStyle(.white)
                                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12, style: .continuous)
                                        .stroke(focusedField == .email ? amber : Color.white.opacity(0.18), lineWidth: focusedField == .email ? 1.5 : 1)
                                        .allowsHitTesting(false)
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
                                        .font(.body)
                                        .foregroundStyle(rememberMe ? amber : .white.opacity(0.6))
                                }
                            }
                            .frame(minHeight: 44)
                            .accessibilityLabel("Remember me, \(rememberMe ? "enabled" : "disabled")")

                            Spacer()

                            Button("Forgot password?") {
                                showForgotPassword = true
                            }
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(amber)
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
                            .background(amber)
                            .foregroundStyle(.black)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .shadow(color: amber.opacity(0.28), radius: 10, y: 4)
                        }
                        .disabled(isSubmitting)
                        .opacity(isSubmitting ? 0.72 : 1.0)
                    }
                    .padding(AppSpacing.lg)
                    .background(Color(red: 0.082, green: 0.098, blue: 0.145).opacity(0.76))
                    .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                    .overlay(alignment: .top) {
                        LinearGradient(
                            colors: [.clear, .white.opacity(0.22), .clear],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                        .frame(height: 1)
                        .padding(.horizontal, 18)
                        .allowsHitTesting(false)
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 24, style: .continuous)
                            .stroke(Color.white.opacity(0.16), lineWidth: 1)
                            .allowsHitTesting(false)
                    )
                    .frame(maxWidth: 420)
                    .environment(\.colorScheme, .dark)

                    PoweredByWatermark(versionText: AppConfig.shared.appVersion)
                        .foregroundStyle(.white.opacity(0.78))
                        .padding(.bottom, AppSpacing.sm)
                    Spacer(minLength: 16)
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
                .foregroundStyle(.white.opacity(0.92))

            HStack(spacing: 8) {
                Group {
                    if showPassword {
                        TextField("Enter password", text: $password)
                    } else {
                        SecureField("Enter password", text: $password)
                    }
                }
                .focused($focusedField, equals: .password)
                .textContentType(.password)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.go)
                .onSubmit { Task { await handlePrimaryAction() } }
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
            .frame(minHeight: 48)
            .background(Color.white.opacity(0.06))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(focusedField == .password ? amber : Color.white.opacity(0.18), lineWidth: focusedField == .password ? 1.5 : 1)
                    .allowsHitTesting(false)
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
                        .foregroundStyle(.white.opacity(0.92))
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
                        .foregroundStyle(amber)
                        .frame(minHeight: 36)
                    }
                }

                TextField("Enter 6–8 digit code", text: $otpCode)
                    .focused($focusedField, equals: .otp)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 48)
                    .background(Color.white.opacity(0.06))
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .stroke(focusedField == .otp ? amber : Color.white.opacity(0.18), lineWidth: focusedField == .otp ? 1.5 : 1)
                            .allowsHitTesting(false)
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
        focusedField = nil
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
