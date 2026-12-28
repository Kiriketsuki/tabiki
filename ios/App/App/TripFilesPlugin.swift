import Capacitor
import Foundation
import UIKit

private struct FileError: Error {
    let text: String
}

/// The attached files of the bookings. A file gets its name only when all of it is on
/// the disk, so a row of the database never names half a file. phone-files.ts uses it.
@objc(TripFilesPlugin)
public class TripFilesPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripFilesPlugin"
    public let jsName = "TripFiles"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "shareReport", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "append", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "discard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "find", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteAll", returnType: CAPPluginReturnPromise)
    ]

    private let line = DispatchQueue(label: "app.tabiki.trip-files")
    private let files = FileManager.default

    private func inLine(_ call: CAPPluginCall, _ work: @escaping () throws -> [String: Any]) {
        line.async {
            do {
                call.resolve(try work())
            } catch let error as FileError {
                call.reject(error.text)
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    private func home() throws -> URL {
        try files.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    }

    private func root() throws -> URL {
        try home().appendingPathComponent("tickets", isDirectory: true)
    }

    /// The files without a name yet. The end of the app can leave one here.
    private func waiting() throws -> URL {
        try home().appendingPathComponent("tickets-waiting", isDirectory: true)
    }

    /// The tickets stay out of the copy at Apple, as the user decided (#438).
    private func make(_ folder: URL) throws {
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        var folder = folder
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
    }

    private func need(_ call: CAPPluginCall, _ name: String) throws -> String {
        guard let value = call.getString(name) else { throw FileError(text: "The value \(name) is missing.") }
        return value
    }

    /// One name of a folder or a file. It cannot lead out of our folder.
    private func nameOf(_ text: String) throws -> String {
        guard !["", ".", ".."].contains(text), !text.contains("/") else {
            throw FileError(text: "This is not the name of a file.")
        }
        return text
    }

    private func fileOf(_ call: CAPPluginCall) throws -> URL {
        let parts = try need(call, "path").components(separatedBy: "/")
        guard parts.count == 2 else { throw FileError(text: "A path has a booking and a file.") }
        return try root()
            .appendingPathComponent(nameOf(parts[0]), isDirectory: true)
            .appendingPathComponent(nameOf(parts[1]), isDirectory: false)
    }

    /// An iPhone keeps data in the memory of the disk, and only F_FULLFSYNC empties it.
    private func sync(_ place: URL) throws {
        let open = Darwin.open(place.path, O_RDONLY)
        guard open >= 0 else { throw FileError(text: "The file does not open.") }
        defer { close(open) }
        guard fcntl(open, F_FULLFSYNC) == 0 || fsync(open) == 0 else {
            throw FileError(text: "The phone did not save the file.")
        }
    }

    private func deleteFolder(_ folder: URL) throws {
        if files.fileExists(atPath: folder.path) { try files.removeItem(at: folder) }
    }

    override public func load() {
        line.async { [self] in
            try? deleteFolder(waiting())
            try? deleteFolder(reports)
        }
    }

    private var reports: URL {
        files.temporaryDirectory.appendingPathComponent("tabiki-reports", isDirectory: true)
    }

    /// Only the tap on Share can make this file. It stays outside the phone backup.
    @objc func shareReport(_ call: CAPPluginCall) {
        line.async { [self] in
            let folder = reports
            let file = folder.appendingPathComponent("tabiki-report.txt")
            do {
                let text = try need(call, "text")
                guard text.utf16.count <= 16384 else { throw FileError(text: "Report too long.") }
                try files.createDirectory(at: folder, withIntermediateDirectories: true)
                try text.write(to: file, atomically: true, encoding: .utf8)
            } catch {
                try? deleteFolder(folder)
                call.reject("The report file is not available.")
                return
            }
            DispatchQueue.main.async { [self] in
                guard let screen = bridge?.viewController, screen.presentedViewController == nil else {
                    try? deleteFolder(folder)
                    call.reject("The share menu did not open.")
                    return
                }
                let menu = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                menu.popoverPresentationController?.sourceView = screen.view
                menu.popoverPresentationController?.sourceRect = screen.view.bounds
                menu.completionWithItemsHandler = { [self] _, _, _, error in
                    try? deleteFolder(folder)
                    if error == nil { call.resolve() }
                    else { call.reject("The phone could not share the report.") }
                }
                screen.present(menu, animated: true)
            }
        }
    }

    @objc func append(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            try make(waiting())
            guard let piece = Data(base64Encoded: try need(call, "piece")) else {
                throw FileError(text: "This piece is not base64.")
            }
            let part = try waiting().appendingPathComponent(nameOf(need(call, "id")))
            if !files.fileExists(atPath: part.path) {
                guard files.createFile(atPath: part.path, contents: nil) else {
                    throw FileError(text: "The phone did not make the file.")
                }
            }
            let handle = try FileHandle(forWritingTo: part)
            defer { try? handle.close() }
            try handle.seekToEnd()
            try handle.write(contentsOf: piece)
            return [:]
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            let part = try waiting().appendingPathComponent(nameOf(need(call, "id")))
            let file = try fileOf(call)
            let booking = file.deletingLastPathComponent()
            guard try sizeOf(part) == call.getInt("size") else {
                throw FileError(text: "A part of the file is missing.")
            }
            guard !files.fileExists(atPath: file.path) else {
                throw FileError(text: "A file with this name is already there.")
            }
            try sync(part)
            try make(root())
            try make(booking)
            try files.moveItem(at: part, to: file)
            for folder in [booking, try root(), try home()] { try sync(folder) }
            return [:]
        }
    }

    private func sizeOf(_ file: URL) throws -> Int? {
        try files.attributesOfItem(atPath: file.path)[.size] as? Int
    }

    @objc func discard(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            try deleteFolder(waiting().appendingPathComponent(nameOf(need(call, "id"))))
            return [:]
        }
    }

    @objc func find(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            let file = try fileOf(call)
            guard files.fileExists(atPath: file.path) else { return [:] }
            return ["address": file.absoluteString, "size": try sizeOf(file) ?? -1]
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            let file = try fileOf(call)
            let isThere = files.fileExists(atPath: file.path)
            if isThere { try files.removeItem(at: file) }
            return ["found": isThere]
        }
    }

    @objc func list(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            let paths = try namesIn(root()).flatMap { booking in
                try namesIn(root().appendingPathComponent(booking)).map { "\(booking)/\($0)" }
            }
            return ["paths": paths]
        }
    }

    private func namesIn(_ folder: URL) throws -> [String] {
        guard files.fileExists(atPath: folder.path) else { return [] }
        return try files.contentsOfDirectory(atPath: folder.path)
    }

    /// One new name takes all files away at once. The next start deletes what stays.
    @objc func deleteAll(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            // A failure in the cache must not keep the tickets behind.
            let report = Result { try deleteFolder(reports) }
            try make(waiting())
            if files.fileExists(atPath: try root().path) {
                try files.moveItem(at: root(), to: waiting().appendingPathComponent(UUID().uuidString))
                try sync(home())
            }
            try? deleteFolder(waiting())
            try report.get()
            return [:]
        }
    }
}
