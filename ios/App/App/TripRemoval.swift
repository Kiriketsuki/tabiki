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

    private static func random() -> String { UUID().uuidString.lowercased() }

    private static func randomId(_ value: String) -> Bool {
        guard let id = UUID(uuidString: value), id.uuidString.lowercased() == value else { return false }
        return id.uuid.6 >> 4 == 4 && id.uuid.8 >> 6 == 2
    }

    /// The record contains only random names. A sign-out has a revision of its own.
    struct Choice {
        let revision: String
        let generation: String
        let signInId: String

        init(_ revision: String, _ generation: String, _ signInId: String) throws {
            guard TripRemoval.randomId(revision),
                  generation == "0" || generation == "?" || TripRemoval.randomId(generation),
                  signInId == "-" || TripRemoval.randomId(signInId) else { throw Failure.damaged }
            self.revision = revision
            self.generation = generation
            self.signInId = signInId
        }
    }

    private struct Note {
        let stage: Stage
        let id: String
        let choice: Choice
        let signOut: Bool

        init(_ stage: Stage, _ id: String, _ choice: Choice, _ signOut: Bool = false) throws {
            guard TripRemoval.randomId(id), !signOut || stage == .intent else { throw Failure.damaged }
            self.stage = stage
            self.id = id
            self.choice = choice
            self.signOut = signOut
        }

        var text: String {
            ["2", stage.rawValue, id, choice.revision, choice.generation, choice.signInId,
             signOut ? "END" : "KEEP"].joined(separator: " ")
        }

        func next(_ next: Stage) throws -> Note {
            if stage == .intent && next == .removed {
                // This is the one transition that applies the checkbox and starts a new set of notes.
                return try Note(next, id, Choice(id, id, signOut ? "-" : choice.signInId))
            }
            return try Note(next, id, choice)
        }
    }

    private func read() throws -> Note? {
        guard try Self.present(mark) else { return nil }
        let details = try files.attributesOfItem(atPath: mark.path)
        guard details[.type] as? FileAttributeType == .typeRegular,
              let count = details[.size] as? NSNumber else { throw Failure.unfinished }
        guard count.intValue <= 192,
              let text = String(data: try Data(contentsOf: mark), encoding: .ascii) else { throw Failure.damaged }
        let parts = text.components(separatedBy: " ")
        guard parts.count == 7, let stage = Stage(rawValue: parts[1]) else { throw Failure.damaged }
        let choice = try Choice(parts[3], parts[4], parts[5])
        let note = try Note(stage, parts[2], choice, parts[6] == "END")
        guard note.text == text else { throw Failure.damaged }
        return note
    }

    private func save(_ note: Note) throws {
        try Self.make(folder)
        let next = folder.appendingPathComponent("trip-removal-next")
        try Data(note.text.utf8).write(to: next)
        try Self.sync(next)
        guard rename(next.path, mark.path) == 0 else { throw Self.fileError() }
        try Self.sync(folder)
        try Self.sync(home)
    }

    /// An intent beside its original database had no effect. A retry can replace it.
    private func current() throws -> Note? {
        guard try Self.present(database) else { throw Failure.unfinished }
        guard let note = try read() else { return nil }
        if note.stage == .removed { throw Failure.unfinished }
        if note.stage == .intent { return try note.next(.retired) }
        return note
    }

    func choices(_ adopt: String?) throws -> Choice {
        if let note = try current() { return note.choice }
        guard let adopt else { throw Failure.unfinished }
        let first = try Choice(Self.random(), "0", Self.present(device) ? adopt : "-")
        return try saveChoice(Note(.retired, Self.random(), first))
    }

    private func saveChoice(_ note: Note) throws -> Choice {
        do {
            try remove(spare)
            try save(note)
            try? reserve()
        } catch {
            if Self.outOfSpace(error) { throw Full() }
            throw error
        }
        return note.choice
    }

    /// A lost answer can follow a rename but precede the last folder flush.
    func confirm() throws -> Choice {
        let saved = try choices(nil)
        try Self.sync(folder)
        try Self.sync(home)
        try? reserve()
        return saved
    }

    private func expected(_ revision: String?) throws -> Note {
        guard let note = try current(), note.choice.revision == revision else { throw Failure.unfinished }
        return note
    }

    func select(_ revision: String?, _ signInId: String?) throws -> Choice {
        guard let signInId else { throw Failure.unfinished }
        let note = try expected(revision)
        let updated = try Choice(Self.random(), note.choice.generation, signInId)
        return try saveChoice(Note(note.stage, note.id, updated))
    }

    func delete(_ revision: String?, _ signOut: Bool, _ close: () -> Void) throws -> Bool {
        let intent = try Note(.intent, Self.random(), expected(revision).choice, signOut)
        do {
            try remove(spare)
            try save(intent)
        } catch {
            if Self.outOfSpace(error) { throw Full() }
            throw error
        }
        close()
        try remove(database)
        do {
            try retire(intent)
            return true
        } catch {
            // The trips are gone. The person still needs to hear that files stayed.
            return false
        }
    }

    func beforeOpen() throws -> String? {
        let note: Note?
        do {
            note = try read()
        } catch Failure.damaged {
            // Only replace bytes we could actually read. This never moves a ticket.
            skipCleanup = true
            try? save(Note(.retired, Self.random(), Choice(Self.random(), "?", "-")))
            return nil
        } catch {
            skipCleanup = true
            return nil
        }
        guard let note, note.stage != .retired else {
            try? reserve()
            return nil
        }
        let stage = note.stage
        let id = note.id
        let exists = try Self.present(database)
        do {
            skipCleanup = try !Self.present(device)
            if skipCleanup && !exists && stage == .intent {
                // A restored phone may not move files. It still honors a confirmed sign-out.
                let safe = try Choice(Self.random(), "?", note.signOut ? "-" : note.choice.signInId)
                try save(Note(.retired, id, safe))
                return nil
            }
            if skipCleanup || (stage == .intent && exists) || (stage == .check && !exists) {
                skipCleanup = true
                try save(note.next(.retired))
                return nil
            }
            if exists {
                if stage == .removed { try save(note.next(.check)) }
                return id
            }
            do {
                try retire(note)
                return nil
            } catch {
                guard let latest = try read(), latest.stage == .removed, latest.id == id else { throw error }
                try save(latest.next(.check))
                return id
            }
        } catch {
            if !exists { throw error }
            skipCleanup = true
            return nil
        }
    }

    private func retire(_ started: Note) throws {
        var note = started
        guard try !Self.present(database) else { throw Failure.unfinished }
        for suffix in ["-journal", "-wal", "-shm"] {
            try remove(URL(fileURLWithPath: database.path + suffix))
        }
        try Self.sync(database.deletingLastPathComponent())
        if note.stage == .intent {
            note = try note.next(.removed)
            try save(note)
        }
        let tickets = home.appendingPathComponent("tickets", isDirectory: true)
        let waiting = home.appendingPathComponent("tickets-waiting", isDirectory: true)
        if try Self.present(tickets) {
            try Self.make(waiting)
            let old = waiting.appendingPathComponent(note.id, isDirectory: true)
            guard try !Self.present(old), try !Self.present(database),
                  rename(tickets.path, old.path) == 0 else { throw Failure.unfinished }
            moved = old
        }
        if try Self.present(waiting) { try Self.sync(waiting) }
        try Self.sync(home)
        try save(note.next(.retired))
    }

    func checked(_ id: String?) throws {
        if let note = try read(), note.stage == .check, note.id == id {
            try save(note.next(.retired))
        }
    }

    func requireWritable() throws {
        guard try Self.present(database) else { throw Failure.unfinished }
        guard let note = try read() else { return }
        if note.stage == .removed { throw Failure.unfinished }
        // A failed folder flush can leave the intent beside the original database.
        if note.stage == .intent { try save(note.next(.retired)) }
    }
}
