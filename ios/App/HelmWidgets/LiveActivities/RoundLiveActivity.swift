// "Your round": the player's Live Activity. Lock Screen and banner, and every Dynamic Island presentation.

import ActivityKit
import SwiftUI
import WidgetKit

struct RoundLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: HelmRoundAttributes.self) { context in
            RoundLockScreenView(attributes: context.attributes, state: context.state, isStale: context.isStale)
                .activityBackgroundTint(HelmPalette.paper)
                .activitySystemActionForegroundColor(HelmPalette.ink)
                .widgetURL(RoundLinks.url(context.attributes, context.state))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    RoundIslandHole(state: context.state, isStale: context.isStale)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    RoundIslandScore(state: context.state, isStale: context.isStale)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(context.attributes.courseName)
                        .font(.caption)
                        .foregroundStyle(HelmPalette.inkSecondary)
                        .lineLimit(1)
                        .islandAppearance()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    RoundIslandFooter(state: context.state, isStale: context.isStale)
                }
            } compactLeading: {
                RoundCompactLeading(hole: context.state.hole, isStale: context.isStale)
            } compactTrailing: {
                ToParText(toPar: context.state.toPar, size: .compact, isDimmed: context.isStale)
                    .islandAppearance()
            } minimal: {
                ToParText(toPar: context.state.toPar, size: .minimal, isDimmed: context.isStale)
                    .islandAppearance()
            }
            .keylineTint(HelmPalette.accent)
            .widgetURL(RoundLinks.url(context.attributes, context.state))
        }
    }
}

// MARK: - Status

/// The one honest sentence about a round's data, resolved once per render. Stale outranks unsaved: once the card has
/// not heard from the app in 25 minutes, the last confirmed save time is the only claim it can make.
enum RoundStatus: Equatable {
    case saved(Date)
    case unsaved(count: Int)
    case stale(since: Date)
    case posted
    case notPosted

    init(state: HelmRoundAttributes.ContentState, isStale: Bool) {
        switch state.phase {
        case .posted:
            self = .posted
        case .notPosted:
            self = .notPosted
        case .playing:
            if isStale {
                self = .stale(since: state.savedAt)
            } else if state.unsaved > 0 {
                self = .unsaved(count: state.unsaved)
            } else {
                self = .saved(state.savedAt)
            }
        }
    }

    var isStale: Bool {
        if case .stale = self { return true }
        return false
    }
}

struct RoundStatusLabel: View {
    let status: RoundStatus

    var body: some View {
        Group {
            if let symbol {
                Label {
                    text
                } icon: {
                    Image(systemName: symbol)
                }
            } else {
                text
            }
        }
        .font(.caption.weight(.medium))
        .foregroundStyle(color)
        .lineLimit(1)
        .accessibilityElement(children: .combine)
    }

    private var text: Text {
        switch status {
        case .saved(let date): Text("Saved \(date, format: .dateTime.hour().minute())")
        case .unsaved(let count): Text("^[\(count) hole](inflect: true) not saved yet")
        case .stale(let date): Text("Not saved since \(date, format: .dateTime.hour().minute())")
        case .posted: Text("Posted")
        case .notPosted: Text("Not posted")
        }
    }

    private var symbol: String? {
        switch status {
        case .saved: nil
        case .unsaved: "arrow.triangle.2.circlepath"
        case .stale: "clock.badge.exclamationmark"
        case .posted: "checkmark.seal.fill"
        case .notPosted: "exclamationmark.circle"
        }
    }

    private var color: Color {
        switch status {
        case .saved: HelmPalette.inkSecondary
        case .posted: HelmPalette.accent
        case .unsaved, .stale, .notPosted: HelmPalette.caution
        }
    }
}

