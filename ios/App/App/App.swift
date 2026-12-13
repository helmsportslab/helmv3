import Capacitor
import SwiftUI

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            // The root's own background is the launch ivory, not the hosting view's systemBackground (black in dark
            // appearance), so no layer under the web view can show black between the launch screen and the overlay.
            CapacitorView()
                .ignoresSafeArea()
                .background(Color("LaunchIvory").ignoresSafeArea())
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}
