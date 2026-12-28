import SwiftUI
import Capacitor
#if DEBUG && targetEnvironment(simulator)
import OSLog
#endif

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
        // Only the temporary copy registers this scheme. iOS receives a
        // harmless marker. The complete HTTPS test input stays in the app.
        if url.scheme == "tabiki-check" {
            struct Tap: Decodable {
                let number: Int
                let marker: String
                let address: URL
            }
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("test-link")
            guard let data = try? Data(contentsOf: file) else { return }
            try? FileManager.default.removeItem(at: file)
            guard let tap = try? JSONDecoder().decode(Tap.self, from: data),
                  url.absoluteString == tap.marker,
                  url.fragment?.last?.wholeNumberValue == tap.number,
                  tap.address.scheme == "https" else { return }
            receive(tap.address)
            let log = Logger(subsystem: "test.tabiki.links", category: "taps")
            log.debug("Tabiki link after \(tap.number, privacy: .public)")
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
