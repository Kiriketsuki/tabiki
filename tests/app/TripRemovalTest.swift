import Foundation

/// Exercise the same private folders as the iPhone, under a new temporary root.
@main enum TripRemovalTest {
    static let files = FileManager.default
    static let sample = Data([1, 2, 3])
    static let later = Data([4, 5, 6])

    static func check(_ result: Bool, _ message: String) {
        if !result { fatalError(message) }
    }

    struct Phone {
        let home: URL
        var database: URL { home.appendingPathComponent("database/tabiki.db") }
        var ticket: URL { home.appendingPathComponent("tickets/booking/file") }
        var waiting: URL { home.appendingPathComponent("tickets-waiting") }
        var mark: URL { home.appendingPathComponent("on-this-phone/trip-removal") }
        var device: URL { home.appendingPathComponent("this-phone") }
        var work: TripRemoval { TripRemoval(home: home) }

        init() throws {
            home = TripRemovalTest.files.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try TripRemovalTest.files.createDirectory(at: home, withIntermediateDirectories: false)
            try TripRemovalTest.files.createDirectory(at: database.deletingLastPathComponent(), withIntermediateDirectories: false)
            try TripRemoval.make(ticket.deletingLastPathComponent())
            try TripRemoval.make(mark.deletingLastPathComponent())
            try Data().write(to: device)
            try TripRemovalTest.sample.write(to: ticket)
            try TripRemovalTest.sample.write(to: database)
        }

        func start() throws -> String? {
            let answer = try work.beforeOpen()
            if try !TripRemoval.present(database) { try Data().write(to: database) }
            return answer
        }

        func replace() throws {
            try TripRemovalTest.later.write(to: database)
            try TripRemoval.make(ticket.deletingLastPathComponent())
            try TripRemovalTest.later.write(to: ticket)
        }

        func intact() throws {
            try TripRemovalTest.check(Data(contentsOf: database) == TripRemovalTest.later, "A replacement database changed.")
            try TripRemovalTest.check(Data(contentsOf: ticket) == TripRemovalTest.later, "A replacement ticket changed.")
        }
    }

    static func interrupted(_ stage: String, replacement: Bool) throws {
        let phone = try Phone()
        defer { try? files.removeItem(at: phone.home) }
        let id = UUID().uuidString.lowercased()
        let active = UUID().uuidString.lowercased()
        let first = stage == "INTENT"
        let fields = first ? "0 \(active) END" : "\(id) - KEEP"
        try Data("2 \(stage) \(id) \(id) \(fields)".utf8).write(to: phone.mark)
        try files.removeItem(at: phone.database)
        if replacement { try phone.replace() }
        let pending = try phone.start()
        let choice = try phone.work.choices(active)
        let kept = first && replacement
        check(choice.signInId == (kept ? active : "-"), "The checkbox changed at a stop.")
        check(choice.generation == (kept ? "0" : id), "The generation changed at a stop.")
        if replacement {
            if stage == "REMOVED" || stage == "CHECK" {
                check(pending == id, "Missing reference check.")
                try phone.work.checked("old")
                try check(phone.start() == id, "An old reply cleared the check.")
                try phone.work.checked(id)
            } else {
                check(pending == nil, "No reference check was due.")
            }
            try check(phone.start() == nil, "The check ran twice.")
            try phone.intact()
        } else if stage == "INTENT" || stage == "REMOVED" {
            let moved = phone.waiting.appendingPathComponent(id + "/booking/file")
            try check(Data(contentsOf: moved) == sample, "The old ticket did not move.")
            try phone.replace()
            try check(phone.start() == nil, "A finished move came back.")
            try phone.intact()
        } else {
            try check(Data(contentsOf: phone.ticket) == sample, "A missing database alone lost a ticket.")
        }
    }

    static func retry() throws {
        let phone = try Phone()
        defer { try? files.removeItem(at: phone.home) }
        try Data().write(to: phone.waiting)
        for suffix in ["-journal", "-wal", "-shm"] {
            try sample.write(to: URL(fileURLWithPath: phone.database.path + suffix))
        }
        var closed = false
        let completed = try phone.work.delete(phone.work.choices("-").revision, false) { closed = true }
        check(closed && !completed, "A failed move went unnoticed.")
        for suffix in ["-journal", "-wal", "-shm"] {
            let path = URL(fileURLWithPath: phone.database.path + suffix)
            try check(!TripRemoval.present(path), "A side file stayed.")
        }
        try files.removeItem(at: phone.waiting)
        try check(phone.start() == nil, "The retry failed.")
        try check(!TripRemoval.present(phone.ticket), "The old ticket stayed.")
        try phone.replace()
        try check(phone.start() == nil, "A finished move came back.")
        try phone.intact()
        try check(phone.work.delete(phone.work.choices(nil).revision, false, {}) == true, "A second deletion failed.")
    }

