import SwiftUI

/// One hole as a paper scorecard writes it: the strokes, inside the mark for the result.
struct ScoreMarkView: View {
    let result: HelmHoleResult

    @ScaledMetric(relativeTo: .caption) private var side: CGFloat = 24
    @ScaledMetric(relativeTo: .caption) private var lineWidth: CGFloat = 1.25
    @ScaledMetric(relativeTo: .caption) private var gap: CGFloat = 2.5

    var body: some View {
        Text(result.strokes, format: .number)
            .font(.caption.weight(.semibold))
            .monospacedDigit()
            .foregroundStyle(color)
            .frame(minWidth: side, minHeight: side)
            .background {
                MarkOutline(mark: result.mark, lineWidth: lineWidth, gap: gap)
                    .foregroundStyle(color)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(result.spokenSummary)
    }

    private var color: Color { result.mark.isUnderPar ? HelmPalette.scoreUnder : HelmPalette.ink }
}

/// Circle, double circle, square, double square, or nothing for a par.
private struct MarkOutline: View {
    let mark: HelmScoreMark
    let lineWidth: CGFloat
    let gap: CGFloat

    var body: some View {
        switch mark {
        case .eagleOrBetter:
            ZStack {
                Circle().strokeBorder(lineWidth: lineWidth)
                Circle().inset(by: lineWidth + gap).strokeBorder(lineWidth: lineWidth)
            }
        case .birdie:
            Circle().strokeBorder(lineWidth: lineWidth)
        case .par:
            Color.clear
        case .bogey:
            Rectangle().strokeBorder(lineWidth: lineWidth)
        case .doubleOrWorse:
            ZStack {
                Rectangle().strokeBorder(lineWidth: lineWidth)
                Rectangle().inset(by: lineWidth + gap).strokeBorder(lineWidth: lineWidth)
            }
        }
    }
}

/// The signature of "Your round": the last few holes as a scorecard row, ending in a flag on the hole being played.
/// When a hole is saved, the new mark pushes in from the trailing edge as the oldest leaves, at the same instant the
/// app plays its `holed` haptic in the player's hand. Under Reduce Motion or on the Always-On display, marks crossfade.
struct HoleMarkStrip: View {
    let results: [HelmHoleResult]
    /// The hole being played; nil once the round is over.
    var currentHole: Int?
    var showsHoleNumbers = true

    @ScaledMetric(relativeTo: .caption) private var spacing: CGFloat = 6

    var body: some View {
        SurfaceMotionReader { reduced in
            HStack(alignment: .top, spacing: spacing) {
                ForEach(results) { result in
                    VStack(spacing: 2) {
                        ScoreMarkView(result: result)
                        if showsHoleNumbers {
                            Text(result.hole, format: .number)
                                .font(.caption2)
                                .monospacedDigit()
                                .foregroundStyle(HelmPalette.inkSecondary)
                        }
                    }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(result.spokenSummary)
                    .transition(HelmSurfaceMotion.strip(transition: reduced))
                }
                if let currentHole {
                    CurrentHoleSlot(hole: currentHole, showsHoleNumber: showsHoleNumbers)
                }
            }
            .animation(HelmSurfaceMotion.strip(reduced), value: results)
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text("Recent holes"))
    }
}

/// "You are here": the flag over the hole being played, in the frame's green.
private struct CurrentHoleSlot: View {
    let hole: Int
    let showsHoleNumber: Bool

    @ScaledMetric(relativeTo: .caption) private var side: CGFloat = 24

    var body: some View {
        VStack(spacing: 2) {
            Image(systemName: "flag.fill")
                .font(.caption)
                .foregroundStyle(HelmPalette.accent)
                .frame(minWidth: side, minHeight: side)
            if showsHoleNumber {
                Text(hole, format: .number)
                    .font(.caption2.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(HelmPalette.accent)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Now playing hole \(hole)"))
    }
}
