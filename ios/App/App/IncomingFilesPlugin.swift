import Capacitor
import Foundation
import UniformTypeIdentifiers

/// Takes one file that another app opens with Tabiki. It copies the file at once, because
/// the right to read it ends soon. phone-incoming.ts gets the copy.
@objc(IncomingFilesPlugin)
public class IncomingFilesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "IncomingFilesPlugin"
    public let jsName = "IncomingFiles"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    private let line = DispatchQueue(label: "app.tabiki.incoming-files")
    private let files = FileManager.default

    private var folder: URL {
        files.temporaryDirectory.appendingPathComponent("incoming", isDirectory: true)
    }

    override public func load() {
        // Capacitor waits with this message until the first page is there.
        NotificationCenter.default.addObserver(
            self, selector: #selector(open(_:)), name: .capacitorOpenURL, object: nil
        )
    }

    @objc private func open(_ notification: Notification) {
        guard let object = notification.object as? [String: Any], let url = object["url"] as? URL else { return }
        take(url)
    }

    private func take(_ source: URL) {
        guard source.isFileURL else { return }
        line.async { [self] in notifyListeners("file", data: copy(source), retainUntilConsumed: true) }
    }

    private func copy(_ source: URL) -> [String: Any] {
        let type = UTType(filenameExtension: source.pathExtension)?.preferredMIMEType ?? ""
        var file: [String: Any] = ["name": source.lastPathComponent, "type": type, "size": 0]
        let mayRead = source.startAccessingSecurityScopedResource()
        defer { if mayRead { source.stopAccessingSecurityScopedResource() } }
        do {
            try files.createDirectory(at: folder, withIntermediateDirectories: true)
            let copy = folder.appendingPathComponent(UUID().uuidString)
            try files.copyItem(at: source, to: copy)
            file["size"] = try files.attributesOfItem(atPath: copy.path)[.size] as? Int ?? 0
            file["address"] = copy.absoluteString
            // The iPhone puts its own copy into this folder, and nobody else deletes it.
            if source.deletingLastPathComponent().lastPathComponent == "Inbox" { try? files.removeItem(at: source) }
        } catch {
            CAPLog.print("[incoming] The file did not arrive.", error)
        }
        return file
    }

    @objc func clear(_ call: CAPPluginCall) {
        line.async { [self] in
            try? files.removeItem(at: folder)
            call.resolve()
        }
    }
}