enum RoundLinks {
    /// A posted round opens its card; anything else opens the scorecard where it can be continued or posted. An https
    /// link, so the app opens it as it does a tapped universal link (App.swift, then DeepLinks.tsx).
    static func url(_ attributes: HelmRoundAttributes, _ state: HelmRoundAttributes.ContentState) -> URL {
        let path =
            state.phase == .posted
            ? HelmDeepLink.Path.round(attributes.roundId)
            : HelmDeepLink.Path.continueRound(attributes.roundId)
        return HelmDeepLink.webURL(path)
    }
}

// MARK: - Lock Screen and banner

/// Hero to-par on the leading side, the scorecard strip on the trailing side, one status line in the header.
struct RoundLockScreenView: View {
    let attributes: HelmRoundAttributes
    let state: HelmRoundAttributes.ContentState
    let isStale: Bool

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        let status = RoundStatus(state: state, isStale: isStale)
        // The Lock Screen truncates a Live Activity taller than 160 pt, so the layout is budgeted, not hoped for.
        // Up to xxxLarge (about 140 pt): one header line, then score beside hole and strip. At accessibility sizes
        // (about 152 pt at AX1): the strip goes, the status drops below the score, and every number stays. Past AX1
        // the card would clip the score it exists to show, so AX1 is the ceiling; the app carries the rest.
        Group {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 6) {
                    course
                    HStack(alignment: .center, spacing: 12) {
                        ToParText(toPar: state.toPar, size: .hero, isDimmed: status.isStale)
                        VStack(alignment: .leading, spacing: 0) {
                            progress
                            holeLine
                        }
                    }
                    .accessibilityElement(children: .combine)
                    RoundStatusLabel(status: status)
                }
                .padding(12)
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        course
                        Spacer(minLength: 8)
                        // The course truncates first: the player knows where they are, not whether it saved.
                        RoundStatusLabel(status: status).layoutPriority(1)
                    }
                    HStack(alignment: .bottom, spacing: 12) {
                        VStack(alignment: .leading, spacing: 0) {
                            ToParText(toPar: state.toPar, size: .hero, isDimmed: status.isStale)
                            progress
                        }
                        .accessibilityElement(children: .combine)
                        Spacer(minLength: 8)
                        VStack(alignment: .trailing, spacing: 6) {
                            holeLine
                            HoleMarkStrip(results: state.recent, currentHole: state.isTerminal ? nil : state.hole)
                        }
                    }
                }
                .padding(16)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(HelmPalette.ink)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    private var course: some View {
        Label {
            Text(attributes.courseName).lineLimit(1)
        } icon: {
            Image(systemName: "flag.fill").foregroundStyle(HelmPalette.accent)
        }
        .font(.subheadline.weight(.semibold))
    }

    private var progress: some View {
        SurfaceMotionReader { reduced in
            progressText
                .font(.subheadline.weight(.medium))
                .monospacedDigit()
                .foregroundStyle(HelmPalette.inkSecondary)
                .contentTransition(HelmSurfaceMotion.numeric(state.thru, reduced: reduced))
                .animation(HelmSurfaceMotion.score(reduced), value: state.thru)
                .accessibilityLabel(spokenProgress)
        }
    }

    private var spokenProgress: Text {
        switch state.phase {
        case .playing, .notPosted:
            return Text("through \(state.thru)")
        case .posted:
            if let strokes = state.strokes { return Text("final, \(strokes) strokes") }
            return Text("final")
        }
    }

    private var progressText: Text {
        switch state.phase {
        case .playing, .notPosted:
            return Text("Thru \(state.thru)")
        case .posted:
            if let strokes = state.strokes { return Text("Final · \(strokes)") }
            return Text("Final")
        }
    }

    @ViewBuilder private var holeLine: some View {
        switch state.phase {
        case .playing:
            SurfaceMotionReader { reduced in
                Text("Hole \(state.hole) · Par \(state.par)")
                    .font(.subheadline.weight(.semibold))
                    .monospacedDigit()
                    .contentTransition(HelmSurfaceMotion.numeric(state.hole, reduced: reduced))
                    .animation(HelmSurfaceMotion.score(reduced), value: state.hole)
                    .accessibilityLabel(Text("Now on hole \(state.hole), par \(state.par)"))
            }
        case .posted:
            Text("\(attributes.holeCount) holes")
                .font(.subheadline.weight(.semibold))
        case .notPosted:
            // The terminal state's onward action, said where the eye already is.
            Label("Post or resume", systemImage: "arrow.up.forward")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(HelmPalette.accent)
        }
    }
}

