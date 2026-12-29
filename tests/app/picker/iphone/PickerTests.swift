import XCTest

/// The file taps belong to the system. No file is assigned to a web field in this walk.
final class PickerTests: XCTestCase {
    private let limit: TimeInterval = 120

    @MainActor private func picture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = "picker-" + name
        image.lifetime = .keepAlways
        add(image)
    }

    @MainActor func testChooseFiles() {
        continueAfterFailure = false
        let samples = XCUIApplication()
        samples.launch()
        XCTAssertTrue(samples.staticTexts["Three files ready"].waitForExistence(timeout: limit))
        let app = XCUIApplication(bundleIdentifier: tabikiID)
        app.launch()
        let web = app.webViews.firstMatch

        func named(_ root: XCUIElement, _ words: String) -> XCUIElement {
            let label = NSPredicate(format: "label ==[c] %@ OR identifier ==[c] %@", words, words)
            return root.descendants(matching: .any).matching(label).firstMatch
        }

        func starts(_ root: XCUIElement, _ words: String) -> XCUIElement {
            let label = NSPredicate(format: "label BEGINSWITH[c] %@", words)
            return root.descendants(matching: .any).matching(label).firstMatch
        }

        func tap(_ item: XCUIElement, _ name: String) {
            XCTAssertTrue(item.waitForExistence(timeout: limit), "Missing " + name)
            XCTAssertTrue(item.isEnabled, "The phone disabled " + name)
            item.tap()
        }

        // On launch, WebKit can report a button before the page settles.
        func openAfterLaunch(_ item: XCUIElement, _ name: String) {
            XCTAssertTrue(starts(web, "No signal.").waitForExistence(timeout: limit))
            let clock = ProcessInfo.processInfo
            let deadline = clock.systemUptime + limit
            var previous = CGRect.null
            var since = clock.systemUptime
            while clock.systemUptime < deadline {
                let frame = item.exists && item.isEnabled && item.isHittable ? item.frame : .null
                if frame != previous {
                    previous = frame
                    since = clock.systemUptime
                } else if !frame.isEmpty && clock.systemUptime - since >= 3 {
                    // Tap the space to the right of the words. A slow touch can select text.
                    item.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
                    return
                }
                RunLoop.current.run(until: Date().addingTimeInterval(0.25))
            }
            XCTFail("The page did not settle for " + name)
        }

        func button(_ title: String) {
            tap(web.buttons[title], title)
        }

        // Files leaves the web view in the tree. "Trip file" and "Trips" belong to that page.
        func entry(_ names: String...) -> XCUIElement {
            let kinds = [XCUIElement.ElementType.collectionView.rawValue, XCUIElement.ElementType.table.rawValue]
            let lists = app.descendants(matching: .any).matching(NSPredicate(format: "elementType IN %@", kinds))
            // Files can hide the extension and append the size or date to the label.
            let labels = names.map { name in
                NSPredicate(format: "label ==[c] %@ OR label BEGINSWITH[c] %@ OR label BEGINSWITH[c] %@",
                            name, name + ",", name + "\n")
            }
            let matches = NSCompoundPredicate(orPredicateWithSubpredicates: labels)
            return lists.descendants(matching: .any).matching(matches).firstMatch
        }

        let close = app.navigationBars.buttons.matching(NSPredicate(format: "label IN %@", ["Cancel", "Close"])).firstMatch
        func show(_ action: String, afterLaunch: Bool = false) {
            if afterLaunch {
                openAfterLaunch(web.buttons[action], action)
            } else {
                button(action)
            }
            // A field that also accepts pictures can offer the camera and photo library first.
            let list = ["Choose File", "Choose Files", "Choose from Files", "Choose a File"]
            let menu = app.buttons.matching(NSPredicate(format: "label IN %@", list)).firstMatch
            if menu.waitForExistence(timeout: 5) {
                XCTAssertEqual(action, "Add a file", "Trip import must open Files directly")
                menu.tap()
            }
            XCTAssertTrue(close.waitForExistence(timeout: limit), "Files did not open")
        }

        func choose(_ filename: String, from action: String, without result: String, afterLaunch: Bool = false) {
            show(action, afterLaunch: afterLaunch)
            tap(close, "Cancel")
            XCTAssertTrue(close.waitForNonExistence(timeout: limit), "Files did not close after Cancel")
            XCTAssertTrue(web.buttons[action].waitForExistence(timeout: limit))
            XCTAssertFalse(named(web, result).exists, "Cancel chose a file")
            show(action)
            // Files remembers the folder. On the first start it can show Recents.
            let name = (filename as NSString).deletingPathExtension
            let file = entry(filename, name)
            let folder = entry("Travel Samples")
            let local = entry("On My iPhone")
            if !file.waitForExistence(timeout: 3) && !folder.exists && !local.exists {
                let browse = app.tabBars.buttons["Browse"]
                tap(browse, "Browse")
                // Browse can return to the last folder. Check for the file again.
                if !file.waitForExistence(timeout: 3) && !folder.exists && !local.exists {
                    tap(browse, "Browse")
                }
            }
            if !file.exists {
                if !folder.exists { tap(local, "On My iPhone") }
                tap(folder, "Travel Samples")
            }
            XCTAssertTrue(file.waitForExistence(timeout: limit), "Files hid " + name)
            picture(name)
            tap(file, name)
            // Some versions mark the file and require a separate confirmation.
            let open = app.buttons["Open"]
            if open.waitForExistence(timeout: 3) && open.isEnabled && open.isHittable { open.tap() }
            XCTAssertTrue(named(web, result).waitForExistence(timeout: limit), "Tabiki did not receive " + name)
        }

        func booking() {
            tap(named(web, "Bookings"), "Bookings")
            tap(starts(web, "Flight to Lisbon"), "Flight to Lisbon")
        }

        choose("trip.trkip", from: "Choose a file", without: "Portugal Sample", afterLaunch: true)
        XCTAssertTrue(web.buttons["Import"].isEnabled)
        button("Back")
        choose("week.zip", from: "Choose a file", without: "Portugal Sample")
        button("Import")
        booking()
        choose("ticket.pdf", from: "Add a file", without: "Open ticket.pdf")
        XCTAssertTrue(named(web, "Ready for offline use.").waitForExistence(timeout: limit))
        app.terminate()
        app.launch()
        // The map button only scrolls to the trip. Open the row in the journal.
        let row = NSPredicate(format: "label CONTAINS[c] %@ AND NOT (label CONTAINS[c] %@)",
                              "Portugal Sample", "on the map")
        openAfterLaunch(web.buttons.matching(row).firstMatch, "the trip after a restart")
        booking()
        button("Open ticket.pdf")
        // The controls appear as soon as the PDF loads. The status stays until its page has ink.
        let zoom = web.buttons["Zoom in"]
        XCTAssertTrue(zoom.waitForExistence(timeout: limit))
        XCTAssertTrue(starts(web, "Opening page").waitForNonExistence(timeout: limit))
        XCTAssertFalse(starts(web, "Some text of this file").exists)
        XCTAssertTrue(zoom.isHittable, "The ticket failed to open")
        picture("offline")
        app.terminate()
    }
}
