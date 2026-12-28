import SafariServices
import UIKit
import WebKit

// Opens the address of the second argument in the window of the first one.
@main
final class Windows: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let arguments = CommandLine.arguments
        let window = UIWindow(frame: UIScreen.main.bounds)
        self.window = window
        guard arguments.count > 2, let url = URL(string: arguments[2]) else { return false }
        if arguments[1] == "web" {
            // No extra settings, as in the simplest app.
            let page = UIViewController()
            let web = WKWebView(frame: UIScreen.main.bounds)
            page.view = web
            window.rootViewController = page
            window.makeKeyAndVisible()
            web.load(URLRequest(url: url))
        } else {
            let first = UIViewController()
            window.rootViewController = first
            window.makeKeyAndVisible()
            DispatchQueue.main.async {
                first.present(SFSafariViewController(url: url), animated: false)
            }
        }
        return true
    }
}
