// "Team live": the coach's Live Activity for a qualifier or tournament day.

import ActivityKit
import SwiftUI
import WidgetKit

struct TeamLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: HelmTeamLiveAttributes.self) { context in
            TeamLockScreenView(attributes: context.attributes, state: context.state, isStale: context.isStale)
                .activityBackgroundTint(HelmPalette.paper)
                .activitySystemActionForegroundColor(HelmPalette.ink)
                .widgetURL(TeamLinks.board(context.attributes))
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    TeamIslandOnCourse(state: context.state, isStale: context.isStale)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    TeamIslandLeader(state: context.state, isStale: context.isStale)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(TeamText.eventTitle(context.attributes))
                        .font(.caption)
                        .foregroundStyle(HelmPalette.inkSecondary)
                        .lineLimit(1)
                        .islandAppearance()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    // The island only shows on an unlocked phone, so it keeps the short labels.
                    TeamBoard(
                        attributes: context.attributes,
                        leaders: context.state.leaders,
                        showsNames: true,
                        isStale: context.isStale
                    )
                    .islandAppearance()
                }
            } compactLeading: {
                TeamCompactLeading(onCourse: context.state.onCourse, isStale: context.isStale)
            } compactTrailing: {
                TeamLeaderScore(state: context.state, size: .compact, isStale: context.isStale)
                    .islandAppearance()
            } minimal: {
                TeamLeaderScore(state: context.state, size: .minimal, isStale: context.isStale)
                    .islandAppearance()
            }
            .keylineTint(HelmPalette.accent)
            .widgetURL(TeamLinks.board(context.attributes))
        }
    }
}

// MARK: - Shared pieces

enum TeamLinks {
    static func board(_ attributes: HelmTeamLiveAttributes) -> URL {
        HelmDeepLink.url(HelmDeepLink.Path.liveEvent(attributes.eventId), source: .widget)
    }

    static func player(_ attributes: HelmTeamLiveAttributes, _ leader: HelmLeader) -> URL {
        HelmDeepLink.url(HelmDeepLink.Path.liveEvent(attributes.eventId, player: leader.id), source: .widget)
    }
}

enum TeamText {
    /// "Spring Qualifier · Round 2".
    static func eventTitle(_ attributes: HelmTeamLiveAttributes) -> String {
        guard let round = attributes.roundLabel, !round.isEmpty else { return attributes.eventName }
        return "\(attributes.eventName) · \(round)"
    }
}

enum TeamBoardStatus: Equatable {
    case updated(Date)
    case stale(since: Date)
    case final

    init(state: HelmTeamLiveAttributes.ContentState, isStale: Bool) {
        if state.phase == .final {
            self = .final
        } else if isStale {
            self = .stale(since: state.savedAt)
        } else {
            self = .updated(state.savedAt)
        }
    }

    var isStale: Bool {
        if case .stale = self { return true }
        return false
    }
}

struct TeamStatusLabel: View {
    let status: TeamBoardStatus

    var body: some View {
        Group {
            switch status {
            case .updated(let date):
                Text("Updated \(date, format: .dateTime.hour().minute())")
                    .foregroundStyle(HelmPalette.inkSecondary)
            case .stale(let date):
                Label {
                    Text("Not updated since \(date, format: .dateTime.hour().minute())")
                } icon: {
                    Image(systemName: "clock.badge.exclamationmark")
                }
                .foregroundStyle(HelmPalette.caution)
            case .final:
                Label("Final", systemImage: "flag.checkered")
                    .foregroundStyle(HelmPalette.accent)
            }
        }
        .font(.caption.weight(.medium))
        .lineLimit(1)
        .accessibilityElement(children: .combine)
    }
}

/// The top of the board: position, short label, to-par, thru. Each row links to that player on the live board.
struct TeamBoard: View {
    let attributes: HelmTeamLiveAttributes
    let leaders: [HelmLeader]
    let showsNames: Bool
    /// Stale scores keep their numbers and lose their colour, as on the round card.
    var isStale = false

    @ScaledMetric(relativeTo: .subheadline) private var positionWidth: CGFloat = 28
    @ScaledMetric(relativeTo: .footnote) private var thruWidth: CGFloat = 56

    var body: some View {
        SurfaceMotionReader { reduced in
            VStack(alignment: .leading, spacing: 3) {
                if leaders.isEmpty {
                    Text("No scores yet")
                        .font(.subheadline)
                        .foregroundStyle(HelmPalette.inkSecondary)
                }
                ForEach(leaders) { leader in
                    Link(destination: TeamLinks.player(attributes, leader)) {
                        row(leader)
                    }
                    .transition(.opacity)
                }
            }
            .animation(HelmSurfaceMotion.board(reduced), value: leaders)
        }
    }

    private func row(_ leader: HelmLeader) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(leader.position)
                .font(.subheadline.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(HelmPalette.inkSecondary)
                .frame(minWidth: positionWidth, alignment: .leading)
            if showsNames {
                Text(leader.label)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(HelmPalette.ink)
                    .lineLimit(1)
                    .privacySensitive()
            }
            Spacer(minLength: 8)
            ToParText(toPar: leader.toPar, size: .row, isDimmed: isStale)
            Text(leader.thruText(holeCount: attributes.holeCount))
                .font(.footnote)
                .monospacedDigit()
                .foregroundStyle(HelmPalette.inkSecondary)
                .frame(minWidth: thruWidth, alignment: .trailing)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spokenRow(leader))
    }

    private func spokenRow(_ leader: HelmLeader) -> Text {
        let score = HelmToPar.spoken(leader.toPar)
        let thru = leader.spokenThru(holeCount: attributes.holeCount)
        if showsNames {
            return Text(verbatim: "\(leader.spokenPosition), \(leader.label), \(score), \(thru)")
        }
        return Text(verbatim: "\(leader.spokenPosition), \(score), \(thru)")
    }
}

