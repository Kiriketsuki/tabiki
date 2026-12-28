import Capacitor
import Foundation
import UIKit

/// Tells the page that the phone brought the trips back. phone-backup.ts uses it.
///
/// An iPhone tells no app about that. So the app leaves a mark on each phone, and a copy
/// at Apple leaves the mark out. Trips without a mark came from such a copy.
///
/// Only the database may go into a copy. The map, the sign-in and the settings are in the
/// folders of the web view, and WebKit puts them back into the copy after 24 hours
/// (NetworkStorageManager.cpp). So this part keeps the folders above them out, again and
/// again.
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

    private func keepOut(_ place: URL) throws {
        var place = place
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try place.setResourceValues(values)
    }

    /// Names only what may go, so that a new folder of the system stays out too.
    @objc private func keepAllButTheTripsOut() {
        do {
            let home = try home()
            let library = home.deletingLastPathComponent()
            let documents = try files.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            let places = try files.contentsOfDirectory(at: library, includingPropertiesForKeys: nil)
                + files.contentsOfDirectory(at: home, includingPropertiesForKeys: nil) + [documents]
            for place in places where !["Application Support", "database"].contains(place.lastPathComponent) {
                do {
                    try keepOut(place)
                } catch {
                    CAPLog.print("This can go into a copy:", place.lastPathComponent, error.localizedDescription)
                }
            }
        } catch {
            CAPLog.print("The app cannot look what goes into a copy:", error.localizedDescription)
        }
    }

    private func leaveMark() throws {
        let mark = try home().appendingPathComponent("this-phone")
        try Data().write(to: mark)
        try keepOut(mark)
    }

    /// This runs before the page opens the database, so a new app has none yet.
    override public func load() {
        // At the first start, WebKit makes its folders only after this.
        NotificationCenter.default.addObserver(
            self, selector: #selector(keepAllButTheTripsOut),
            name: UIApplication.didEnterBackgroundNotification, object: nil
        )
        keepAllButTheTripsOut()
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
