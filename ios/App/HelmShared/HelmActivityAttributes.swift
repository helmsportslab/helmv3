// HelmShared: source-shared. Target membership: App and HelmWidgets.
// The App target's floor is iOS 16.0 and ActivityKit's attributes protocol is 16.1, hence the annotations.

import ActivityKit
import Foundation

// MARK: - Your round (player)

enum HelmRoundPhase: String, Codable, Sendable {
    /// Scoring is live on this phone.
    case playing
    /// The round was posted. Terminal.
    case posted
    /// The round ended without posting. Terminal, and the tap goes to where it can still be posted.
    case notPosted
}

/// "Your round": one player keeping score on this phone. What never changes during the round lives here; what changes
/// per hole lives in `ContentState`. Both are tiny (about 400 bytes encoded with five recent holes), far inside
/// ActivityKit's 4 KB payload limit, which `HelmActivityPayloadBudget` checks before every request and update.
@available(iOS 16.1, *)
struct HelmRoundAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable, Sendable {
        var phase: HelmRoundPhase
        /// The hole being played, 1-based. On a terminal phase, the last hole scored.
        var hole: Int
        /// Par of `hole`.
        var par: Int
        /// To-par for the holes completed.
        var toPar: Int
        /// Holes completed.
        var thru: Int
        /// Total strokes; shown on the final card.
        var strokes: Int?
        /// The last completed holes, oldest first, at most `recentLimit`.
        var recent: [HelmHoleResult]
        /// When the scorecard last reached the server. The surfaces print this time; they never run a clock to imply
        /// liveness the data does not have.
        var savedAt: Date
        /// Holes scored on this phone that have not reached the server yet.
        var unsaved: Int
    }

    var roundId: String
    var courseName: String
    /// 9 or 18.
    var holeCount: Int
}

@available(iOS 16.1, *)
extension HelmRoundAttributes.ContentState {
    static let recentLimit = 5

    var isTerminal: Bool { phase != .playing }

    /// The date ActivityKit marks the activity stale on its own. Terminal phases never go stale.
    var staleDate: Date? {
        phase == .playing ? savedAt.addingTimeInterval(HelmFreshness.staleAfter) : nil
    }
}

// MARK: - Team live (coach)

enum HelmTeamBoardPhase: String, Codable, Sendable {
    case live
    /// Every player is in, or the coach closed the day. Terminal.
    case final
}

/// "Team live": a coach's qualifier or tournament day. Players can be minors, so the payload carries only what the
/// web already shows on a shared screen: a short label (initials or a first name and last initial, 12 characters at
/// most), never a photo, never a full name.
@available(iOS 16.1, *)
struct HelmTeamLiveAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable, Sendable {
        var phase: HelmTeamBoardPhase
        var onCourse: Int
        var finished: Int
        /// The top of the board, best first, at most three.
        var leaders: [HelmLeader]
        /// When the board last reached this phone.
        var savedAt: Date
    }

    var eventId: String
    var eventName: String
    /// "Round 2". Optional: a one-round qualifier has none.
    var roundLabel: String?
    var courseName: String
    var holeCount: Int
    /// The team's privacy setting. When true, the Lock Screen and StandBy presentations draw positions and scores
    /// with no names; the Dynamic Island, which only shows on an unlocked phone, keeps the short labels.
    var hidesNamesOnLockScreen: Bool
}

@available(iOS 16.1, *)
extension HelmTeamLiveAttributes.ContentState {
    static let leaderLimit = 3

    var isTerminal: Bool { phase == .final }

    var staleDate: Date? {
        phase == .live ? savedAt.addingTimeInterval(HelmFreshness.staleAfter) : nil
    }
}

/// One row of the team board.
struct HelmLeader: Codable, Hashable, Sendable, Identifiable {
    /// A stable key that is not a name (the player's id): row identity for animation, and the target of a row's link.
    var id: String
    /// "1", "T2".
    var position: String
    /// Initials or a short name, already trimmed by the web and capped again natively.
    var label: String
    var toPar: Int
    /// Holes completed.
    var thru: Int

    static let labelLimit = 12

    func isFinished(holeCount: Int) -> Bool { thru >= holeCount }

    /// "Thru 14" or "F".
    func thruText(holeCount: Int) -> String {
        isFinished(holeCount: holeCount) ? String(localized: "F") : String(localized: "Thru \(thru)")
    }

    /// "through 14" or "finished".
    func spokenThru(holeCount: Int) -> String {
        isFinished(holeCount: holeCount) ? String(localized: "finished") : String(localized: "through \(thru)")
    }

    /// "Tied for 2nd" or "1st".
    var spokenPosition: String {
        let tied = position.hasPrefix("T")
        let digits = tied ? String(position.dropFirst()) : position
        guard let place = Int(digits) else { return position }
        let formatter = NumberFormatter()
        formatter.numberStyle = .ordinal
        let ordinal = formatter.string(from: NSNumber(value: place)) ?? digits
        return tied ? String(localized: "Tied for \(ordinal)") : ordinal
    }
}
