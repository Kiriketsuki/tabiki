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
        home.tap()
        let licences = app.links["Open source licences"]
        _ = licences.waitForExistence(timeout: 20)
        for _ in 0..<12 {
            if licences.isHittable { break }
            app.swipeUp()
            sleep(1)
        }
        photo("settings-end")
        guard licences.isHittable else {
            XCTFail("The link to the licences is out of sight.")
            return
        }
        licences.tap()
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
        XCTAssertTrue(licences.isHittable)
    }
}
