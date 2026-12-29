import SwiftUI
import UIKit
import OSLog

/// A chat on the virtual phone. The message contains only a numbered marker.
@main
struct Chat: App {
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            Text("A shared trip")
        }
        .onChange(of: phase) { state in
            guard state == .active else { return }
            let files = FileManager.default
            let message = files.temporaryDirectory.appendingPathComponent("trip")
            guard let text = try? String(contentsOf: message, encoding: .utf8),
                  let link = URL(string: text),
                  link.scheme == "tabiki-check",
                  let number = link.fragment?.last?.wholeNumberValue else { return }
            try? files.removeItem(at: message)
            let log = Logger(subsystem: "test.tabiki.links", category: "taps")
            log.debug("Tabiki link before \(number, privacy: .public)")
            UIApplication.shared.open(link) { opened in
                let result = opened ? "opened" : "failed"
                try? Data().write(to: files.temporaryDirectory.appendingPathComponent(result))
            }
        }
    }
}
