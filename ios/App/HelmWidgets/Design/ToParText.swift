import SwiftUI

/// The hero number of a round: "−2", "E", "+3" in tabular figures. Under par carries the gain colour; the minus sign
/// already says it, so colour is never the only signal.
struct ToParText: View {
    enum Size {
        /// Lock Screen hero.
        case hero
        /// Expanded Dynamic Island.
        case island
        /// Compact Dynamic Island trailing.
        case compact
        /// Minimal Dynamic Island.
        case minimal
        /// A board row.
        case row
    }

    let toPar: Int
    var size: Size = .hero
    /// Stale data keeps its number but loses its colour, so an old score never reads as a live one.
    var isDimmed = false

    var body: some View {
        SurfaceMotionReader { reduced in
            Text(HelmToPar.text(toPar))
                .font(font)
                .monospacedDigit()
                .foregroundStyle(isDimmed ? HelmPalette.inkSecondary : HelmPalette.toPar(toPar))
                .contentTransition(HelmSurfaceMotion.numeric(toPar, reduced: reduced))
                .animation(HelmSurfaceMotion.score(reduced), value: toPar)
                .accessibilityLabel(HelmToPar.spoken(toPar))
        }
    }

    private var font: Font {
        switch size {
        case .hero: .largeTitle.weight(.bold)
        case .island: .title.weight(.bold)
        case .compact: .callout.weight(.bold)
        case .minimal: .footnote.weight(.bold)
        case .row: .body.weight(.semibold)
        }
    }
}
