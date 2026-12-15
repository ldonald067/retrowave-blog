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
        window?.rootViewController = BridgeViewController()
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

/// On iPadOS 26+ this iPhone-only app runs in a window whose controls (the
/// three dots) sit over its top-left corner, below the top of the safe area:
/// they covered the start of the header ("✨ welco…"). The web side pads with
/// `env(safe-area-inset-*)` and cannot see the window's chrome, so the safe
/// area is extended past it here — once, for every screen.
///
/// The corner-adapted region equals the plain safe area wherever nothing
/// overlaps it, which is every iPhone, so this is a no-op there. It only ever
/// grows the inset: once applied, the two agree and the next pass adds nothing.
class BridgeViewController: CAPBridgeViewController {
    /// iPadOS 27.3 adds two round system buttons (enlarge, rotate; 48pt) over
    /// the bottom-right corner of an iPhone app's window, their tops 67pt above
    /// its bottom edge (iPad Air 11 M3, 2026-12-15). They covered the floating
    /// "new entry" button. Unlike the window controls they appear in no safe
    /// area or layout region, so the bottom inset is raised to clear them by hand.
    private static let systemButtonsClearance: CGFloat = 68

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard #available(iOS 26.0, *) else { return }
        let adapted = view.edgeInsets(for: .safeArea(cornerAdaptation: .vertical))
        let extra = adapted.top - view.safeAreaInsets.top
        if extra > 0.5 {
            additionalSafeAreaInsets.top += extra
        }
        // A grown top inset means window controls, so an iPad window.
        guard additionalSafeAreaInsets.top > 0, #available(iOS 27.3, *) else { return }
        let missing = Self.systemButtonsClearance - view.safeAreaInsets.bottom
        if missing > 0.5 {
            additionalSafeAreaInsets.bottom += missing
        }
    }
}
