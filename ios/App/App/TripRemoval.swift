import Foundation
import Darwin

/// Only a confirmed delete can remove a database. A later start can retire the
/// old tickets before a new database opens. A replacement always needs a row check.
final class TripRemoval {
    private static let gate = NSLock()

    /// Both worker queues use this. Never wait for another queue or a reply inside it.
    static func locked<T>(_ work: () throws -> T) rethrows -> T {
        gate.lock()
        defer { gate.unlock() }
        return try work()
    }

    private enum Failure: Error { case unfinished, damaged }
    struct Full: Error {}

    private static func fileError() -> POSIXError {
        POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO)
    }

    static func outOfSpace(_ error: Error) -> Bool {
        let fault = error as NSError
        if fault.domain == NSCocoaErrorDomain && fault.code == NSFileWriteOutOfSpaceError { return true }
        if fault.domain == NSPOSIXErrorDomain && [Int(ENOSPC), Int(EDQUOT)].contains(fault.code) { return true }
        if let cause = fault.userInfo[NSUnderlyingErrorKey] as? NSError { return outOfSpace(cause) }
        return false
    }
    private let files = FileManager.default
    private let home: URL
    private let database: URL
    private let folder: URL
    private let mark: URL
    private let spare: URL
    private let device: URL
    private(set) var moved: URL?
    private(set) var skipCleanup = false

    init(home: URL) {
        self.home = home
        database = home.appendingPathComponent("database/tabiki.db")
        folder = home.appendingPathComponent("on-this-phone", isDirectory: true)
        mark = folder.appendingPathComponent("trip-removal")
        spare = folder.appendingPathComponent("removal-spare")
        device = home.appendingPathComponent("this-phone")
    }

    convenience init() throws {
        let home = try FileManager.default.url(
            for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
        )
        self.init(home: home)
    }

    static func present(_ file: URL) throws -> Bool {
        var info = stat()
        if lstat(file.path, &info) == 0 { return true }
        if errno == ENOENT { return false }
        throw Failure.unfinished
    }

    private func remove(_ file: URL) throws {
        guard unlink(file.path) == 0 || errno == ENOENT else { throw Self.fileError() }
    }

    static func make(_ folder: URL) throws {
        var folder = folder
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
    }

    static func sync(_ file: URL) throws {
        let handle = Darwin.open(file.path, O_RDONLY)
        guard handle >= 0 else { throw fileError() }
        defer { close(handle) }
        guard fcntl(handle, F_FULLFSYNC) == 0 || fsync(handle) == 0 else { throw fileError() }
    }

    private func reserve() throws {
        guard try !Self.present(spare) else { return }
        try Self.make(folder)
        try Data(repeating: 0, count: 16384).write(to: spare)
        try Self.sync(spare)
    }

    private enum Stage: String {
        case intent = "INTENT", removed = "REMOVED", check = "CHECK", retired = "RETIRED"
    }

    private func read() throws -> (Stage, String)? {
        guard try Self.present(mark) else { return nil }
        let details = try files.attributesOfItem(atPath: mark.path)
        guard details[.type] as? FileAttributeType == .typeRegular,
              let count = details[.size] as? NSNumber else { throw Failure.unfinished }
        guard count.intValue <= 80,
              let text = String(data: try Data(contentsOf: mark), encoding: .ascii) else { throw Failure.damaged }
        let parts = text.components(separatedBy: " ")
        guard parts.count == 3, parts[0] == "1", let stage = Stage(rawValue: parts[1]),
              UUID(uuidString: parts[2])?.uuidString.lowercased() == parts[2] else { throw Failure.damaged }
        return (stage, parts[2])
    }

    private func save(_ stage: Stage, _ id: String) throws {
        try Self.make(folder)
        let next = folder.appendingPathComponent("trip-removal-next")
        try Data("1 \(stage.rawValue) \(id)".utf8).write(to: next)
        try Self.sync(next)
        guard rename(next.path, mark.path) == 0 else { throw Self.fileError() }
        try Self.sync(folder)
        try Self.sync(home)
    }

    func delete(_ close: () -> Void) throws -> Bool {
        let id = UUID().uuidString.lowercased()
        do {
            try remove(spare)
            try save(.intent, id)
        } catch {
            if Self.outOfSpace(error) { throw Full() }
            throw error
        }
        close()
        try remove(database)
        do {
            try retire(.intent, id)
            return true
        } catch {
            // The trips are gone. The person still needs to hear that files stayed.
            return false
        }
    }

    func beforeOpen() throws -> String? {
        let note: (Stage, String)?
        do {
            note = try read()
        } catch Failure.damaged {
            // Only replace bytes we could actually read. This never moves a ticket.
            skipCleanup = true
            try? save(.retired, UUID().uuidString.lowercased())
            return nil
        } catch {
            skipCleanup = true
            return nil
        }
        guard let (stage, id) = note, stage != .retired else {
            try? reserve()
            return nil
        }
        let exists = try Self.present(database)
        do {
            skipCleanup = try !Self.present(device)
            if skipCleanup || (stage == .intent && exists) || (stage == .check && !exists) {
                skipCleanup = true
                try save(.retired, id)
                return nil
            }
            if exists {
                if stage == .removed { try save(.check, id) }
                return id
            }
            do {
                try retire(stage, id)
                return nil
            } catch {
                guard let (latest, again) = try read(), latest == .removed, again == id else { throw error }
                try save(.check, id)
                return id
            }
        } catch {
            if !exists { throw error }
            skipCleanup = true
            return nil
        }
    }

    private func retire(_ stage: Stage, _ id: String) throws {
        guard try !Self.present(database) else { throw Failure.unfinished }
        for suffix in ["-journal", "-wal", "-shm"] {
            try remove(URL(fileURLWithPath: database.path + suffix))
        }
        try Self.sync(database.deletingLastPathComponent())
        if stage == .intent { try save(.removed, id) }
        let tickets = home.appendingPathComponent("tickets", isDirectory: true)
        let waiting = home.appendingPathComponent("tickets-waiting", isDirectory: true)
        if try Self.present(tickets) {
            try Self.make(waiting)
            let old = waiting.appendingPathComponent(id, isDirectory: true)
            guard try !Self.present(old), try !Self.present(database),
                  rename(tickets.path, old.path) == 0 else { throw Failure.unfinished }
            moved = old
        }
        if try Self.present(waiting) { try Self.sync(waiting) }
        try Self.sync(home)
        try save(.retired, id)
    }

    func checked(_ id: String?) throws {
        if let (stage, current) = try read(), stage == .check, current == id {
            try save(.retired, current)
        }
    }

    func requireWritable() throws {
        guard try Self.present(database) else { throw Failure.unfinished }
        guard let (stage, id) = try read() else { return }
        if stage == .removed { throw Failure.unfinished }
        // A failed folder flush can leave the intent beside the original database.
        if stage == .intent { try save(.retired, id) }
    }
}
