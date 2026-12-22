// HelmShared: source-shared. Target membership: App (the bridge decodes with it) and HelmWidgets (previews use it).

import Foundation

/// The web's `LiveActivityState` (src/lib/native/helm-bridge.ts), decoded exactly as the bridge sends it:
///
///     { kind: 'round' | 'game'; title: string; subtitle?: string; progress?: number;
///       values: Record<string, string | number> }
///
/// `values` is a flat record, so the typed Live Activity state is built from named keys by the mappers below. The key
/// tables are the contract; README.md repeats them for the web side.
///
/// `kind` adds one value the web union does not have yet: `'teamLive'` (the coach board). `'game'` is reserved for
/// BaseballHelm and is refused here with `unsupportedKind`, which the bridge returns as `invalid_params`.
struct HelmLiveActivityPayload: Decodable, Sendable {
    var kind: String
    var title: String
    var subtitle: String?
    var progress: Double?
    var values: [String: HelmBridgeValue]
}

/// One value of `values`. The web type says string or number; a boolean is tolerated because `JSON.stringify(true)`
/// is an easy mistake to make on the other side.
enum HelmBridgeValue: Decodable, Hashable, Sendable {
    case string(String)
    case number(Double)
    case bool(Bool)

    init(from decoder: any Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let number = try? container.decode(Double.self) {
            self = .number(number)
        } else if let flag = try? container.decode(Bool.self) {
            self = .bool(flag)
        } else {
            self = .string(try container.decode(String.self))
        }
    }
}

enum HelmLiveActivityMappingError: Error, Equatable {
    case unsupportedKind(String)
    case missingValue(String)
    case invalidValue(String)
    case payloadTooLarge(bytes: Int)
}

// MARK: - Typed reads from `values`

extension HelmLiveActivityPayload {
    func int(_ key: String) throws -> Int {
        guard let value = values[key] else { throw HelmLiveActivityMappingError.missingValue(key) }
        guard let int = Self.integer(value) else { throw HelmLiveActivityMappingError.invalidValue(key) }
        return int
    }

    func optionalInt(_ key: String) throws -> Int? {
        guard let value = values[key] else { return nil }
        guard let int = Self.integer(value) else { throw HelmLiveActivityMappingError.invalidValue(key) }
        return int
    }

    func string(_ key: String) throws -> String {
        guard let value = optionalString(key), !value.isEmpty else {
            throw HelmLiveActivityMappingError.missingValue(key)
        }
        return value
    }

    func optionalString(_ key: String) -> String? {
        switch values[key] {
        case .string(let text): return text
        case .number(let number): return number.rounded() == number ? String(Int(number)) : String(number)
        case .bool(let flag): return flag ? "true" : "false"
        case nil: return nil
        }
    }

    /// `1`, `true` or `"true"` reads as true; absent reads as false.
    func flag(_ key: String) -> Bool {
        switch values[key] {
        case .bool(let flag): return flag
        case .number(let number): return number != 0
        case .string(let text): return text == "true" || text == "1"
        case nil: return false
        }
    }

    /// An ISO 8601 string (`Date.prototype.toISOString()`, with or without milliseconds) or epoch milliseconds.
    func date(_ key: String) throws -> Date {
        switch values[key] {
        case .number(let milliseconds):
            return Date(timeIntervalSince1970: milliseconds / 1000)
        case .string(let text):
            if let date = HelmWireDate.parse(text) { return date }
            throw HelmLiveActivityMappingError.invalidValue(key)
        case .bool:
            throw HelmLiveActivityMappingError.invalidValue(key)
        case nil:
            throw HelmLiveActivityMappingError.missingValue(key)
        }
    }

    private static func integer(_ value: HelmBridgeValue) -> Int? {
        switch value {
        case .number(let number):
            guard number.isFinite, number.rounded() == number, abs(number) < 1_000_000 else { return nil }
            return Int(number)
        case .string(let text):
            return Int(text.trimmingCharacters(in: .whitespaces))
        case .bool:
            return nil
        }
    }
}

// MARK: - Round: `kind: 'round'`

/// | key        | type                         | maps to                                   |
/// |------------|------------------------------|-------------------------------------------|
/// | (title)    | string                       | attributes.courseName                     |
/// | roundId    | string                       | attributes.roundId (routes and dedupe)    |
/// | holes      | 9 or 18, default 18          | attributes.holeCount                      |
/// | phase      | 'playing'/'posted'/'notPosted', default 'playing' | state.phase          |
/// | hole       | number                       | state.hole (the hole being played)        |
/// | par        | number                       | state.par (par of `hole`)                 |
/// | toPar      | number, negative under par   | state.toPar                               |
/// | thru       | number                       | state.thru (holes completed)              |
/// | strokes    | number, optional             | state.strokes (total, for the final card) |
/// | recent     | "7:4:4,8:3:4" hole:strokes:par, oldest first | state.recent (last five kept) |
/// | savedAt    | ISO 8601 string or epoch ms  | state.savedAt (last server save)          |
/// | unsaved    | number, default 0            | state.unsaved (holes not yet saved)       |
@available(iOS 16.1, *)
extension HelmLiveActivityPayload {
    func roundAttributes() throws -> HelmRoundAttributes {
        guard kind == "round" else { throw HelmLiveActivityMappingError.unsupportedKind(kind) }
        let holes = try optionalInt("holes") ?? 18
        guard holes == 9 || holes == 18 else { throw HelmLiveActivityMappingError.invalidValue("holes") }
        let course = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !course.isEmpty else { throw HelmLiveActivityMappingError.missingValue("title") }
        return HelmRoundAttributes(roundId: try string("roundId"), courseName: course, holeCount: holes)
    }

