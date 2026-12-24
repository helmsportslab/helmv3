import Capacitor
import UIKit
import UserNotifications

class AppDelegate: NSObject, UIApplicationDelegate {

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        // Set notification delegate so foreground notifications display properly
        UNUserNotificationCenter.current().delegate = self
        UNUserNotificationCenter.current().setNotificationCategories(HelmNotificationAnswers.categories)

        // Push notification registration deferred to after login
        // (handled by Capacitor PushNotifications plugin when user grants permission)
        return true
    }

    // MARK: - UIScene Session Lifecycle

    func application(
        _ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        // Capacitor 9: the scene is configured in code. No storyboard: Main.storyboard was deleted in the
        // migration, and naming it here would throw at launch. SwiftUI's WindowGroup (App.swift) owns the window.
        let config = UISceneConfiguration(name: nil, sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }

    func application(_ application: UIApplication, didDiscardSceneSessions sceneSessions: Set<UISceneSession>) {
    }

    // MARK: - URL & User Activity Handling (fallback for pre-scene lifecycle)

    // MARK: - Push Notifications

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(
            name: .capacitorDidRegisterForRemoteNotifications,
            object: deviceToken
        )
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(
            name: .capacitorDidFailToRegisterForRemoteNotifications,
            object: error
        )
    }

    func application(
        _ application: UIApplication,
        supportedInterfaceOrientationsFor window: UIWindow?
    ) -> UIInterfaceOrientationMask {
        ApplicationDelegateProxy.shared.application(application, supportedInterfaceOrientationsFor: window)
    }
}

// MARK: - UNUserNotificationCenterDelegate

extension AppDelegate: UNUserNotificationCenterDelegate {

    // Show notifications when app is in the foreground (banner, sound, badge)
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        // Forward to Capacitor so the web app's JS listeners fire
        NotificationCenter.default.post(
            name: NSNotification.Name("capacitorDidReceiveRemoteNotification"),
            object: notification.request.content.userInfo
        )
        completionHandler([.banner, .sound, .badge])
    }

    // Handle user tapping on a notification
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        // Only reached before Capacitor takes over the notification center (a cold launch): kept for the push plugin,
        // which the view controller hands it to, so a tap or a Reply made from a closed app isn't lost.
        HelmNotificationAnswers.held = response

        // Forward to Capacitor so the web app can handle deep linking
        NotificationCenter.default.post(
            name: NSNotification.Name("capacitorDidReceiveRemoteNotification"),
            object: response.notification.request.content.userInfo
        )
        completionHandler()
    }
}

// MARK: - Answering from a notification (App Store 4.2)

/// The buttons a push can carry: Accept on an event that asks for replies, Reply on a message. The ids match
/// src/lib/native/push-answers.ts, which also says what each one does. Every button opens the app, after the phone is
/// unlocked, and the page does the write with the signed-in session: nothing is written from here.
enum HelmNotificationAnswers {
    static let categories: Set<UNNotificationCategory> = [
        UNNotificationCategory(
            identifier: "HELM_EVENT",
            actions: [
                UNNotificationAction(
                    identifier: "HELM_ACCEPT", title: "Accept", options: [.authenticationRequired, .foreground],
                    icon: UNNotificationActionIcon(systemImageName: "checkmark"))
            ],
            intentIdentifiers: []),
        UNNotificationCategory(
            identifier: "HELM_MESSAGE",
            actions: [
                UNTextInputNotificationAction(
                    identifier: "HELM_REPLY", title: "Reply", options: [.authenticationRequired, .foreground],
                    icon: UNNotificationActionIcon(systemImageName: "arrowshape.turn.up.left"),
                    textInputButtonTitle: "Send", textInputPlaceholder: "Message")
            ],
            intentIdentifiers: []),
    ]

    /// A response the app delegate received, waiting for the push plugin (GolfBridgeViewController.capacitorDidLoad).
    static var held: UNNotificationResponse?
}
