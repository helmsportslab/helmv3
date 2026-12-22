// Up Next, Home Screen families (systemSmall, systemMedium) and the event vocabulary every family shares. Each family
// view takes the entry and nothing else, so previews can render any family at any Dynamic Type size or rendering
// mode without WidgetKit's get-only `widgetFamily`.

import SwiftUI
import WidgetKit

// MARK: - Event vocabulary

extension HelmTeamEvent.Kind {
    var symbol: String {
        switch self {
        case .practice: "figure.golf"
        case .qualifier: "flag.checkered"
        case .tournament: "trophy"
        case .travel: "bus"
        case .class: "graduationcap"
        case .meeting: "person.3"
        case .other: "calendar"
        }
    }

    var title: String {
        switch self {
        case .practice: String(localized: "Practice")
        case .qualifier: String(localized: "Qualifier")
        case .tournament: String(localized: "Tournament")
        case .travel: String(localized: "Travel")
        case .class: String(localized: "Class")
        case .meeting: String(localized: "Meeting")
        case .other: String(localized: "Event")
        }
    }
}

enum UpNextFormat {
    /// "Today", "Tomorrow", "Thursday", or "Thu, Dec 24" past a week. Entries land on midnight, so this is computed
    /// against the entry's own date and is never a day behind.
    static func day(_ date: Date, relativeTo now: Date, calendar: Calendar = .current) -> String {
        if calendar.isDate(date, inSameDayAs: now) { return String(localized: "Today") }
        let tomorrow = calendar.date(byAdding: .day, value: 1, to: now) ?? now
        if calendar.isDate(date, inSameDayAs: tomorrow) { return String(localized: "Tomorrow") }
        let days =
            calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: date)).day
            ?? 0
        if days < 7 { return date.formatted(.dateTime.weekday(.wide)) }
        return date.formatted(.dateTime.weekday(.abbreviated).month(.abbreviated).day())
    }

    /// "7:30 AM", or "All day".
    static func time(_ event: HelmTeamEvent) -> String {
        event.allDay == true ? String(localized: "All day") : event.start.formatted(date: .omitted, time: .shortened)
    }

    /// One sentence for VoiceOver: "Up next: Practice, Short game: wedges. Tomorrow, 7:30 AM. North range."
    static func spoken(_ event: HelmTeamEvent, now: Date) -> String {
        let when = "\(day(event.start, relativeTo: now)), \(time(event))"
        let place = event.place.map { ". \($0)" } ?? ""
        return String(localized: "Up next: \(event.kind.title), \(event.title). \(when)\(place).")
    }
}

/// "PRACTICE" with its glyph, in the frame's green. Marked accentable, so a tinted or clear Home Screen keeps it as
/// the one tinted element and draws the rest in its monochrome ink.
struct EventKindLabel: View {
    let kind: HelmTeamEvent.Kind

    var body: some View {
        Label {
            Text(kind.title).textCase(.uppercase)
        } icon: {
            Image(systemName: kind.symbol)
        }
        .font(.caption2.weight(.bold))
        .foregroundStyle(HelmPalette.accent)
        .widgetAccentable()
    }
}

/// The day and the time, or "Now, until 9:00 AM" while the event is under way.
struct EventWhen: View {
    let event: HelmTeamEvent
    let now: Date

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if event.isHappening(at: now, calendar: .current) {
                Text("Now")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(HelmPalette.accent)
                    .widgetAccentable()
                Text("Until \(event.effectiveEnd(calendar: .current), format: .dateTime.hour().minute())")
                    .font(.title3.weight(.semibold))
            } else {
                Text(UpNextFormat.day(event.start, relativeTo: now))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(HelmPalette.inkSecondary)
                Text(UpNextFormat.time(event))
                    .font(.title3.weight(.semibold))
                    .monospacedDigit()
            }
        }
        .foregroundStyle(HelmPalette.ink)
    }
}

// MARK: - System small

