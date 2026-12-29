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
        let home = app.links["Settings"]
        guard home.waitForExistence(timeout: 90) else {
            photo("no-settings")
            XCTFail("Settings did not appear.")
            return
        }
        // The bar can appear before the first page finishes loading.
        let intro = find("Look at a made-up trip")
        _ = intro.waitForExistence(timeout: 40)
        sleep(2)
        photo("trips-ready")
        let restore = app.buttons["Restore"]
        for _ in 0..<3 {
            if restore.exists { break }
            guard home.isHittable else { break }
            home.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            if restore.waitForExistence(timeout: 15) { break }
        }
        photo("settings-start")
        guard restore.exists else {
            XCTFail("The tap on Settings did not open the page.")
            return
        }
        let licences = app.links["Open source licences"]
        guard licences.waitForExistence(timeout: 30) else {
            photo("no-licences")
            XCTFail("Settings has no link to the licences.")
            return
        }
        // XCTest can call a link hittable when the bar covers its centre.
        // Keep the tap above the bar and away from the other links.
        let addButton = app.buttons["Add. New trip or import"]
        func linkInView() -> Bool {
            guard licences.exists, addButton.exists else { return false }
            let frame = licences.frame
            return frame.minY >= 0 && frame.maxY < addButton.frame.minY && licences.isHittable
        }
        for _ in 0..<18 {
            if linkInView() { break }
            app.swipeUp()
            sleep(1)
        }
        photo("settings-end")
        guard linkInView() else {
            XCTFail("The link to the licences is out of sight.")
            return
        }
        licences.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        let back = app.buttons["Back to Settings"]
        let part = find("Find a part or licence")
        XCTAssertTrue(back.waitForExistence(timeout: 20))
        XCTAssertTrue(part.waitForExistence(timeout: 30))
        sleep(2)
        photo("licences")
        app.swipeUp()
        sleep(2)
        photo("more-parts")
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(3)
        photo("licences-side")
        XCUIDevice.shared.orientation = .portrait
        sleep(2)
        for _ in 0..<6 {
            if back.isHittable { break }
            app.swipeDown()
            sleep(1)
        }
        guard back.isHittable else {
            photo("missing-back")
            XCTFail("Back to Settings is out of sight.")
            return
        }
        back.tap()
        XCTAssertTrue(licences.waitForExistence(timeout: 20))
        sleep(2)
        photo("licences-back")
        XCTAssertTrue(linkInView())
    }
}
