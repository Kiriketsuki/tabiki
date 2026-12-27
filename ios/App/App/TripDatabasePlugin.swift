import Capacitor
import Foundation
import SQLite3

/// SQLite copies a text at once, because Swift frees it after the call.
private let copyText = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

private struct DatabaseError: Error {
    let text: String
}

/// The database of the trips. It has one connection and one line of work, and it runs
/// each statement exactly as the pages send it. PhoneSqliteAdapter.ts holds all rules.
@objc(TripDatabasePlugin)
public class TripDatabasePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripDatabasePlugin"
    public let jsName = "TripDatabase"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "run", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "delete", returnType: CAPPluginReturnPromise)
    ]

    private let line = DispatchQueue(label: "app.tabiki.trip-database")
    private var connection: OpaquePointer?

    private func inLine(_ call: CAPPluginCall, _ work: @escaping () throws -> [String: Any]) {
        line.async {
            do {
                call.resolve(try work())
            } catch let error as DatabaseError {
                call.reject(error.text)
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    /// iPhone and Android make no copy of the trips until the owner decides (#12).
    private func folder() throws -> URL {
        var folder = try FileManager.default.url(
            for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
        ).appendingPathComponent("database", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        return folder
    }

    private func lastError() -> DatabaseError {
        DatabaseError(text: connection.map { String(cString: sqlite3_errmsg($0)) } ?? "The database is not open.")
    }

    /// SQLite takes back a half transaction when its connection closes.
    private func closeConnection() {
        sqlite3_close_v2(connection)
        connection = nil
    }

    /// A page that starts again must not find the half save of the page before it.
    @objc func open(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            closeConnection()
            let path = try folder().appendingPathComponent("tabiki.db").path
            let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
            guard sqlite3_open_v2(path, &connection, flags, nil) == SQLITE_OK else {
                let error = lastError()
                closeConnection()
                throw error
            }
            return [:]
        }
    }

    @objc func run(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            guard connection != nil else { throw DatabaseError(text: "The database is not open.") }
            guard let sql = call.getString("sql") else { throw DatabaseError(text: "The statement is missing.") }
            var statement: OpaquePointer?
            guard sqlite3_prepare_v2(connection, sql, -1, &statement, nil) == SQLITE_OK else { throw lastError() }
            defer { sqlite3_finalize(statement) }
            for (index, value) in (call.getArray("values") ?? []).enumerated() {
                try bind(statement, Int32(index + 1), value)
            }
            return try rows(of: statement)
        }
    }

    @objc func delete(_ call: CAPPluginCall) {
        inLine(call) { [self] in
            closeConnection()
            try FileManager.default.removeItem(at: folder())
            return [:]
        }
    }

    private func bind(_ statement: OpaquePointer?, _ place: Int32, _ value: Any) throws {
        let result: Int32
        switch value {
        case is NSNull:
            result = sqlite3_bind_null(statement, place)
        case let text as String:
            result = sqlite3_bind_text(statement, place, text, Int32(text.utf8.count), copyText)
        case let number as NSNumber where CFNumberIsFloatType(number):
            result = sqlite3_bind_double(statement, place, number.doubleValue)
        case let number as NSNumber:
            result = sqlite3_bind_int64(statement, place, number.int64Value)
        default:
            throw DatabaseError(text: "Value \(place) has a wrong type.")
        }
        guard result == SQLITE_OK else { throw lastError() }
    }

    private func rows(of statement: OpaquePointer?) throws -> [String: Any] {
        let count = sqlite3_column_count(statement)
        let columns = (0..<count).map { String(cString: sqlite3_column_name(statement, $0)) }
        var rows: [[Any]] = []
        while true {
            switch sqlite3_step(statement) {
            case SQLITE_ROW:
                rows.append(try (0..<count).map { try value(statement, $0) })
            case SQLITE_DONE:
                return ["columns": columns, "rows": rows]
            default:
                throw lastError()
            }
        }
    }

    private func value(_ statement: OpaquePointer?, _ index: Int32) throws -> Any {
        switch sqlite3_column_type(statement, index) {
        case SQLITE_NULL:
            return NSNull()
        case SQLITE_INTEGER:
            return sqlite3_column_int64(statement, index)
        case SQLITE_FLOAT:
            return sqlite3_column_double(statement, index)
        case SQLITE_TEXT:
            return String(cString: sqlite3_column_text(statement, index))
        default:
            throw DatabaseError(text: "Column \(index) holds bytes, which no table of Tabiki has.")
        }
    }
}
