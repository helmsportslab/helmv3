// Live Activity previews. The `as:` previews render through the real ActivityConfiguration and scrub between content
// states, which is how the update animations are reviewed. Neither they nor `previewContext` (ignored inside
// #Preview) can set `isStale`, so the stale state, and the accessibility, dark and RTL variants, render the
// presentation views directly: the card in a Lock Screen-sized frame, the island parts in an island-shaped one.

import SwiftUI
import WidgetKit

// MARK: - Your round

#Preview("Round · Lock Screen", as: .content, using: HelmRoundAttributes.preview) {
    RoundLiveActivityWidget()
} contentStates: {
    HelmRoundAttributes.ContentState.previewPlaying
    HelmRoundAttributes.ContentState.previewBirdie
    HelmRoundAttributes.ContentState.previewEven
    HelmRoundAttributes.ContentState.previewUnsaved
    HelmRoundAttributes.ContentState.previewPosted
    HelmRoundAttributes.ContentState.previewNotPosted
}

#Preview("Round · Island compact", as: .dynamicIsland(.compact), using: HelmRoundAttributes.preview) {
    RoundLiveActivityWidget()
} contentStates: {
    HelmRoundAttributes.ContentState.previewPlaying
    HelmRoundAttributes.ContentState.previewBirdie
    HelmRoundAttributes.ContentState.previewEven
    HelmRoundAttributes.ContentState.previewUnsaved
}

#Preview("Round · Island expanded", as: .dynamicIsland(.expanded), using: HelmRoundAttributes.preview) {
    RoundLiveActivityWidget()
} contentStates: {
    HelmRoundAttributes.ContentState.previewPlaying
    HelmRoundAttributes.ContentState.previewBirdie
    HelmRoundAttributes.ContentState.previewUnsaved
}

#Preview("Round · Island minimal", as: .dynamicIsland(.minimal), using: HelmRoundAttributes.preview) {
    RoundLiveActivityWidget()
} contentStates: {
    HelmRoundAttributes.ContentState.previewPlaying
    HelmRoundAttributes.ContentState.previewEven
    HelmRoundAttributes.ContentState.previewUnsaved
}

/// The Dynamic Island's shape for direct previews. The hardware island is black in every appearance, so this is the
/// one place a fixed colour is the honest one; it never ships in a presentation.
private struct IslandHarness<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        content
            .padding(.horizontal, 20)
            .padding(.vertical, 14)
            .background(Color.black, in: .rect(cornerRadius: 40))
            .padding(8)
    }
}

#Preview("Round · Island expanded · stale", traits: .fixedLayout(width: 400, height: 170)) {
    IslandHarness {
        VStack(spacing: 8) {
            HStack(alignment: .top) {
                RoundIslandHole(state: .previewPlaying, isStale: true)
                Spacer()
                RoundIslandScore(state: .previewPlaying, isStale: true)
            }
            RoundIslandFooter(state: .previewPlaying, isStale: true)
        }
    }
}

#Preview("Round · Island compact · stale", traits: .fixedLayout(width: 400, height: 80)) {
    IslandHarness {
        HStack {
            RoundCompactLeading(hole: 12, isStale: true)
            Spacer(minLength: 120)
            ToParText(toPar: -2, size: .compact, isDimmed: true).islandAppearance()
        }
    }
}

/// The Lock Screen card at the widest a Live Activity gets and its 160 pt height cap, so clipping shows.
private struct RoundCardHarness: View {
    var attributes = HelmRoundAttributes.preview
    var state = HelmRoundAttributes.ContentState.previewPlaying
    var isStale = false

    var body: some View {
        RoundLockScreenView(attributes: attributes, state: state, isStale: isStale)
            .background(HelmPalette.paper, in: .rect(cornerRadius: 24))
            .padding(8)
    }
}

#Preview("Round card · Dark", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness().preferredColorScheme(.dark)
}

#Preview("Round card · stale", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness(isStale: true)
}

#Preview("Round card · not posted", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness(state: .previewNotPosted)
}

#Preview("Round card · xxxLarge", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness().dynamicTypeSize(.xxxLarge)
}

#Preview("Round card · AX1", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness().dynamicTypeSize(.accessibility1)
}

#Preview("Round card · AX5 (ceiling at AX1)", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness().dynamicTypeSize(.accessibility5)
}

#Preview("Round card · RTL", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness()
        .environment(\.layoutDirection, .rightToLeft)
        .environment(\.locale, Locale(identifier: "ar"))
}