struct UpNextSmallView: View {
    let entry: UpNextEntry

    var body: some View {
        Group {
            switch entry.state {
            case .upcoming(let next, _):
                NextEventColumn(event: next, now: entry.date)
            default:
                UpNextStatusView(state: entry.state, now: entry.date)
            }
        }
        .dynamicTypeSize(...HomeScreenType.ceiling)
    }
}

/// The Home Screen faces have about 138 pt of content height. Up to xxxLarge everything shows; at accessibility
/// sizes the kind label, place and second column give way so the title, day and time stay whole; past AX2 the
/// time itself would clip, so AX2 is the ceiling and the app carries larger sizes.
enum HomeScreenType {
    static let ceiling = DynamicTypeSize.accessibility2
}

/// The next event as a column: kind, title, then when and where pinned to the bottom edge. The day and time take
/// their space first; the title truncates into what is left.
struct NextEventColumn: View {
    let event: HelmTeamEvent
    let now: Date
    var showsCountdown = false

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if !dynamicTypeSize.isAccessibilitySize {
                EventKindLabel(kind: event.kind)
            }
            Text(event.title)
                .font(.headline)
                .foregroundStyle(HelmPalette.ink)
                .lineLimit(dynamicTypeSize.isAccessibilitySize ? 2 : 3)
            Spacer(minLength: 4)
            EventWhen(event: event, now: now)
                .layoutPriority(1)
            if showsCountdown, !event.isHappening(at: now, calendar: .current) {
                StartCountdown(start: event.start, now: now)
            }
            // At accessibility sizes the place gives way: the title, day and time are what decide where to be.
            if let place = event.place, !place.isEmpty, !dynamicTypeSize.isAccessibilitySize {
                Text(place)
                    .font(.caption)
                    .foregroundStyle(HelmPalette.inkSecondary)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: UpNextFormat.spoken(event, now: now)))
    }
}

/// "in 2 hr, 15 min", drawn by the system a minute at a time (iOS 18), only inside the twelve-hour lead-in. It counts
/// toward a fixed start time, so it is a true clock, not a liveness effect. Below iOS 18 the absolute time above it
/// is the whole answer.
private struct StartCountdown: View {
    let start: Date
    let now: Date

    var body: some View {
        if #available(iOS 18.0, *), UpNextPlanner.leadInProgress(to: start, at: now) != nil {
            Text(.currentDate, format: .reference(to: start, allowedFields: [.hour, .minute]))
                .font(.caption)
                .foregroundStyle(HelmPalette.inkSecondary)
                .lineLimit(1)
        }
    }
}

// MARK: - System medium

/// The next event on the leading half; the rest of the week on the trailing half, each row its own link. The extra
/// width earns a second column of content, not a wider copy of the small widget.
struct UpNextMediumView: View {
    let entry: UpNextEntry

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        Group {
            switch entry.state {
            case .upcoming(let next, let later):
                if dynamicTypeSize.isAccessibilitySize {
                    // One column at accessibility sizes: the next event gets the full width.
                    NextEventColumn(event: next, now: entry.date, showsCountdown: true)
                } else {
                    columns(next: next, later: Array(later.prefix(laterRows)))
                }
            default:
                UpNextStatusView(state: entry.state, now: entry.date)
            }
        }
        .dynamicTypeSize(...HomeScreenType.ceiling)
    }

    /// Three later rows fit at Large and below, two up to xxxLarge.
    private var laterRows: Int { dynamicTypeSize > .large ? 2 : 3 }

    private func columns(next: HelmTeamEvent, later: [HelmTeamEvent]) -> some View {
        HStack(alignment: .top, spacing: 14) {
            NextEventColumn(event: next, now: entry.date, showsCountdown: true)
            Divider()
            VStack(alignment: .leading, spacing: 8) {
                Text("Later")
                    .font(.caption2.weight(.bold))
                    .textCase(.uppercase)
                    .foregroundStyle(HelmPalette.inkSecondary)
                if later.isEmpty {
                    Text("Nothing else scheduled")
                        .font(.caption)
                        .foregroundStyle(HelmPalette.inkSecondary)
                }
                ForEach(later) { event in
                    Link(destination: HelmDeepLink.url(event.safeRoute, source: .widget)) {
                        LaterRow(event: event, now: entry.date)
                    }
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }
}

private struct LaterRow: View {
    let event: HelmTeamEvent
    let now: Date

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Image(systemName: event.kind.symbol)
                .font(.caption2)
                .foregroundStyle(HelmPalette.accent)
                .widgetAccentable()
            VStack(alignment: .leading, spacing: 0) {
                Text(event.title)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(HelmPalette.ink)
                    .lineLimit(1)
                Text(verbatim: "\(UpNextFormat.day(event.start, relativeTo: now)) · \(UpNextFormat.time(event))")
                    .font(.caption2)
                    .monospacedDigit()
                    .foregroundStyle(HelmPalette.inkSecondary)
                    .lineLimit(1)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: UpNextFormat.spoken(event, now: now)))
    }
}

