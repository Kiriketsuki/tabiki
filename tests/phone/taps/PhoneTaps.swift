import XCTest

/// Taps on the screen of the virtual iPhone, as a finger does.
/// The variable TAPS holds the steps, and OUT holds the folder for the results.
final class PhoneTaps: XCTestCase {
  private var app = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  private var log = ""

  func testTaps() throws {
    continueAfterFailure = true
    let settings = ProcessInfo.processInfo.environment
    let out = URL(fileURLWithPath: try XCTUnwrap(settings["OUT"]))
    let steps = try XCTUnwrap(settings["TAPS"]).components(separatedBy: "|")
    for step in steps {
      let parts = step.split(separator: ":", maxSplits: 1).map(String.init)
      let value = parts.count > 1 ? parts[1] : ""
      log += "\(step): \(try run(parts[0], value, out))\n"
      let file = out.appendingPathComponent("taps.txt")
      try log.write(to: file, atomically: true, encoding: .utf8)
    }
  }

  private func run(_ name: String, _ value: String, _ out: URL) throws -> String {
    switch name {
    case "app":
      app = XCUIApplication(bundleIdentifier: value)
      if value != "com.apple.springboard" { app.activate() }
      sleep(2)
      return "state \(app.state.rawValue)"
    case "state":
      // 4 means that the app is in front of all others.
      return "\(XCUIApplication(bundleIdentifier: value).state.rawValue)"
    case "home":
      XCUIDevice.shared.press(.home)
      sleep(3)
      return "yes"
    case "wait":
      sleep(UInt32(value) ?? 1)
      return "yes"
    case "left":
      // iOS puts a new icon on the next page of the home screen.
      app.swipeLeft()
      sleep(2)
      return "yes"
    case "swipe":
      app.swipeUp()
      sleep(1)
      return "yes"
    case "look":
      let image = XCUIScreen.main.screenshot().pngRepresentation
      try image.write(to: out.appendingPathComponent("\(value).png"))
      let file = out.appendingPathComponent("\(value).txt")
      try app.debugDescription.write(to: file, atomically: true, encoding: .utf8)
      return "yes"
    case "field":
      let fields = app.textFields.allElementsBoundByIndex
      return fields.map { "\($0.label)=\($0.value ?? "")" }.joined(separator: ", ")
    case "tap":
      return tap(value)
    default:
      return "unknown step"
    }
  }

  private func tap(_ name: String) -> String {
    let rule = NSPredicate(
      format: "label ==[c] %@ OR identifier ==[c] %@ OR label BEGINSWITH[c] %@",
      name, name, name + ","
    )
    let found = app.descendants(matching: .any).matching(rule)
    guard found.firstMatch.waitForExistence(timeout: 10) else { return "no" }
    let all = found.allElementsBoundByIndex
    guard let target = all.last(where: { $0.isHittable }) else {
      return "\(all.count) found, none in reach"
    }
    target.tap()
    sleep(3)
    return "yes, \(all.count) found"
  }
}