// MARK: - Lock Screen and banner

struct TeamLockScreenView: View {
    let attributes: HelmTeamLiveAttributes
    let state: HelmTeamLiveAttributes.ContentState
    let isStale: Bool

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        let status = TeamBoardStatus(state: state, isStale: isStale)
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                title
                Spacer(minLength: 8)
                // The event name truncates before the freshness claim does.
                TeamStatusLabel(status: status).layoutPriority(1)
            }
            TeamBoard(
                attributes: attributes,
                leaders: Array(state.leaders.prefix(visibleRows)),
                showsNames: !attributes.hidesNamesOnLockScreen,
                isStale: status.isStale
            )
            footer
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(HelmPalette.ink)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    /// The Lock Screen's 160 pt holds three rows up to xLarge (about 148 pt), two through xxxLarge (about 144 pt) and
    /// the leader alone at AX1 (about 130 pt). The board link shows the rest.
    private var visibleRows: Int {
        if dynamicTypeSize.isAccessibilitySize { return 1 }
        return dynamicTypeSize >= .xxLarge ? 2 : 3
    }

    private var title: some View {
        Label {
            Text(TeamText.eventTitle(attributes)).lineLimit(1)
        } icon: {
            Image(systemName: "person.3.fill").foregroundStyle(HelmPalette.accent)
        }
        .font(.subheadline.weight(.semibold))
    }

    private var footer: some View {
        HStack(spacing: 6) {
            SurfaceMotionReader { reduced in
                Text("\(attributes.courseName) · \(state.onCourse) on course · \(state.finished) in")
                    .contentTransition(HelmSurfaceMotion.numeric(state.onCourse, reduced: reduced))
                    .animation(HelmSurfaceMotion.score(reduced), value: state.onCourse)
            }
            if attributes.hidesNamesOnLockScreen {
                Image(systemName: "eye.slash")
                    .accessibilityLabel(Text("Names hidden on the Lock Screen"))
            }
        }
        .font(.caption)
        .monospacedDigit()
        .lineLimit(1)
        .foregroundStyle(HelmPalette.inkSecondary)
    }
}

// MARK: - Dynamic Island

struct TeamIslandOnCourse: View {
    let state: HelmTeamLiveAttributes.ContentState
    let isStale: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Label {
                Text(state.onCourse, format: .number).monospacedDigit()
            } icon: {
                Image(systemName: isStale ? "clock.badge.exclamationmark" : "figure.golf")
                    .foregroundStyle(isStale ? HelmPalette.caution : HelmPalette.accent)
            }
            .font(.headline)
            Text("on course")
                .font(.caption)
                .foregroundStyle(HelmPalette.inkSecondary)
        }
        .foregroundStyle(HelmPalette.ink)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("\(state.onCourse) on course"))
        .dynamicIsland(verticalPlacement: .belowIfTooWide)
        .islandAppearance()
    }
}

struct TeamIslandLeader: View {
    let state: HelmTeamLiveAttributes.ContentState
    let isStale: Bool

    var body: some View {
        VStack(alignment: .trailing, spacing: 0) {
            TeamLeaderScore(state: state, size: .island, isStale: isStale)
            Text("Leader")
                .font(.caption)
                .foregroundStyle(HelmPalette.inkSecondary)
        }
        .accessibilityElement(children: .combine)
        .islandAppearance()
    }
}

/// The leader's to-par, or a dash before anyone has a score.
struct TeamLeaderScore: View {
    let state: HelmTeamLiveAttributes.ContentState
    let size: ToParText.Size
    let isStale: Bool

    var body: some View {
        if let leader = state.leaders.first {
            ToParText(toPar: leader.toPar, size: size, isDimmed: isStale)
        } else {
            Image(systemName: "figure.golf")
                .foregroundStyle(HelmPalette.accent)
                .accessibilityLabel(Text("No scores yet"))
        }
    }
}

struct TeamCompactLeading: View {
    let onCourse: Int
    let isStale: Bool

    var body: some View {
        if #available(iOS 27.0, *) {
            WidthAwareTeamCompactLeading(onCourse: onCourse, isStale: isStale)
        } else {
            TeamCompactCount(onCourse: onCourse, isStale: isStale, showsCount: true)
        }
    }
}

@available(iOS 27.0, *)
private struct WidthAwareTeamCompactLeading: View {
    let onCourse: Int
    let isStale: Bool

    @Environment(\.isDynamicIslandLimitedInWidth) private var isLimitedInWidth

    var body: some View {
        TeamCompactCount(onCourse: onCourse, isStale: isStale, showsCount: !isLimitedInWidth)
    }
}

private struct TeamCompactCount: View {
    let onCourse: Int
    let isStale: Bool
    let showsCount: Bool

    var body: some View {
        SurfaceMotionReader { reduced in
            HStack(spacing: 4) {
                Image(systemName: isStale ? "clock.badge.exclamationmark" : "figure.golf")
                    .foregroundStyle(isStale ? HelmPalette.caution : HelmPalette.accent)
                if showsCount {
                    Text(onCourse, format: .number)
                        .monospacedDigit()
                        .foregroundStyle(HelmPalette.ink)
                        .contentTransition(HelmSurfaceMotion.numeric(onCourse, reduced: reduced))
                        .animation(HelmSurfaceMotion.score(reduced), value: onCourse)
                }
            }
            .font(.callout.weight(.semibold))
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("\(onCourse) on course"))
        .islandAppearance()
    }
}
