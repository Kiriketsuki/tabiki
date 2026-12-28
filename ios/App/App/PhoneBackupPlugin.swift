import Capacitor
import Foundation

/// Tells the page that the phone brought the trips back. phone-backup.ts uses it.
///
/// An iPhone tells no app about that. So the app leaves a mark on each phone, and a copy
/// at Apple leaves the mark out. Trips without a mark came from such a copy.
@objc(PhoneBackupPlugin)
public class PhoneBackupPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PhoneBackupPlugin"
    public let jsName = "PhoneBackup"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forgetRestore", returnType: CAPPluginReturnPromise)
    ]

    private let files = FileManager.default
    private var wasRestored = false

    private func home() throws -> URL {
        try files.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    }

    private func leaveMark() throws {
        var mark = try home().appendingPathComponent("this-phone")
        try Data().write(to: mark)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try mark.setResourceValues(values)
    }

    /// This runs before the page opens the database, so a new app has none yet.
    override public func load() {
        do {
            let home = try home()
            let hasTrips = files.fileExists(atPath: home.appendingPathComponent("database/tabiki.db").path)
            let hasMark = files.fileExists(atPath: home.appendingPathComponent("this-phone").path)
            wasRestored = hasTrips && !hasMark
            if !hasTrips && !hasMark { try leaveMark() }
        } catch {
            // The trips are there anyway. Only the words about them are missing.
            CAPLog.print("The app cannot look for its mark:", error.localizedDescription)
        }
    }

    @objc func state(_ call: CAPPluginCall) {
        call.resolve(["wasRestored": wasRestored, "copy": "at-apple"])
    }

    /// The person read the words about the restored trips.
    @objc func forgetRestore(_ call: CAPPluginCall) {
        do {
            try leaveMark()
            wasRestored = false
            call.resolve()
        } catch {
            call.reject(error.localizedDescription)
        }
    }
}
