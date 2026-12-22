import UIKit
import WebKit

@MainActor
final class AirPrintService: NSObject, WKNavigationDelegate {
    static let shared = AirPrintService()

    private var offscreenWebView: WKWebView?
    private var pendingHtml: String?
    private var fallbackTimer: Timer?
    private var sheetPresented = false
    private var continuation: CheckedContinuation<Bool, Error>?

    private override init() {
        super.init()
    }

    func printHTML(_ html: String, paperSize: PaperSize) async throws -> Bool {
        if continuation != nil {
            return false
        }

        return try await withCheckedThrowingContinuation { cont in
            cleanupWebView()
            continuation = cont
            pendingHtml = html
            sheetPresented = false

            let config = WKWebViewConfiguration()
            let webView = WKWebView(
                frame: CGRect(x: 0, y: 0, width: paperSize.airPrintPointWidth, height: 800),
                configuration: config
            )
            webView.navigationDelegate = self
            webView.alpha = 0.01
            webView.isUserInteractionEnabled = false
            webView.isOpaque = false
            webView.backgroundColor = .white

            if let hostView = topViewController()?.view {
                hostView.addSubview(webView)
            }
            offscreenWebView = webView

            fallbackTimer?.invalidate()
            fallbackTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: false) { [weak self] _ in
                Task { @MainActor [weak self] in
                    guard let self, !self.sheetPresented, let raw = self.pendingHtml else { return }
                    self.presentPrintSheet(formatter: UIMarkupTextPrintFormatter(markupText: raw))
                }
            }

            webView.loadHTMLString(html, baseURL: nil)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) { [weak self] in
            guard let self, !self.sheetPresented else { return }
            self.presentPrintSheet(formatter: webView.viewPrintFormatter())
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if let raw = pendingHtml, !sheetPresented {
            presentPrintSheet(formatter: UIMarkupTextPrintFormatter(markupText: raw))
        } else {
            finish(error: error)
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if let raw = pendingHtml, !sheetPresented {
            presentPrintSheet(formatter: UIMarkupTextPrintFormatter(markupText: raw))
        } else {
            finish(error: error)
        }
    }

    private func presentPrintSheet(formatter: UIPrintFormatter) {
        guard !sheetPresented else { return }
        sheetPresented = true
        fallbackTimer?.invalidate()
        fallbackTimer = nil

        let controller = UIPrintInteractionController.shared
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .grayscale
        info.jobName = "digidine Receipt"
        controller.printInfo = info
        controller.printFormatter = formatter

        let completion: UIPrintInteractionController.CompletionHandler = { [weak self] _, completed, error in
            guard let self else { return }
            if let error {
                self.finish(error: error)
            } else {
                self.continuation?.resume(returning: completed)
                self.continuation = nil
                self.pendingHtml = nil
                self.cleanupWebView()
            }
        }

        if let vc = topViewController(), UIDevice.current.userInterfaceIdiom == .pad {
            let rect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 1, height: 1)
            controller.present(from: rect, in: vc.view, animated: true, completionHandler: completion)
        } else {
            controller.present(animated: true, completionHandler: completion)
        }
    }

    private func finish(error: Error) {
        fallbackTimer?.invalidate()
        fallbackTimer = nil
        continuation?.resume(throwing: error)
        continuation = nil
        pendingHtml = nil
        cleanupWebView()
    }

    private func cleanupWebView() {
        offscreenWebView?.navigationDelegate = nil
        offscreenWebView?.removeFromSuperview()
        offscreenWebView = nil
    }

    private func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let root = scenes.first(where: { $0.activationState == .foregroundActive })?.windows.first(where: \.isKeyWindow)?.rootViewController
            ?? scenes.first?.windows.first?.rootViewController
        var current = root
        while let presented = current?.presentedViewController {
            current = presented
        }
        return current
    }
}

@MainActor
enum ReceiptPrinterCoordinator {
    static func printOrder(_ order: Order, shop: ShopSettings, printer: PrinterSettings) async throws {
        if printer.printMethod == .bluetooth, let addr = printer.bluetoothDeviceAddress, !addr.isEmpty {
            let payload = ESCPOSBuilder.buildReceiptData(order: order, shop: shop, printer: printer)
            try await BluetoothPrinterService.shared.printData(payload, address: addr)
            return
        }
        let html = ReceiptHTMLBuilder.buildHTML(order: order, shop: shop, printer: printer)
        _ = try await AirPrintService.shared.printHTML(html, paperSize: printer.paperSize)
    }
}