// MARK: - Empty, signed out, needs the app, out of date

/// Every non-event state: what is true, and the one thing to do about it. The whole widget is the action (its
/// `widgetURL`); the last line names where the tap goes.
struct UpNextStatusView: View {
    let state: UpNextEntry.State
    let now: Date

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        // At accessibility sizes the glyph and the detail give way; the statement and the action stay.
        VStack(alignment: .leading, spacing: 4) {
            if !dynamicTypeSize.isAccessibilitySize {
                Image(systemName: content.symbol)
                    .font(.title3)
                    .foregroundStyle(HelmPalette.accent)
                    .widgetAccentable()
                    .accessibilityHidden(true)
            }
            Text(content.title)
                .font(.headline)
                .foregroundStyle(HelmPalette.ink)
                .lineLimit(3)
            if let detail = content.detail, !dynamicTypeSize.isAccessibilitySize {
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(HelmPalette.inkSecondary)
                    .lineLimit(2)
            }
            Spacer(minLength: 0)
            Label(content.action, systemImage: "arrow.up.forward")
                .font(.caption.weight(.semibold))
                .foregroundStyle(HelmPalette.accent)
                .widgetAccentable()
                .lineLimit(1)
                .layoutPriority(1)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .accessibilityElement(children: .combine)
    }

    private struct Content {
        let symbol: String
        let title: String
        let detail: String?
        let action: String
    }

    private var content: Content {
        switch state {
        case .empty(let through):
            let coversWeek = through.timeIntervalSince(now) >= 6 * 24 * 3600
            let title =
                coversWeek
                ? String(localized: "Nothing scheduled this week")
                : String(localized: "Nothing scheduled through \(through.formatted(.dateTime.weekday(.wide)))")
            return Content(
                symbol: "calendar",
                title: title,
                detail: String(localized: "New team events show up here."),
                action: String(localized: "Open calendar")
            )
        case .signedOut:
            return Content(
                symbol: "person.crop.circle",
                title: String(localized: "Sign in to Helm"),
                detail: String(localized: "Your team's next event shows up here."),
                action: String(localized: "Sign in")
            )
        case .needsApp:
            return Content(
                symbol: "arrow.clockwise",
                title: String(localized: "Open Helm to load your schedule"),
                detail: nil,
                action: String(localized: "Open Helm")
            )
        case .outOfDate(let lastUpdated):
            return Content(
                symbol: "clock.arrow.circlepath",
                title: String(localized: "Schedule out of date"),
                detail: String(localized: "Last updated \(UpNextFormat.day(lastUpdated, relativeTo: now))"),
                action: String(localized: "Refresh in Helm")
            )
        case .upcoming:
            return Content(symbol: "calendar", title: "", detail: nil, action: String(localized: "Open calendar"))
        }
    }
}
