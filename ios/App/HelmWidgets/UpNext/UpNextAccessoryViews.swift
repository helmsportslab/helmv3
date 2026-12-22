// Up Next, Lock Screen families (accessoryRectangular, accessoryCircular, accessoryInline). These render in the
// vibrant mode: colour is replaced by luminance, so hierarchy comes from `.secondary` and weight, never from hue.

import SwiftUI
import WidgetKit

// MARK: - Lock Screen: rectangular

/// Calendar's own order: what, then when, then where.
struct UpNextRectangularView: View {
    let entry: UpNextEntry

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        Group {
            switch entry.state {
            case .upcoming(let next, _):
                VStack(alignment: .leading, spacing: 0) {
                    Label {
                        Text(next.title).lineLimit(1)
                    } icon: {
                        Image(systemName: next.kind.symbol)
                    }
                    .font(.headline)
                    .widgetAccentable()
                    Text(verbatim: whenLine(next))
                        .font(.subheadline)
                        .monospacedDigit()
                        .lineLimit(1)
                    // Three lines fit the rectangle at standard sizes; at accessibility sizes the place gives way.
                    if let place = next.place, !place.isEmpty, !dynamicTypeSize.isAccessibilitySize {
                        Text(place)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(verbatim: UpNextFormat.spoken(next, now: entry.date)))
            default:
                VStack(alignment: .leading, spacing: 0) {
                    Label(AccessoryStatus.title(entry.state), systemImage: AccessoryStatus.symbol(entry.state))
                        .font(.headline)
                        .widgetAccentable()
                    Text(AccessoryStatus.action(entry.state))
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                .accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func whenLine(_ event: HelmTeamEvent) -> String {
        if event.isHappening(at: entry.date, calendar: .current) {
            let end = event.effectiveEnd(calendar: .current).formatted(date: .omitted, time: .shortened)
            return String(localized: "Now · until \(end)")
        }
        return "\(UpNextFormat.day(event.start, relativeTo: entry.date)) · \(UpNextFormat.time(event))"
    }
}

/// Short words for the accessory families, where a sentence will not fit.
enum AccessoryStatus {
    static func title(_ state: UpNextEntry.State) -> String {
        switch state {
        case .empty: String(localized: "Nothing scheduled")
        case .signedOut: String(localized: "Sign in to Helm")
        case .needsApp, .outOfDate: String(localized: "Schedule out of date")
        case .upcoming: String(localized: "Up next")
        }
    }

    static func action(_ state: UpNextEntry.State) -> String {
        switch state {
        case .empty: String(localized: "Open calendar")
        case .signedOut: String(localized: "Tap to sign in")
        case .needsApp, .outOfDate: String(localized: "Open Helm to refresh")
        case .upcoming: String(localized: "Open calendar")
        }
    }

    static func symbol(_ state: UpNextEntry.State) -> String {
        switch state {
        case .empty: "calendar"
        case .signedOut: "person.crop.circle"
        case .needsApp, .outOfDate: "clock.arrow.circlepath"
        case .upcoming: "calendar"
        }
    }
}

// MARK: - Lock Screen: circular

/// Inside twelve hours, a ring that fills toward the start with the start time in its centre and the event's glyph
/// beneath. Under way: the glyph and "Now". Further out: the glyph and the weekday.
struct UpNextCircularView: View {
    let entry: UpNextEntry

    var body: some View {
        Group {
            switch entry.state {
            case .upcoming(let next, _):
                upcoming(next)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text(verbatim: UpNextFormat.spoken(next, now: entry.date)))
            default:
                ZStack {
                    AccessoryWidgetBackground()
                    Image(systemName: AccessoryStatus.symbol(entry.state))
                        .font(.title3)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Text(AccessoryStatus.title(entry.state)))
            }
        }
        .widgetAccentable()
    }

    @ViewBuilder
    private func upcoming(_ next: HelmTeamEvent) -> some View {
        if next.isHappening(at: entry.date, calendar: .current) {
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Image(systemName: next.kind.symbol).font(.body)
                    Text("Now").font(.caption2.weight(.bold))
                }
            }
        } else if let progress = UpNextPlanner.leadInProgress(to: next.start, at: entry.date) {
            Gauge(value: progress) {
                Image(systemName: next.kind.symbol)
            } currentValueLabel: {
                Text(next.start, format: .dateTime.hour(.defaultDigits(amPM: .omitted)).minute())
                    .monospacedDigit()
            }
            .gaugeStyle(.accessoryCircular)
        } else {
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Image(systemName: next.kind.symbol).font(.body)
                    Text(next.start, format: .dateTime.weekday(.abbreviated))
                        .font(.caption2.weight(.bold))
                        .textCase(.uppercase)
                }
            }
        }
    }
}

// MARK: - Lock Screen: inline

/// One line above the clock. Three candidates, longest first; `ViewThatFits` picks the first that fits.
struct UpNextInlineView: View {
    let entry: UpNextEntry

    var body: some View {
        switch entry.state {
        case .upcoming(let next, _):
            let day = UpNextFormat.day(next.start, relativeTo: entry.date)
            let time = UpNextFormat.time(next)
            ViewThatFits(in: .horizontal) {
                Label {
                    Text(verbatim: "\(next.kind.title) · \(day) \(time)")
                } icon: {
                    Image(systemName: next.kind.symbol)
                }
                Label {
                    Text(verbatim: "\(next.kind.title) \(time)")
                } icon: {
                    Image(systemName: next.kind.symbol)
                }
                Label {
                    Text(verbatim: time)
                } icon: {
                    Image(systemName: next.kind.symbol)
                }
            }
        default:
            Label(AccessoryStatus.title(entry.state), systemImage: AccessoryStatus.symbol(entry.state))
        }
    }
}
