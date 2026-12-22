// HelmShared: source-shared. Target membership: App (writes) and HelmWidgets (reads).

import Foundation

/// Widget kinds, shared so the app can reload exactly the timeline whose data it just wrote.
enum HelmWidgetKind {
    static let upNext = "HelmUpNext"
}

/// What the web writes for the Up Next widget through `snapshot.write { key: 'upNext', value, reloadTimelines: true }`.
///
///     { "v": 1, "session": "signedIn", "writtenAt": "2026-12-16T14:41:07.123Z",
///       "coversThrough": "2026-12-23T07:59:59.000Z",
///       "events": [ { "id": "evt_9", "title": "Short game: wedges", "kind": "practice",
///                     "start": "2026-12-17T14:30:00.000Z", "end": "2026-12-17T16:30:00.000Z",
///                     "allDay": false, "place": "North range", "route": "/golf/dashboard/calendar?event=evt_9" } ] }
///
/// `coversThrough` is the end of the window the web actually read (at least seven days). The widget only says
/// "Nothing scheduled this week" when the window covers the week; past it, it asks to be refreshed instead of
/// claiming an empty calendar it never saw.
struct HelmUpNextSnapshot: Codable, Sendable, Equatable {
    enum Session: String, Codable, Sendable {
        case signedIn
        case signedOut
    }

    /// Contract version, `v` on the wire.
    var version: Int
    var session: Session
    var writtenAt: Date
    var coversThrough: Date
    /// Upcoming events, soonest first, at most eight. Past events are dropped by the reader regardless.
    var events: [HelmTeamEvent]

    private enum CodingKeys: String, CodingKey {
        case version = "v"
        case session
        case writtenAt
        case coversThrough
        case events
    }
}

struct HelmTeamEvent: Codable, Sendable, Hashable, Identifiable {
    enum Kind: String, Codable, Sendable, CaseIterable {
        case practice
        case qualifier
        case tournament
        case travel
        case `class`
        case meeting
        case other

        /// An event kind this build does not know yet reads as `other`, never as a decode failure.
        init(from decoder: any Decoder) throws {
            let raw = try decoder.singleValueContainer().decode(String.self)
            self = Kind(rawValue: raw) ?? .other
        }
    }

    var id: String
    var title: String
    var kind: Kind
    var start: Date
    var end: Date?
    var allDay: Bool?
    var place: String?
    /// A Clubhouse path for this event. Anything that is not a safe `/golf/` path falls back to the calendar.
    var route: String?

    /// When the event stops being "up next". An event with no end lasts an hour; an all-day event lasts its day.
    func effectiveEnd(calendar: Calendar) -> Date {
        if let end, end > start { return end }
        if allDay == true, let nextDay = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: start)) {
            return nextDay
        }
        return start.addingTimeInterval(3600)
    }

    func isHappening(at date: Date, calendar: Calendar) -> Bool {
        start <= date && date < effectiveEnd(calendar: calendar)
    }

    var safeRoute: String {
        guard let route, HelmDeepLink.isSafePath(route) else { return HelmDeepLink.Path.calendar }
        return route
    }
}

/// The result of reading a snapshot. "Never written" and "unreadable" are different facts, and neither one is
/// "nothing scheduled".
enum HelmSnapshotRead<Value: Sendable>: Sendable {
    case value(Value)
    case missing
    case unreadable
}

/// The App Group container both targets share. Files, not `UserDefaults`: the web's JSON is stored as it came, and a
/// write is one atomic rename the widget can never observe half-done.
enum HelmSnapshotStore {
    static let appGroup = "group.com.helmsportslabs.golfhelm"
    static let upNextKey = "upNext"

    static func fileURL(for key: String) -> URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent("snapshot-\(key).json", isDirectory: false)
    }

    /// App side: the `snapshot.write` handler stores the value JSON exactly as the web sent it.
    static func write(_ json: Data, key: String) throws {
        guard let url = fileURL(for: key) else { throw CocoaError(.fileNoSuchFile) }
        try json.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    static func readUpNext() -> HelmSnapshotRead<HelmUpNextSnapshot> {
        guard let url = fileURL(for: upNextKey), let data = try? Data(contentsOf: url) else { return .missing }
        guard let snapshot = try? decoder().decode(HelmUpNextSnapshot.self, from: data), snapshot.version == 1 else {
            return .unreadable
        }
        return .value(snapshot)
    }

    /// ISO 8601 with or without milliseconds, or epoch milliseconds, matching the Live Activity payload.
    static func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            if let milliseconds = try? container.decode(Double.self) {
                return Date(timeIntervalSince1970: milliseconds / 1000)
            }
            let text = try container.decode(String.self)
            guard let date = HelmWireDate.parse(text) else {
                throw DecodingError.dataCorruptedError(in: container, debugDescription: "Not an ISO 8601 date: \(text)")
            }
            return date
        }
        return decoder
    }
}
