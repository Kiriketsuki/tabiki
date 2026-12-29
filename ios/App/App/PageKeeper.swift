import Capacitor
import UIKit
import WebKit

/// The iPhone can end the part of the app that draws the page, for example when another app
/// needs the memory. Capacitor then only loads the page again, and that does nothing when no
/// page was open yet. The app stayed white.
///
/// The first time, the same page comes back. If it goes again within a minute, the page
/// itself can be the reason, so the first page of the app comes. After the third time, a
/// sentence stands there, because a page that never stays helps nobody.
///
/// All other events of the page still go to Capacitor.
final class PageKeeper: NSObject, WKNavigationDelegate {
    private static let oneMinute: TimeInterval = 60
    private static let lastLoss = 3

    private let capacitor: NSObject
    private let firstPage: URL
    private let pageEnded: () -> Void
    private var losses: [Date] = []

    init(capacitor: NSObject, firstPage: URL, pageEnded: @escaping () -> Void) {
        self.pageEnded = pageEnded
        self.capacitor = capacitor
        self.firstPage = firstPage
    }

    override func responds(to selector: Selector!) -> Bool {
        super.responds(to: selector) || capacitor.responds(to: selector)
    }

    override func forwardingTarget(for selector: Selector!) -> Any? {
        capacitor
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        pageEnded()
        (capacitor as? WKNavigationDelegate)?.webView?(webView, didStartProvisionalNavigation: navigation)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        pageEnded()
        let now = Date()
        losses = losses.filter { now.timeIntervalSince($0) < Self.oneMinute } + [now]
        CAPLog.print("The iPhone ended the page, loss \(losses.count) within a minute.")
        if losses.count >= Self.lastLoss {
            showFault(in: webView)
        } else if losses.count == 1, webView.backForwardList.currentItem != nil {
            webView.reload()
        } else {
            webView.load(URLRequest(url: firstPage))
        }
    }

    private func showFault(in webView: WKWebView) {
        guard let window = webView.superview ?? webView.window else { return }
        let words = UILabel(frame: window.bounds)
        words.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        words.text = "Tabiki could not show its page.\nClose the app, then open it again."
        words.font = .preferredFont(forTextStyle: .body)
        words.textAlignment = .center
        words.numberOfLines = 0
        words.backgroundColor = .systemBackground
        window.addSubview(words)
    }
}
