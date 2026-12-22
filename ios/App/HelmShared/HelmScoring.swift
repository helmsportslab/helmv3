// HelmShared: source-shared. Target membership: App and HelmWidgets.
// Pure Foundation, so it compiles at the App target's iOS 16.0 floor.

import Foundation

/// To-par the way golfers write it and the way VoiceOver should say it.
enum HelmToPar {
    /// "−2", "E", "+3". The minus is U+2212 MINUS SIGN, which SF draws at the width of "+", so tabular figures hold
    /// their place when a round crosses par.
    static func text(_ toPar: Int) -> String {
        if toPar == 0 { return "E" }
        return toPar < 0 ? "\u{2212}\(-toPar)" : "+\(toPar)"
    }

    /// "2 under par", "Even par", "3 over par". "−2" read aloud is "minus two", which is not how golf is spoken.
    static func spoken(_ toPar: Int) -> String {
        if toPar == 0 { return String(localized: "Even par") }
        let strokes = abs(toPar)
        return toPar < 0
            ? String(localized: "\(strokes) under par")
            : String(localized: "\(strokes) over par")
    }
}

/// Scorecard notation. Circle = birdie, double circle = eagle or better, square = bogey, double square = double
/// bogey or worse, nothing around a par. The shape carries the meaning; colour only repeats it.
enum HelmScoreMark: String, Sendable, CaseIterable {
    case eagleOrBetter
    case birdie
    case par
    case bogey
    case doubleOrWorse

    init(strokes: Int, par: Int) {
        switch strokes - par {
        case ...(-2): self = .eagleOrBetter
        case -1: self = .birdie
        case 0: self = .par
        case 1: self = .bogey
        default: self = .doubleOrWorse
        }
    }

    var isUnderPar: Bool { self == .eagleOrBetter || self == .birdie }
}

/// One completed hole. Coding keys are one letter: five of these ride in every Live Activity update.
struct HelmHoleResult: Codable, Hashable, Sendable, Identifiable {
    var hole: Int
    var strokes: Int
    var par: Int

    var id: Int { hole }
    var mark: HelmScoreMark { HelmScoreMark(strokes: strokes, par: par) }

    /// The word a player would say, not the shape of the mark: "birdie", "double bogey", "hole in one".
    var resultName: String {
        if strokes == 1 { return String(localized: "hole in one") }
        switch strokes - par {
        case ...(-3): return String(localized: "albatross")
        case -2: return String(localized: "eagle")
        case -1: return String(localized: "birdie")
        case 0: return String(localized: "par")
        case 1: return String(localized: "bogey")
        case 2: return String(localized: "double bogey")
        case 3: return String(localized: "triple bogey")
        default: return String(localized: "\(strokes - par) over par")
        }
    }

    /// "Hole 8, 3, birdie".
    var spokenSummary: String { String(localized: "Hole \(hole), \(strokes), \(resultName)") }

    private enum CodingKeys: String, CodingKey {
        case hole = "h"
        case strokes = "s"
        case par = "p"
    }
}

/// How long a live surface may go without a save before it says so.
enum HelmFreshness {
    /// A round or team board not saved for 25 minutes reads as stale. ActivityKit flips `isStale` at
    /// `savedAt + staleAfter` by itself, with no app process running, which is what keeps the Lock Screen honest when
    /// the phone goes back in the bag and the app is suspended.
    static let staleAfter: TimeInterval = 25 * 60
}
