import AppIntents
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

// MARK: - Routing a native entry point to a screen (native premium pass, 2026-12-16)

/// Opens a Helm screen from outside the page: a Home Screen quick action (SceneDelegate.swift) or an App Shortcut
/// (below). The path becomes a helmsportslabs.com link handed to Capacitor exactly as a tapped universal link is, so
/// the page's own deep-link handling (src/clubhouse/shell/DeepLinks.tsx: `appUrlOpen` when running, `getLaunchUrl` on
/// a cold launch) turns it into a client navigation. Capacitor holds it until the web view has appeared. No new web
/// code is needed, and the page checks the path again (src/clubhouse/lib/deep-link.ts).
enum HelmRoute {
    static let origin = "https://helmsportslabs.com"

    /// Only the app's own screens: a `/golf/` path, no scheme, host, `..`, backslash, whitespace or control characters.
    static func isSafe(_ path: String) -> Bool {
        guard path.hasPrefix("/golf/"), path.count <= 512 else { return false }
        if path.hasPrefix("//") || path.contains("..") || path.contains("\\") { return false }
        return !path.unicodeScalars.contains { CharacterSet.whitespacesAndNewlines.contains($0) || $0.value < 0x20 }
    }

    /// Opens `path`. False (and nothing happens) when the path is not one the app opens.
    @discardableResult
    static func open(_ path: String) -> Bool {
        guard isSafe(path), let url = URL(string: origin + path) else { return false }
        SceneDelegateProxy.shared.handle(openURL: url)
        return true
    }
}

// MARK: - App Shortcuts: Siri, Spotlight, the Action button and the Shortcuts app

/// Each one opens the app on a screen. They appear in Spotlight and Shortcuts as soon as the app is installed, and Siri
/// answers the phrases (with the app's name, or "Helm" / "GolfHelm": INAlternativeAppNames in Info.plist). A screen
/// the person's role doesn't have sends them where the page would (a coach starting a round sees the players-only
/// page).
@available(iOS 16.0, *)
protocol HelmOpenScreenIntent: AppIntent {
    static var route: String { get }
}

@available(iOS 16.0, *)
extension HelmOpenScreenIntent {
    static var openAppWhenRun: Bool { true }

    @MainActor
    func perform() async throws -> some IntentResult {
        HelmRoute.open(Self.route)
        return .result()
    }
}

/// The round in progress: the page picks it, from the signed-in player's own rounds, and goes to the rounds library when
/// there is none (dashboard/rounds/continue).
@available(iOS 16.0, *)
struct ContinueRoundIntent: HelmOpenScreenIntent {
    static let title: LocalizedStringResource = "Continue My Round"
    static let description = IntentDescription("Opens Helm on the round you haven't finished.")
    static let route = "/golf/dashboard/rounds/continue"
}

@available(iOS 16.0, *)
struct StartRoundIntent: HelmOpenScreenIntent {
    static let title: LocalizedStringResource = "Start a Round"
    static let description = IntentDescription("Opens Helm on a new round, ready to keep score.")
    static let route = "/golf/dashboard/rounds/new"
}

@available(iOS 16.0, *)
struct OpenCalendarIntent: HelmOpenScreenIntent {
    static let title: LocalizedStringResource = "Open Calendar"
    static let description = IntentDescription("Opens your team's calendar in Helm.")
    static let route = "/golf/dashboard/calendar"
}

@available(iOS 16.0, *)
struct OpenMessagesIntent: HelmOpenScreenIntent {
    static let title: LocalizedStringResource = "Open Messages"
    static let description = IntentDescription("Opens your team messages in Helm.")
    static let route = "/golf/dashboard/messages"
}

@available(iOS 16.0, *)
struct OpenStatsIntent: HelmOpenScreenIntent {
    static let title: LocalizedStringResource = "Open Stats"
    static let description = IntentDescription("Opens stats in Helm.")
    static let route = "/golf/dashboard/stats"
}

@available(iOS 16.0, *)
struct OpenRosterIntent: HelmOpenScreenIntent {
    static let title: LocalizedStringResource = "Open Roster"
    static let description = IntentDescription("Opens your team roster in Helm.")
    static let route = "/golf/dashboard/roster"
}

@available(iOS 16.0, *)
struct OpenLiveIntent: HelmOpenScreenIntent {
    static let title: LocalizedStringResource = "Who's on the Course"
    static let description = IntentDescription("Opens Live in Helm: your players' rounds as they're played.")
    static let route = "/golf/dashboard/live"
}

@available(iOS 16.0, *)
struct HelmShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: ContinueRoundIntent(),
            phrases: [
                "Continue my round in \(.applicationName)",
                "Resume my round in \(.applicationName)",
                "Back to my round in \(.applicationName)",
            ],
            shortTitle: "Continue Round", systemImageName: "arrow.clockwise")
        AppShortcut(
            intent: StartRoundIntent(),
            phrases: [
                "Start a round in \(.applicationName)",
                "Start a round with \(.applicationName)",
                "Keep score in \(.applicationName)",
            ],
            shortTitle: "Start a Round", systemImageName: "figure.golf")
        AppShortcut(
            intent: OpenCalendarIntent(),
            phrases: [
                "Open my \(.applicationName) calendar",
                "What's next in \(.applicationName)",
                "Show the team calendar in \(.applicationName)",
            ],
            shortTitle: "Calendar", systemImageName: "calendar")
        AppShortcut(
            intent: OpenMessagesIntent(),
            phrases: [
                "Open \(.applicationName) messages",
                "Message my team in \(.applicationName)",
            ],
            shortTitle: "Messages", systemImageName: "bubble.left.and.bubble.right")
        AppShortcut(
            intent: OpenStatsIntent(),
            phrases: [
                "Show my stats in \(.applicationName)",
                "Open \(.applicationName) stats",
            ],
            shortTitle: "Stats", systemImageName: "chart.xyaxis.line")
        AppShortcut(
            intent: OpenRosterIntent(),
            phrases: [
                "Open the roster in \(.applicationName)",
                "Show my team in \(.applicationName)",
            ],
            shortTitle: "Roster", systemImageName: "person.3")
        AppShortcut(
            intent: OpenLiveIntent(),
            phrases: [
                "Who's on the course in \(.applicationName)",
                "Show live scores in \(.applicationName)",
            ],
            shortTitle: "Live", systemImageName: "dot.radiowaves.left.and.right")
    }
}
