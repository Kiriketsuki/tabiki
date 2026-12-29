import Capacitor
import SwiftUI

/// Capacitor finds only the parts of its packages, so our own part comes in here.
class TabikiViewController: CAPBridgeViewController {
    /// The web view does not hold its delegate, so it stays here.
    private var pageKeeper: PageKeeper?

    override func capacitorDidLoad() {
        let files = TripFilesPlugin()
        if let webView, let bridge, let capacitor = webView.navigationDelegate as? NSObject {
            pageKeeper = PageKeeper(capacitor: capacitor, firstPage: bridge.config.appStartServerURL) { [weak files] in
                files?.pageEnded()
            }
            webView.navigationDelegate = pageKeeper
        }
        bridge?.registerPluginInstance(PhoneBackupPlugin())
        bridge?.registerPluginInstance(TripDatabasePlugin())
        bridge?.registerPluginInstance(files)
        bridge?.registerPluginInstance(IncomingFilesPlugin())
        bridge?.registerPluginInstance(IncomingLinksPlugin.shared)
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TabikiViewController()
    }

    public func updateUIViewController(_ controller: CAPBridgeViewController, context: Context) {}
}
