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
        func button(_ text: String) -> XCUIElement {
            app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@ AND NOT (label CONTAINS[c] 'on the map')", text)).firstMatch
        }
        func tap(_ target: XCUIElement) -> Bool {
            if !target.waitForExistence(timeout: 20) { return false }
            if !target.isHittable { app.swipeUp() }
            if !target.isHittable { return false }
            target.tap()
            return true
        }
        XCTAssertTrue(button("Portugal Sample").waitForExistence(timeout: 80))
        photo("trips")
        if tap(button("Portugal Sample")) {
            XCTAssertTrue(button("Day 1 ").waitForExistence(timeout: 30))
            photo("plan")
            if tap(button("Day 1 ")) {
                XCTAssertTrue(button("EX101").waitForExistence(timeout: 30))
                photo("day")
                if tap(button("EX101")) {
                    let close = app.buttons.matching(NSPredicate(format: "label == 'Close'")).firstMatch
                    XCTAssertTrue(close.waitForExistence(timeout: 20))
                    photo("stop")
                    XCTAssertTrue(tap(close))
                }
            }
            if tap(app.buttons["Budget"]) {
                sleep(3)
                photo("budget")
            }
            if tap(app.buttons["Bookings"]) {
                let flight = button("Flight to Lisbon")
                XCTAssertTrue(flight.waitForExistence(timeout: 30))
                photo("bookings")
                if tap(flight) {
                    _ = find("Departure").waitForExistence(timeout: 15)
                    photo("booking")
                }
            }
        }
        XCTAssertTrue(tap(app.links["Settings"]))
        XCTAssertTrue(find("Restore").waitForExistence(timeout: 30))
        photo("settings")
        let letters = find("Plain letters for names")
        XCTAssertTrue(letters.exists)
        if tap(letters) {
            sleep(2)
            photo("letters")
            XCUIDevice.shared.orientation = .landscapeLeft
            sleep(3)
            photo("side")
            XCUIDevice.shared.orientation = .portrait
        }
    }
}
