import UIKit
import Capacitor

/// The UIScene lifecycle. iOS 27 kills an app built with its SDK at launch if
/// it has no scene manifest: App Review rejected 1.0 (2) for exactly that
/// (`EXC_BREAKPOINT` in `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`).
///
/// The window and `CAPBridgeViewController` still come from Main.storyboard,
/// named by `UISceneStoryboardFile` in Info.plist. What moves here is URL
/// handling: once a scene manifest exists, iOS stops calling the AppDelegate's
/// open-URL and continue-activity methods and calls these instead. Each one
/// forwards to Capacitor's `ApplicationDelegateProxy` as the AppDelegate used
/// to, because that is what records `App.getLaunchUrl()` and fires
/// `appUrlOpen` — sign-in email links and `#/u/<name>` depend on both.
///
/// Capacitor 8.5 ships a `SceneDelegateProxy` for this; on 8.1 the
/// application-level proxy does the same job.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // Cold start: a link that launched the app arrives here, never in
        // openURLContexts. The bridge has not loaded yet, so no one hears
        // appUrlOpen; the proxy keeps the URL as lastURL, which the web layer
        // reads with getLaunchUrl().
        forward(connectionOptions.urlContexts)
        connectionOptions.userActivities.forEach(forward)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        forward(URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        forward(userActivity)
    }

    private func forward(_ contexts: Set<UIOpenURLContext>) {
        for context in contexts {
            var options: [UIApplication.OpenURLOptionsKey: Any] = [.openInPlace: context.options.openInPlace]
            if let source = context.options.sourceApplication { options[.sourceApplication] = source }
            if let annotation = context.options.annotation { options[.annotation] = annotation }
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: context.url, options: options)
        }
    }

    private func forward(_ activity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: activity) { _ in }
    }
}
