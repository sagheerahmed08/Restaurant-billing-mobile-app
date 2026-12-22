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
    private var pendingPaperSize: String = "80mm"

    @objc public func printHtml(_ call: CAPPluginCall) {
        guard let html = call.getString("html"), !html.isEmpty else {
            call.reject("Missing HTML content to print.")
            return
        }
        let paperSize = call.getString("paperSize") ?? "80mm"
        let baseUrlString = call.getString("baseUrl") ?? "capacitor://localhost/"

        DispatchQueue.main.async {
            if let existingCall = self.pendingCall {
                existingCall.reject("Print superseded by a new print request.")
                self.pendingCall = nil
            }
            self.pendingCall = call
            self.pendingPaperSize = paperSize

            // Size the offscreen WKWebView width to match 58mm (~164pt), 80mm (~227pt),
            // or A4 (~595pt) so CSS wrapping and columns match the preview accurately.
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
            webView.isOpaque = false
            webView.backgroundColor = .white
            self.offscreenWebView = webView

            let baseURL = URL(string: baseUrlString)
            webView.loadHTMLString(html, baseURL: baseURL)
        }
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.08) { [weak self] in
            self?.presentPrintSheet(for: webView)
        }
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        finishPendingCall(error: error)
    }

    public func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        finishPendingCall(error: error)
    }

    private func presentPrintSheet(for webView: WKWebView) {
        let controller = UIPrintInteractionController.shared
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .grayscale
        info.jobName = "digidine Receipt"
        controller.printInfo = info
        controller.printFormatter = webView.viewPrintFormatter()

        let completion: UIPrintInteractionController.CompletionHandler = { [weak self] _, completed, error in
            if let error = error {
                self?.finishPendingCall(error: error)
            } else {
                self?.pendingCall?.resolve(["printed": completed])
                self?.pendingCall = nil
                self?.offscreenWebView = nil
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

    private func finishPendingCall(error: Error) {
        pendingCall?.reject(error.localizedDescription)
        pendingCall = nil
        offscreenWebView = nil
    }
}
