import SwiftUI

/// A separate app gives Files three documents on the simulator. It has no network code.
@main
struct Samples: App {
    @State private var message = "Copying samples"

    var body: some Scene {
        WindowGroup {
            Text(message).task {
                do {
                    let files = FileManager.default
                    let source = Bundle.main.bundleURL.appendingPathComponent("Examples")
                    let documents = try files.url(for: .documentDirectory, in: .userDomainMask,
                                                  appropriateFor: nil, create: true)
                    for name in ["trip.trkip", "week.zip", "ticket.pdf"] {
                        let data = try Data(contentsOf: source.appendingPathComponent(name))
                        try data.write(to: documents.appendingPathComponent(name), options: .atomic)
                    }
                    message = "Three files ready"
                } catch {
                    message = "Could not copy the samples"
                }
            }
        }
    }
}
