import UIKit

// SwiftUI owns the window and receives links in App.swift. Cover the page before
// the phone takes the picture for the list of open apps.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    private let cover = UIView()

    func sceneWillResignActive(_ scene: UIScene) {
        guard let window = (scene as? UIWindowScene)?.keyWindow else { return }
        cover.frame = window.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.backgroundColor = .systemBackground
        window.addSubview(cover)
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        cover.removeFromSuperview()
    }
}
