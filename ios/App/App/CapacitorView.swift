import Capacitor
import SwiftUI

/// Capacitor finds only the parts of its packages, so our own part comes in here.
class TabikiViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(PhoneBackupPlugin())
        bridge?.registerPluginInstance(TripDatabasePlugin())
        bridge?.registerPluginInstance(TripFilesPlugin())
        bridge?.registerPluginInstance(IncomingFilesPlugin())
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        TabikiViewController()
    }

    public func updateUIViewController(_ controller: CAPBridgeViewController, context: Context) {}
}
