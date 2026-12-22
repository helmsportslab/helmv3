// HelmShared/AppOnly: target membership App ONLY. An AppShortcutsProvider belongs to exactly one bundle, and these
// intents foreground the app, so they run in the app process where the web view lives.
// iOS 16.0-safe: the App target's floor. Every newer API below is behind `@available`.

import ActivityKit
import AppIntents
import Foundation

// MARK: - The router seam

/// The app's router, declared here so this file compiles on its own. The Capacitor host (ios/App/App) conforms its
/// bridge to `HelmRouting` and assigns `HelmRoute.router` once the web view can navigate. An intent that runs before
/// that (a cold launch from Siri or the Action button) leaves its path in `pendingPath` for the host to replay.
@MainActor
protocol HelmRouting: AnyObject {
    func open(_ path: String)
}

@MainActor
enum HelmRoute {
    static weak var router: (any HelmRouting)?
    private(set) static var pendingPath: String?

    static func open(_ path: String) {
        let safe = HelmDeepLink.isSafePath(path) ? path : HelmDeepLink.Path.dashboard
        if let router {
            router.open(safe)
        } else {
            pendingPath = safe
        }
    }

    /// The host calls this when its router attaches; the path is handed over once.
    static func takePendingPath() -> String? {
        defer { pendingPath = nil }
        return pendingPath
    }
}

// MARK: - Intents
//
// Each intent foregrounds the app and opens one Clubhouse route. Role and sign-in are the web router's decision: a
// signed-out person lands on sign-in with the route kept as `next`, and a player who runs a coach shortcut gets the
// web's own players-only state with its onward link. Titles, descriptions and the open-app flag are written out in
// each type because the App Intents metadata processor reads them as literals at build time.
//
// `openAppWhenRun` is the iOS 16-25 way to foreground the app and is deprecated from iOS 26, where `supportedModes`
// says the same thing; both are declared, and each OS reads the one it knows.

struct StartRoundIntent: AppIntent {
    static let title: LocalizedStringResource = "Start a Round"
    static let description = IntentDescription("Opens Helm to a new scorecard.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        HelmRoute.open(HelmDeepLink.Path.newRound)
        return .result()
    }
}

struct ContinueRoundIntent: AppIntent {
    static let title: LocalizedStringResource = "Continue My Round"
    static let description = IntentDescription("Opens your scorecard at the hole you are on.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        HelmRoute.open(HelmActiveRound.continuePath())
        return .result()
    }
}

struct OpenCalendarIntent: AppIntent {
    static let title: LocalizedStringResource = "Open My Calendar"
    static let description = IntentDescription("Opens the team calendar.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        HelmRoute.open(HelmDeepLink.Path.calendar)
        return .result()
    }
}

struct OpenMessagesIntent: AppIntent {
    static let title: LocalizedStringResource = "Open Team Messages"
    static let description = IntentDescription("Opens your team messages.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        HelmRoute.open(HelmDeepLink.Path.messages)
        return .result()
    }
}

struct OpenStatsIntent: AppIntent {
    static let title: LocalizedStringResource = "Show My Stats"
    static let description = IntentDescription("Opens your scoring stats.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        HelmRoute.open(HelmDeepLink.Path.stats)
        return .result()
    }
}

struct OpenRosterIntent: AppIntent {
    static let title: LocalizedStringResource = "Open Team Roster"
    static let description = IntentDescription("Opens your team roster. For coaches.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        HelmRoute.open(HelmDeepLink.Path.roster)
        return .result()
    }
}

struct OpenLiveIntent: AppIntent {
    static let title: LocalizedStringResource = "Show Live Scoring"
    static let description = IntentDescription("Opens live scoring for players on the course. For coaches.")
    static let openAppWhenRun: Bool = true

    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    @MainActor
    func perform() async throws -> some IntentResult {
        HelmRoute.open(HelmDeepLink.Path.live)
        return .result()
    }
}

// MARK: - The active round

enum HelmActiveRound {
    /// The scorecard of the round this phone is keeping, read from its Live Activity, so "Continue my round" lands on
    /// the hole being played. With no activity (Live Activities off, or iOS 16.0/16.1), the rounds list, which leads
    /// with an unfinished round.
    @MainActor
    static func continuePath() -> String {
        guard #available(iOS 16.2, *) else { return HelmDeepLink.Path.rounds }
        let unfinished = Activity<HelmRoundAttributes>.activities.first { $0.content.state.phase != .posted }
        return unfinished.map { HelmDeepLink.Path.continueRound($0.attributes.roundId) } ?? HelmDeepLink.Path.rounds
    }
}

// MARK: - App Shortcuts

/// Seven shortcuts, ordered by how often a golfer reaches for them: Siri, Spotlight, the Action button (Shortcut mode)
/// and the Shortcuts app all read this one list, with no setup from the person. App Shortcuts are static, so the two
/// coach shortcuts are listed for everyone; the web router owns what a player sees there.
struct HelmAppShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: StartRoundIntent(),
            phrases: [
                "Start a round in \(.applicationName)",
                "Start a golf round in \(.applicationName)",
                "Keep score in \(.applicationName)",
                "New scorecard in \(.applicationName)",
            ],
            shortTitle: "Start Round",
            systemImageName: "figure.golf"
        )
        AppShortcut(
            intent: ContinueRoundIntent(),
            phrases: [
                "Continue my round in \(.applicationName)",
                "Resume my round in \(.applicationName)",
                "Open my scorecard in \(.applicationName)",
            ],
            shortTitle: "Continue Round",
            systemImageName: "flag.fill"
        )
        AppShortcut(
            intent: OpenCalendarIntent(),
            phrases: [
                "Open my \(.applicationName) calendar",
                "What's next in \(.applicationName)",
                "Show my schedule in \(.applicationName)",
            ],
            shortTitle: "Calendar",
            systemImageName: "calendar"
        )
        AppShortcut(
            intent: OpenMessagesIntent(),
            phrases: [
                "Open \(.applicationName) messages",
                "Show team messages in \(.applicationName)",
            ],
            shortTitle: "Messages",
            systemImageName: "bubble.left.and.bubble.right"
        )
        AppShortcut(
            intent: OpenStatsIntent(),
            phrases: [
                "Show my stats in \(.applicationName)",
                "Show my golf stats in \(.applicationName)",
            ],
            shortTitle: "My Stats",
            systemImageName: "chart.line.uptrend.xyaxis"
        )
        AppShortcut(
            intent: OpenRosterIntent(),
            phrases: [
                "Open the roster in \(.applicationName)",
                "Show my team in \(.applicationName)",
            ],
            shortTitle: "Roster",
            systemImageName: "person.3"
        )
        AppShortcut(
            intent: OpenLiveIntent(),
            phrases: [
                "Show live scoring in \(.applicationName)",
                "Who's on the course in \(.applicationName)",
            ],
            shortTitle: "Live Now",
            systemImageName: "dot.radiowaves.left.and.right"
        )
    }

    /// The Shortcuts tile closest to Helm's forest green.
    static let shortcutTileColor: ShortcutTileColor = .grayGreen
}