    func roundState() throws -> HelmRoundAttributes.ContentState {
        guard kind == "round" else { throw HelmLiveActivityMappingError.unsupportedKind(kind) }
        let phase: HelmRoundPhase
        if let raw = optionalString("phase") {
            guard let parsed = HelmRoundPhase(rawValue: raw) else {
                throw HelmLiveActivityMappingError.invalidValue("phase")
            }
            phase = parsed
        } else {
            phase = .playing
        }
        let hole = try int("hole")
        let par = try int("par")
        let thru = try int("thru")
        guard (1...18).contains(hole), (3...6).contains(par), (0...18).contains(thru) else {
            throw HelmLiveActivityMappingError.invalidValue("hole/par/thru")
        }
        return HelmRoundAttributes.ContentState(
            phase: phase,
            hole: hole,
            par: par,
            toPar: try int("toPar"),
            thru: thru,
            strokes: try optionalInt("strokes"),
            recent: try Self.recentHoles(optionalString("recent") ?? ""),
            savedAt: try date("savedAt"),
            unsaved: max(0, try optionalInt("unsaved") ?? 0)
        )
    }

    /// "7:4:4,8:3:4,9:5:4" to results, keeping the last five. A malformed item throws rather than being dropped: a
    /// scorecard row that silently loses a hole is worse than an update the bridge reports as `invalid_params`.
    static func recentHoles(_ encoded: String) throws -> [HelmHoleResult] {
        let items = encoded.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let results = try items.map { item -> HelmHoleResult in
            let parts = item.split(separator: ":").compactMap { Int($0) }
            guard parts.count == 3, (1...18).contains(parts[0]), (1...20).contains(parts[1]), (3...6).contains(parts[2])
            else { throw HelmLiveActivityMappingError.invalidValue("recent") }
            return HelmHoleResult(hole: parts[0], strokes: parts[1], par: parts[2])
        }
        return Array(results.suffix(HelmRoundAttributes.ContentState.recentLimit))
    }
}

// MARK: - Team live: `kind: 'teamLive'`

/// | key                       | type                        | maps to                              |
/// |---------------------------|-----------------------------|--------------------------------------|
/// | (title)                   | string                      | attributes.eventName                 |
/// | (subtitle)                | string                      | attributes.courseName                |
/// | eventId                   | string                      | attributes.eventId                   |
/// | round                     | string, optional ("Round 2")| attributes.roundLabel                |
/// | holes                     | 9 or 18, default 18         | attributes.holeCount                 |
/// | hideNames                 | 1/0 or "true"/"false"       | attributes.hidesNamesOnLockScreen    |
/// | phase                     | 'live'/'final', default live| state.phase                          |
/// | onCourse                  | number                      | state.onCourse                       |
/// | finished                  | number                      | state.finished                       |
/// | savedAt                   | ISO 8601 string or epoch ms | state.savedAt                        |
/// | p1Id p1Pos p1Label p1ToPar p1Thru (then p2…, p3…) | string, string, string, number, number | state.leaders |
@available(iOS 16.1, *)
extension HelmLiveActivityPayload {
    func teamAttributes() throws -> HelmTeamLiveAttributes {
        guard kind == "teamLive" else { throw HelmLiveActivityMappingError.unsupportedKind(kind) }
        let holes = try optionalInt("holes") ?? 18
        guard holes == 9 || holes == 18 else { throw HelmLiveActivityMappingError.invalidValue("holes") }
        let event = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !event.isEmpty else { throw HelmLiveActivityMappingError.missingValue("title") }
        return HelmTeamLiveAttributes(
            eventId: try string("eventId"),
            eventName: event,
            roundLabel: optionalString("round"),
            courseName: subtitle ?? "",
            holeCount: holes,
            hidesNamesOnLockScreen: flag("hideNames")
        )
    }

    func teamState() throws -> HelmTeamLiveAttributes.ContentState {
        guard kind == "teamLive" else { throw HelmLiveActivityMappingError.unsupportedKind(kind) }
        let phase: HelmTeamBoardPhase
        if let raw = optionalString("phase") {
            guard let parsed = HelmTeamBoardPhase(rawValue: raw) else {
                throw HelmLiveActivityMappingError.invalidValue("phase")
            }
            phase = parsed
        } else {
            phase = .live
        }
        var leaders: [HelmLeader] = []
        for index in 1...HelmTeamLiveAttributes.ContentState.leaderLimit {
            let prefix = "p\(index)"
            guard values["\(prefix)Id"] != nil else { break }
            leaders.append(
                HelmLeader(
                    id: try string("\(prefix)Id"),
                    position: try string("\(prefix)Pos"),
                    label: String(try string("\(prefix)Label").prefix(HelmLeader.labelLimit)),
                    toPar: try int("\(prefix)ToPar"),
                    thru: try int("\(prefix)Thru")
                ))
        }
        return HelmTeamLiveAttributes.ContentState(
            phase: phase,
            onCourse: max(0, try int("onCourse")),
            finished: max(0, try optionalInt("finished") ?? 0),
            leaders: leaders,
            savedAt: try date("savedAt")
        )
    }
}

// MARK: - The 4 KB budget

/// ActivityKit refuses a payload over 4 KB. Checked before every request and update so an oversized state fails in
/// the bridge, where it can be reported, rather than in the system, where it cannot.
enum HelmActivityPayloadBudget {
    static let maxBytes = 4096

    static func check<Attributes: Encodable, State: Encodable>(_ attributes: Attributes, _ state: State) throws {
        let encoder = JSONEncoder()
        let bytes = try encoder.encode(attributes).count + encoder.encode(state).count
        guard bytes <= maxBytes else { throw HelmLiveActivityMappingError.payloadTooLarge(bytes: bytes) }
    }
}
