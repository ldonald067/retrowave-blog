import UIKit
import Capacitor

/// App-level callbacks only. The app uses the UIScene lifecycle, so the window,
/// URL opens and universal links belong to `SceneDelegate`: iOS no longer calls
/// `application(_:open:options:)` or `application(_:continue:restorationHandler:)`
/// here once Info.plist declares a scene manifest.
@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        return true
    }

}
