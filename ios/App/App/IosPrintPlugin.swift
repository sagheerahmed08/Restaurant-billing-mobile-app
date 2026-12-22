import Foundation
import UIKit
import WebKit
import Capacitor

@objc(IosPrintPlugin)
public class IosPrintPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate {
    public let identifier = "IosPrintPlugin"
    public let jsName = "IosPrint"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "printHtml", returnType: CAPPluginReturnPromise)
    ]

    private var offscreenWebView: WKWebView?
    private var pendingCall: CAPPluginCall?
    private var pendingHtml: String?
    private var fallbackTimer: Timer?
    private var sheetPresented = false

    @objc public func printHtml(_ call: CAPPluginCall) {
        guard let html = call.getString("html"), !html.isEmpty else {
            call.reject("Missing HTML content to print.")
            return
        }
        let paperSize = call.getString("paperSize") ?? "80mm"

        DispatchQueue.main.async {
            if self.pendingCall != nil {
                // Ignore duplicate taps while the AirPrint sheet is already preparing/open.
                call.resolve(["printed": false, "ignored": true])
                return
            }

            self.cleanupWebView()
            self.pendingCall = call
            self.pendingHtml = html
            self.sheetPresented = false

            let pointWidth: CGFloat
            switch paperSize {
            case "58mm":
                pointWidth = 164
            case "a4":
                pointWidth = 595
            default:
                pointWidth = 227
            }

            let config = WKWebViewConfiguration()
            let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: pointWidth, height: 800), configuration: config)
            webView.navigationDelegate = self
            webView.alpha = 0.01
            webView.isUserInteractionEnabled = false
            webView.isOpaque = false
            webView.backgroundColor = .white

            // WebKit requires the WKWebView to live inside a window hierarchy to load and render reliably.
            if let hostView = self.bridge?.viewController?.view {
                hostView.addSubview(webView)
            }
            self.offscreenWebView = webView

            // Safety fallback: if WebView didFinish takes longer than 1.5s, fall back to UIMarkupTextPrintFormatter.
            self.fallbackTimer?.invalidate()
            self.fallbackTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: false) { [weak self] _ in
                guard let self = self, !self.sheetPresented, let rawHtml = self.pendingHtml else { return }
                self.presentMarkupFallback(html: rawHtml)
            }

            webView.loadHTMLString(html, baseURL: nil)
        }
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) { [weak self] in
            guard let self = self, !self.sheetPresented else { return }
            self.presentPrintSheet(formatter: webView.viewPrintFormatter())
        }
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        presentMarkupFallbackOrReject(error: error)
    }

    public func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        presentMarkupFallbackOrReject(error: error)
    }

    private func presentMarkupFallbackOrReject(error: Error) {
        guard !sheetPresented else { return }
        if let rawHtml = pendingHtml {
            presentMarkupFallback(html: rawHtml)
        } else {
            finishWithError(error)
        }
    }

    private func presentMarkupFallback(html: String) {
        guard !sheetPresented else { return }
        let formatter = UIMarkupTextPrintFormatter(markupText: html)
        presentPrintSheet(formatter: formatter)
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
            guard let self = self else { return }
            if let error = error {
                self.finishWithError(error)
            } else {
                self.pendingCall?.resolve(["printed": completed])
                self.pendingCall = nil
                self.pendingHtml = nil
                self.cleanupWebView()
            }
        }

        guard let vc = self.bridge?.viewController else {
            controller.present(animated: true, completionHandler: completion)
            return
        }

        if UIDevice.current.userInterfaceIdiom == .pad {
            let rect = CGRect(x: vc.view.bounds.midX, y: vc.view.bounds.midY, width: 1, height: 1)
            controller.present(from: rect, in: vc.view, animated: true, completionHandler: completion)
        } else {
            controller.present(animated: true, completionHandler: completion)
        }
    }

    private func finishWithError(_ error: Error) {
        fallbackTimer?.invalidate()
        fallbackTimer = nil
        pendingCall?.reject(error.localizedDescription)
        pendingCall = nil
        pendingHtml = nil
        cleanupWebView()
    }

    private func cleanupWebView() {
        offscreenWebView?.navigationDelegate = nil
        offscreenWebView?.removeFromSuperview()
        offscreenWebView = nil
    }
}
