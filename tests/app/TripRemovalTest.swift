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
        try Data("1 \(stage) \(id)".utf8).write(to: phone.mark)
        try files.removeItem(at: phone.database)
        if replacement { try phone.replace() }
        let pending = try phone.start()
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
        let completed = try phone.work.delete { closed = true }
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
        try check(phone.work.delete({}) == true, "A second deletion failed.")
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
        try Data("1 REMOVED \(UUID().uuidString.lowercased())".utf8).write(to: phone.mark)
        try check(phone.start() == nil, "A phone restore must skip cleanup.")
        try phone.intact()
    }

    static func main() throws {
        try TripRemoval.locked {
            for stage in ["INTENT", "REMOVED", "CHECK", "RETIRED"] {
                try interrupted(stage, replacement: true)
                try interrupted(stage, replacement: false)
            }
            try retry()
            try preserve()
        }
        print("The iPhone kept later trips and recovered the old tickets.")
    }
}
