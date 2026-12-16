import UIKit

/// The scene's delegate (Capacitor 9). The SwiftUI App in App.swift owns the window, and URL and universal-link
/// handling live in its `.onOpenURL` / `.onContinueUserActivity` modifiers. This class has one job: Home Screen quick
/// actions.
///
/// A quick action arrives two ways: with the scene's connection options on a cold launch, or as `performActionFor` when
/// the app is already running. Either way it becomes a Helm link (HelmRoute in App.swift), which the page opens as a
/// client navigation through Capacitor's `appUrlOpen` (src/clubhouse/shell/DeepLinks.tsx), as any universal link does.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    func scene(
        _ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions
    ) {
        if let item = connectionOptions.shortcutItem {
            HelmQuickActions.perform(item)
        }
    }

    func windowScene(
        _ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
        completionHandler: @escaping (Bool) -> Void
    ) {
        completionHandler(HelmQuickActions.perform(shortcutItem))
    }
}

// MARK: - Home Screen quick actions (native premium pass, 2026-12-16)

/// Press and hold the app icon: up to four actions that open a screen. The page chooses them for the signed-in person's
/// role (`quickActions.set` on the helmBridge, src/lib/native/helm-shell.ts) and clears them on sign-out, so a shared
/// phone never offers the last person's shortcuts. iOS keeps the list across launches; nothing is stored here.
enum HelmQuickActions {
    /// Every item has this type; where it goes is its `route`.
    static let type = "com.helmsportslabs.golfhelm.open"
    /// iOS shows four from the app (the system adds Share and Edit Home Screen).
    static let maxItems = 4

    struct Item: Equatable {
        var title: String
        var subtitle: String?
        var symbol: String?
        var route: String
    }

    /// Reads the page's items. An item without a title or with a route the app would not open is dropped, never shown.
    static func items(from raw: Any?) -> [Item] {
        guard let list = raw as? [[String: Any]] else { return [] }
        var out: [Item] = []
        for entry in list {
            guard let title = (entry["title"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
                !title.isEmpty, title.count <= 40,
                let route = entry["route"] as? String, HelmRoute.isSafe(route)
            else { continue }
            let subtitle = (entry["subtitle"] as? String).flatMap { $0.isEmpty ? nil : String($0.prefix(60)) }
            let symbol = (entry["symbol"] as? String).flatMap { $0.isEmpty ? nil : $0 }
            out.append(Item(title: title, subtitle: subtitle, symbol: symbol, route: route))
            if out.count == maxItems { break }
        }
        return out
    }

    /// Replaces the app's quick actions. An empty list removes them (sign-out).
    static func apply(_ items: [Item]) {
        UIApplication.shared.shortcutItems = items.map { item in
            UIApplicationShortcutItem(
                type: type,
                localizedTitle: item.title,
                localizedSubtitle: item.subtitle,
                icon: item.symbol.flatMap(icon(named:)),
                userInfo: ["route": item.route as NSString])
        }
    }

    /// An SF Symbol this iOS has; a name it doesn't know shows no icon rather than a blank square.
    private static func icon(named name: String) -> UIApplicationShortcutIcon? {
        UIImage(systemName: name) == nil ? nil : UIApplicationShortcutIcon(systemImageName: name)
    }

    /// Opens a quick action's screen. False for an item this build did not make, or a route it will not open.
    @discardableResult
    static func perform(_ item: UIApplicationShortcutItem) -> Bool {
        guard item.type == type, let route = item.userInfo?["route"] as? String else { return false }
        return HelmRoute.open(route)
    }
}