// MARK: - Dynamic Island

struct RoundIslandHole: View {
    let state: HelmRoundAttributes.ContentState
    let isStale: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Label {
                Text("Hole \(state.hole)")
            } icon: {
                Image(systemName: isStale ? "clock.badge.exclamationmark" : "flag.fill")
                    .foregroundStyle(isStale ? HelmPalette.caution : HelmPalette.accent)
            }
            .font(.headline)
            .monospacedDigit()
            Text("Par \(state.par)")
                .font(.caption)
                .foregroundStyle(HelmPalette.inkSecondary)
        }
        .foregroundStyle(HelmPalette.ink)
        .accessibilityElement(children: .combine)
        .dynamicIsland(verticalPlacement: .belowIfTooWide)
        .islandAppearance()
    }
}

struct RoundIslandScore: View {
    let state: HelmRoundAttributes.ContentState
    let isStale: Bool

    var body: some View {
        VStack(alignment: .trailing, spacing: 0) {
            ToParText(toPar: state.toPar, size: .island, isDimmed: isStale)
            Text("Thru \(state.thru)")
                .font(.caption)
                .monospacedDigit()
                .foregroundStyle(HelmPalette.inkSecondary)
        }
        .accessibilityElement(children: .combine)
        .islandAppearance()
    }
}

struct RoundIslandFooter: View {
    let state: HelmRoundAttributes.ContentState
    let isStale: Bool

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            HoleMarkStrip(
                results: state.recent,
                currentHole: state.isTerminal ? nil : state.hole,
                showsHoleNumbers: false
            )
            Spacer(minLength: 8)
            RoundStatusLabel(status: RoundStatus(state: state, isStale: isStale))
        }
        .islandAppearance()
    }
}

/// The flag and the hole number; the clock instead of the flag once the round goes stale, so even the smallest
/// presentation says the number may be behind. iOS 27 draws compact views in landscape too, where the pill is
/// narrower: there the number goes and the glyph stays.
struct RoundCompactLeading: View {
    let hole: Int
    let isStale: Bool

    var body: some View {
        if #available(iOS 27.0, *) {
            WidthAwareRoundCompactLeading(hole: hole, isStale: isStale)
        } else {
            RoundCompactHole(hole: hole, isStale: isStale, showsNumber: true)
        }
    }
}

@available(iOS 27.0, *)
private struct WidthAwareRoundCompactLeading: View {
    let hole: Int
    let isStale: Bool

    @Environment(\.isDynamicIslandLimitedInWidth) private var isLimitedInWidth

    var body: some View {
        RoundCompactHole(hole: hole, isStale: isStale, showsNumber: !isLimitedInWidth)
    }
}

private struct RoundCompactHole: View {
    let hole: Int
    let isStale: Bool
    let showsNumber: Bool

    var body: some View {
        SurfaceMotionReader { reduced in
            HStack(spacing: 4) {
                Image(systemName: isStale ? "clock.badge.exclamationmark" : "flag.fill")
                    .foregroundStyle(isStale ? HelmPalette.caution : HelmPalette.accent)
                if showsNumber {
                    Text(hole, format: .number)
                        .monospacedDigit()
                        .foregroundStyle(HelmPalette.ink)
                        .contentTransition(HelmSurfaceMotion.numeric(hole, reduced: reduced))
                        .animation(HelmSurfaceMotion.score(reduced), value: hole)
                }
            }
            .font(.callout.weight(.semibold))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(isStale ? Text("Hole \(hole), not saved recently") : Text("Hole \(hole)"))
        .islandAppearance()
    }
}