    static func preserve() throws {
        let phone = try Phone()
        defer { try? files.removeItem(at: phone.home) }
        try files.removeItem(at: phone.database)
        try check(phone.start() == nil, "No removal was requested.")
        try check(Data(contentsOf: phone.ticket) == sample, "A missing database alone lost a ticket.")
        try phone.replace()
        try Data("1 REMOVED broken".utf8).write(to: phone.mark)
        let damaged = phone.work
        try check(damaged.beforeOpen() == nil && damaged.skipCleanup, "The record is not valid.")
        try check(phone.start() == nil, "An invalid record armed a later start.")
        try phone.work.requireWritable()
        let full = NSError(domain: NSCocoaErrorDomain, code: NSFileWriteOutOfSpaceError)
        check(TripRemoval.outOfSpace(full), "The phone did not report a full disk.")
        check(TripRemoval.outOfSpace(POSIXError(.ENOSPC)), "The folder flush did not report a full disk.")
        check(!TripRemoval.outOfSpace(POSIXError(.EACCES)), "A permission error allowed a retry.")
        try phone.intact()
        try files.removeItem(at: phone.device)
        let id = UUID().uuidString.lowercased()
        try Data("2 REMOVED \(id) \(id) \(id) - KEEP".utf8).write(to: phone.mark)
        try check(phone.start() == nil, "A phone restore must skip cleanup.")
        try phone.intact()
    }

    static func choices() throws {
        let phone = try Phone()
        defer { try? files.removeItem(at: phone.home) }
        let a = UUID().uuidString.lowercased()
        let b = UUID().uuidString.lowercased()
        let first = try phone.work.choices(a)
        try check(phone.work.choices(b).signInId == a, "The upgrade ran twice.")
        let spare = phone.mark.deletingLastPathComponent().appendingPathComponent("removal-spare")
        try check(Data(contentsOf: spare).count == 16384, "No reserve at the first start.")
        try files.removeItem(at: spare)
        try Data([7]).write(to: spare)
        let out = try phone.work.select(first.revision, "-")
        try check(Data(contentsOf: spare).count == 16384, "The sign-out did not replace the reserve.")
        try check(phone.work.confirm().revision == out.revision, "The phone lost the sign-out.")
        let second = try phone.work.select(out.revision, b)
        do {
            _ = try phone.work.select(first.revision, "-")
            fatalError("An old page signed out a later planner.")
        } catch {}
        try check(phone.work.choices(a).signInId == b, "An old page changed the planner.")
        let ended = try phone.work.select(second.revision, "-")
        _ = try phone.start()
        _ = try phone.start()
        try check(phone.work.choices(a).signInId == "-", "The older sign-in came back.")
        let later = try phone.work.select(ended.revision, UUID().uuidString.lowercased())
        try check(phone.work.delete(later.revision, false, {}), "The first delete did not finish.")
        _ = try phone.start()
        let kept = try phone.work.choices(nil)
        check(kept.signInId == later.signInId && kept.generation != later.generation, "A sign-in changed.")
        try check(phone.work.delete(kept.revision, true, {}), "The second delete did not finish.")
        _ = try phone.start()
        let gone = try phone.work.choices(a)
        check(gone.signInId == "-" && gone.generation != kept.generation, "The second choice was lost.")
        let current = try phone.work.select(gone.revision, b)
        _ = try phone.start()
        try check(phone.work.choices(a).revision == current.revision, "The second checkbox ran twice.")
        try Data("broken".utf8).write(to: phone.mark)
        _ = try phone.start()
        try check(phone.work.choices(a).signInId == "-", "Damage restored a sign-in.")
        try phone.work.requireWritable()
    }

    static func main() throws {
        try TripRemoval.locked {
            for stage in ["INTENT", "REMOVED", "CHECK", "RETIRED"] {
                try interrupted(stage, replacement: true)
                try interrupted(stage, replacement: false)
            }
            try retry()
            try preserve()
            try choices()
        }
        print("The iPhone kept later trips and recovered the old tickets.")
    }
}
