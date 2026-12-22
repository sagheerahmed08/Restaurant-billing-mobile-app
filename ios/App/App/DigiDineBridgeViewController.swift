import UIKit
import WebKit
import Capacitor

class DigiDineBridgeViewController: CAPBridgeViewController {
    override open func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let config = super.webViewConfiguration(for: instanceConfiguration)
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        return config
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(IosPrintPlugin())
        bridge?.registerPluginInstance(IosBluetoothPrinterPlugin())
        bridge?.registerPluginInstance(IosSecureAuthStoragePlugin())

        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.webView else { return }
            webView.allowsBackForwardNavigationGestures = false
            webView.isOpaque = false
            webView.backgroundColor = .clear
            webView.scrollView.contentInsetAdjustmentBehavior = .never
            webView.scrollView.bounces = false
            webView.scrollView.alwaysBounceVertical = false
            webView.scrollView.alwaysBounceHorizontal = false
        }
    }
}
