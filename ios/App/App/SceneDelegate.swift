import UIKit
import Capacitor

/// The UIScene lifecycle. iOS 27 kills an app built with its SDK at launch if
/// it has no scene manifest: App Review rejected 1.0 (2) for exactly that
/// (`EXC_BREAKPOINT` in `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`).
///
/// This is Capacitor 8.5's template (capacitorjs.com/docs/updating/8-5). The
/// window and the one `CAPBridgeViewController` are created here, in code, so
/// Info.plist's scene configuration must NOT name `UISceneStoryboardFile`: with
/// it, iOS also builds an unused bridge from Main.storyboard on every launch.
///
/// Once a scene manifest exists, iOS stops calling the AppDelegate's open-URL
/// and continue-activity methods and calls these instead. `SceneDelegateProxy`
/// records `App.getLaunchUrl()` (cold start, via `willConnectTo`) and fires
/// `appUrlOpen` (while running): sign-in email links and `#/u/<name>` need both.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = CAPBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
