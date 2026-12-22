import UIKit
import WebKit
import Capacitor

class DigiDineBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(IosPrintPlugin())
        bridge?.registerPluginInstance(IosBluetoothPrinterPlugin())

        DispatchQueue.main.async { [weak self] in
            guard let webView = self?.webView else { return }
            webView.allowsBackForwardNavigationGestures = false
            webView.scrollView.contentInsetAdjustmentBehavior = .never
            webView.scrollView.bounces = false
            webView.scrollView.alwaysBounceVertical = false
            webView.scrollView.alwaysBounceHorizontal = false
        }
    }
}
