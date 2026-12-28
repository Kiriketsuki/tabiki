import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .onOpenURL { url in
                    if url.isFileURL {
                        SceneDelegateProxy.shared.handle(openURL: url)
                    } else {
                        IncomingLinksPlugin.shared.receive(url)
                    }
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    if let url = activity.webpageURL {
                        IncomingLinksPlugin.shared.receive(url)
                    }
                }
        }
    }
}

/// SwiftUI sends a universal link to onOpenURL. Do not give it to the general
/// proxy, which keeps the last URL for other parts of the app.
@objc(IncomingLinksPlugin)
final class IncomingLinksPlugin: CAPPlugin, CAPBridgedPlugin {
    static let shared = IncomingLinksPlugin()
    let identifier = "IncomingLinksPlugin"
    let jsName = "IncomingLinks"
    let pluginMethods: [CAPPluginMethod] = []
    private var first: URL?

    override func load() {
        // Capacitor clears its retained events when it attaches the bridge.
        if let link = first {
            first = nil
            receive(link)
        }
    }

    func receive(_ url: URL) {
        #if DEBUG && targetEnvironment(simulator)
        // Only the unsigned test copy registers this scheme. A real device
        // gets https directly from the association with the two sites.
        if url.scheme == "tabiki-check",
           var link = URLComponents(url: url, resolvingAgainstBaseURL: false) {
            link.scheme = "https"
            if let address = link.url { receive(address) }
            return
        }
        #endif
        guard bridge != nil else {
            first = url
            return
        }
        // The first page may still be opening its database.
        notifyListeners("link", data: ["url": url.absoluteString], retainUntilConsumed: true)
    }
}
