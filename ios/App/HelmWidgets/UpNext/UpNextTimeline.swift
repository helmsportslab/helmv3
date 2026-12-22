// Up Next: entries and the timeline plan. Pure functions of (snapshot, now, calendar), so every state is previewable
// and the plan is testable without WidgetKit running.

import Foundation
import WidgetKit

struct UpNextEntry: TimelineEntry, Sendable {
    enum State: Hashable {
        /// The next event and up to three after it.
        case upcoming(next: HelmTeamEvent, later: [HelmTeamEvent])
        /// Nothing in the window the web read, which ends at `through`.
        case empty(through: Date)
        case signedOut
        /// The app has never written a schedule, or what it wrote cannot be read.
        case needsApp
        /// The window the web read has passed; the widget will not guess past it.
        case outOfDate(lastUpdated: Date)
    }

    let date: Date
    let state: State
    /// Kept as plain values so the entry is Sendable; WidgetKit's relevance type is not.
    var ranking: UpNextRanking?

    var relevance: TimelineEntryRelevance? {
        ranking.map { TimelineEntryRelevance(score: $0.score, duration: $0.duration) }
    }

    /// Every state taps through somewhere useful; none is a dead end.
    var url: URL {
        switch state {
        case .upcoming(let next, _):
            HelmDeepLink.url(next.safeRoute, source: .widget)
        case .signedOut:
            HelmDeepLink.url(HelmDeepLink.Path.login(next: HelmDeepLink.Path.calendar), source: .widget)
        case .empty, .needsApp, .outOfDate:
            HelmDeepLink.url(HelmDeepLink.Path.calendar, source: .widget)
        }
    }
}

/// Smart Stack rank: a score, and how long it holds (0 = until the next entry).
struct UpNextRanking: Hashable, Sendable {
    let score: Float
    let duration: TimeInterval
}

enum UpNextPlanner {
    /// The accessory-circular ring fills over the twelve hours before an event.
    static let leadIn: TimeInterval = 12 * 3600
    static let ringStep: TimeInterval = 30 * 60
    static let laterLimit = 3
    static let maxEntries = 60
    static let horizon: TimeInterval = 24 * 3600
    static let reloadAfter: TimeInterval = 6 * 3600

    typealias SnapshotRead = HelmSnapshotRead<HelmUpNextSnapshot>

    static func plan(_ read: SnapshotRead, now: Date, calendar: Calendar) -> Timeline<UpNextEntry> {
        let fallbackReload = now.addingTimeInterval(reloadAfter)
        switch read {
        case .missing, .unreadable:
            return Timeline(entries: [UpNextEntry(date: now, state: .needsApp)], policy: .after(fallbackReload))
        case .value(let snapshot):
            guard snapshot.session == .signedIn else {
                return Timeline(entries: [UpNextEntry(date: now, state: .signedOut)], policy: .after(fallbackReload))
            }
            let entries = transitionDates(snapshot, now: now, calendar: calendar).map {
                entry(at: $0, snapshot: snapshot, calendar: calendar)
            }
            // The web reloads this timeline whenever it writes a new schedule; the policy is only the backstop.
            return Timeline(entries: entries, policy: .after(fallbackReload))
        }
    }

    /// Every moment the widget's content changes in the next day: now, each start and end, the ring's half-hour steps
    /// before a start, midnights (so "Tomorrow" turns into "Today" on time) and the end of the web's window. Entries
    /// in one timeline cost no refresh budget; only reloads do.
    static func transitionDates(_ snapshot: HelmUpNextSnapshot, now: Date, calendar: Calendar) -> [Date] {
        let limit = now.addingTimeInterval(horizon)
        var dates: Set<Date> = [now, snapshot.coversThrough]
        for event in snapshot.events {
            dates.insert(event.start)
            dates.insert(event.effectiveEnd(calendar: calendar))
            var step = event.start.addingTimeInterval(-leadIn)
            while step < event.start {
                dates.insert(step)
                step.addTimeInterval(ringStep)
            }
        }
        var midnight = calendar.startOfDay(for: now)
        for _ in 0..<2 {
            guard let next = calendar.date(byAdding: .day, value: 1, to: midnight) else { break }
            dates.insert(next)
            midnight = next
        }
        return Array(dates.filter { $0 >= now && $0 <= limit }.sorted().prefix(maxEntries))
    }

    static func entry(at date: Date, snapshot: HelmUpNextSnapshot, calendar: Calendar) -> UpNextEntry {
        guard date <= snapshot.coversThrough else {
            return UpNextEntry(date: date, state: .outOfDate(lastUpdated: snapshot.writtenAt))
        }
        let upcoming = snapshot.events
            .filter { $0.effectiveEnd(calendar: calendar) > date }
            .sorted { $0.start < $1.start }
        guard let next = upcoming.first else {
            return UpNextEntry(date: date, state: .empty(through: snapshot.coversThrough))
        }
        return UpNextEntry(
            date: date,
            state: .upcoming(next: next, later: Array(upcoming.dropFirst().prefix(laterLimit))),
            ranking: ranking(for: next, at: date, calendar: calendar)
        )
    }

    /// Smart Stack ranking: an event under way, or starting within two hours, rises to the top of a stack.
    static func ranking(for event: HelmTeamEvent, at date: Date, calendar: Calendar) -> UpNextRanking {
        if event.isHappening(at: date, calendar: calendar) {
            let remaining = event.effectiveEnd(calendar: calendar).timeIntervalSince(date)
            return UpNextRanking(score: 1, duration: remaining)
        }
        let untilStart = event.start.timeIntervalSince(date)
        if untilStart <= 2 * 3600 {
            return UpNextRanking(score: 0.8, duration: untilStart)
        }
        return UpNextRanking(score: 0.1, duration: 0)
    }

    /// 0 twelve hours out, approaching 1 at the start; nil outside the lead-in.
    static func leadInProgress(to start: Date, at date: Date) -> Double? {
        let remaining = start.timeIntervalSince(date)
        guard remaining > 0, remaining <= leadIn else { return nil }
        return 1 - remaining / leadIn
    }
}

struct UpNextProvider: TimelineProvider {
    func placeholder(in context: Context) -> UpNextEntry {
        .gallery(now: Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (UpNextEntry) -> Void) {
        // The widget gallery shows a representative event, not the person's (possibly empty) schedule.
        if context.isPreview {
            completion(.gallery(now: Date()))
            return
        }
        let timeline = UpNextPlanner.plan(HelmSnapshotStore.readUpNext(), now: Date(), calendar: .current)
        completion(timeline.entries.first ?? UpNextEntry(date: Date(), state: .needsApp))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<UpNextEntry>) -> Void) {
        completion(UpNextPlanner.plan(HelmSnapshotStore.readUpNext(), now: Date(), calendar: .current))
    }
}

extension UpNextEntry {
    /// The gallery and placeholder entry. WidgetKit redacts the placeholder itself.
    static func gallery(now: Date) -> UpNextEntry {
        let start = Calendar.current.date(byAdding: .day, value: 1, to: now) ?? now
        let practice = HelmTeamEvent(
            id: "gallery",
            title: String(localized: "Short game: wedges"),
            kind: .practice,
            start: start,
            end: start.addingTimeInterval(2 * 3600),
            allDay: false,
            place: String(localized: "North range"),
            route: nil
        )
        return UpNextEntry(date: now, state: .upcoming(next: practice, later: []))
    }
}
