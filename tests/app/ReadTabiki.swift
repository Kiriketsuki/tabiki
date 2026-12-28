import XCTest

final class ReadTabiki: XCTestCase {
    func testRead() throws {
        let app = XCUIApplication()
        app.launch()
        let words = app.descendants(matching: .any)
        func find(_ text: String) -> XCUIElement {
            words.matching(NSPredicate(format: "label CONTAINS[c] %@", text)).firstMatch
        }
        func photo(_ name: String) {
            let screenshot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            screenshot.name = name
            screenshot.lifetime = .keepAlways
            add(screenshot)
            let tree = XCTAttachment(string: app.debugDescription)
            tree.name = name + "-tree"
            tree.lifetime = .keepAlways
            add(tree)
        }
        func tap(_ text: String) -> Bool {
            let target = words.matching(NSPredicate(format: "label CONTAINS[c] %@ AND NOT (label CONTAINS[c] 'on the map')",text)).firstMatch
            if !target.waitForExistence(timeout: 30) { return false }
            if !target.isHittable {
                app.swipeUp()
            }
            if !target.isHittable { return false }
            target.tap()
            return true
        }
        _ = find("Portugal Sample").waitForExistence(timeout: 80)
        photo("trips")
        if tap("Portugal Sample") {
            _ = find("Day 1").waitForExistence(timeout: 30)
            photo("plan")
            if tap("Day 1") {
                _ = find("Arrive in Lisbon").waitForExistence(timeout: 30)
                photo("day")
                if tap("Arrive in Lisbon") {
                    _ = find("Close").waitForExistence(timeout: 15)
                    photo("stop")
                    _ = tap("Close")
                }
            }
            if tap("Bookings") {
                _ = find("Flight to Lisbon").waitForExistence(timeout: 30)
                photo("bookings")
            }
            if tap("Budget") {
                sleep(3)
                photo("budget")
            }
        }
        if tap("Settings") {
            _ = find("Restore").waitForExistence(timeout: 30)
            photo("settings")
        }
        XCTAssertTrue(find("Settings").exists)
    }
}