#Preview("Round card · long course", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness(attributes: .previewLongName, state: .previewUnsaved)
}

#Preview("Round card · Bold Text", traits: .fixedLayout(width: 380, height: 176)) {
    RoundCardHarness().environment(\.legibilityWeight, .bold)
}

// MARK: - Team live

#Preview("Team · Lock Screen", as: .content, using: HelmTeamLiveAttributes.preview) {
    TeamLiveActivityWidget()
} contentStates: {
    HelmTeamLiveAttributes.ContentState.previewLive
    HelmTeamLiveAttributes.ContentState.previewReranked
    HelmTeamLiveAttributes.ContentState.previewNoScores
    HelmTeamLiveAttributes.ContentState.previewFinal
}

#Preview("Team · Lock Screen · names hidden", as: .content, using: HelmTeamLiveAttributes.previewNamesHidden) {
    TeamLiveActivityWidget()
} contentStates: {
    HelmTeamLiveAttributes.ContentState.previewLive
    HelmTeamLiveAttributes.ContentState.previewFinal
}

#Preview("Team · Island compact", as: .dynamicIsland(.compact), using: HelmTeamLiveAttributes.preview) {
    TeamLiveActivityWidget()
} contentStates: {
    HelmTeamLiveAttributes.ContentState.previewLive
    HelmTeamLiveAttributes.ContentState.previewReranked
    HelmTeamLiveAttributes.ContentState.previewNoScores
}

#Preview("Team · Island expanded", as: .dynamicIsland(.expanded), using: HelmTeamLiveAttributes.preview) {
    TeamLiveActivityWidget()
} contentStates: {
    HelmTeamLiveAttributes.ContentState.previewLive
    HelmTeamLiveAttributes.ContentState.previewReranked
    HelmTeamLiveAttributes.ContentState.previewNoScores
}

#Preview("Team · Island minimal", as: .dynamicIsland(.minimal), using: HelmTeamLiveAttributes.preview) {
    TeamLiveActivityWidget()
} contentStates: {
    HelmTeamLiveAttributes.ContentState.previewLive
    HelmTeamLiveAttributes.ContentState.previewNoScores
}

#Preview("Team · Island expanded · stale", traits: .fixedLayout(width: 400, height: 190)) {
    IslandHarness {
        VStack(spacing: 8) {
            HStack(alignment: .top) {
                TeamIslandOnCourse(state: .previewLive, isStale: true)
                Spacer()
                TeamIslandLeader(state: .previewLive, isStale: true)
            }
            TeamBoard(
                attributes: .preview,
                leaders: HelmTeamLiveAttributes.ContentState.previewLive.leaders,
                showsNames: true,
                isStale: true
            )
            .islandAppearance()
        }
    }
}

#Preview("Team · Island compact · stale", traits: .fixedLayout(width: 400, height: 80)) {
    IslandHarness {
        HStack {
            TeamCompactLeading(onCourse: 5, isStale: true)
            Spacer(minLength: 120)
            TeamLeaderScore(state: .previewLive, size: .compact, isStale: true).islandAppearance()
        }
    }
}

private struct TeamCardHarness: View {
    var attributes = HelmTeamLiveAttributes.preview
    var state = HelmTeamLiveAttributes.ContentState.previewLive
    var isStale = false

    var body: some View {
        TeamLockScreenView(attributes: attributes, state: state, isStale: isStale)
            .background(HelmPalette.paper, in: .rect(cornerRadius: 24))
            .padding(8)
    }
}

#Preview("Team card · Dark", traits: .fixedLayout(width: 380, height: 176)) {
    TeamCardHarness().preferredColorScheme(.dark)
}

#Preview("Team card · xxxLarge (two rows)", traits: .fixedLayout(width: 380, height: 176)) {
    TeamCardHarness().dynamicTypeSize(.xxxLarge)
}

#Preview("Team card · AX5 (leader only, ceiling at AX1)", traits: .fixedLayout(width: 380, height: 176)) {
    TeamCardHarness().dynamicTypeSize(.accessibility5)
}

#Preview("Team card · RTL", traits: .fixedLayout(width: 380, height: 176)) {
    TeamCardHarness().environment(\.layoutDirection, .rightToLeft)
}

#Preview("Team card · names hidden · stale", traits: .fixedLayout(width: 380, height: 176)) {
    TeamCardHarness(attributes: .previewNamesHidden, isStale: true)
}
