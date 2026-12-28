import SwiftUI
import UIKit

/// A chat on the virtual phone. The other app gets only what iOS hands it.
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
                  link.scheme == "tabiki-check" || link.scheme == "tabiki-control" else { return }
            try? files.removeItem(at: message)
            UIApplication.shared.open(link) { opened in
                let result = opened ? "opened" : "failed"
                try? Data().write(to: files.temporaryDirectory.appendingPathComponent(result))
            }
        }
    }
}
