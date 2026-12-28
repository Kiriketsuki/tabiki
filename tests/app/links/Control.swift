import OSLog
import SwiftUI

/// The chat opens this app as a control. It has no bridge, browser or trip.
@main
struct Control: App {
    var body: some Scene {
        WindowGroup {
            Text("Control")
                .onOpenURL { url in
                    guard url.scheme == "tabiki-control",
                          url.fragment == "control-fragment-for-a-plain-receiver" else { return }
                    let visible = "public-word-from-a-plain-receiver"
                    let hidden = "private-word-from-a-plain-receiver"
                    let log = Logger(subsystem: "test.tabiki.control", category: "markers")
                    log.notice("Test words \(visible, privacy: .public) \(hidden, privacy: .private)")
                    let received = FileManager.default.temporaryDirectory.appendingPathComponent("received")
                    try? Data().write(to: received)
                }
        }
    }
}
