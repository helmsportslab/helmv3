// HelmWidgets: the extension's palette and motion vocabulary. Every colour is an asset-catalog colour set with Any,
// Dark and High Contrast variants (HelmWidgets/Assets.xcassets); none is a literal.

import SwiftUI
import WidgetKit

enum HelmPalette {
    /// Forest green: identifies the frame and the place you are (the flag), never a score.
    static let accent = Color("HelmAccent")
    /// Primary ink. Ink on ivory in light, ivory on deep green-black in dark; nothing is white.
    static let ink = Color("HelmInk")
    static let inkSecondary = Color("HelmInkSecondary")
    /// Ivory paper: the widget face and the Lock Screen card.
    static let paper = Color("HelmPaper")
    /// Under par is the gain: the one scoring colour. Over par stays ink; red is for errors only.
    static let scoreUnder = Color("HelmScoreUnder")
    /// Stale, unsaved, not posted.
    static let caution = Color("HelmCaution")

    static func toPar(_ value: Int) -> Color { value < 0 ? scoreUnder : ink }
}

/// One motion vocabulary for the system surfaces. WidgetKit caps an animation at two seconds and skips animation on an
/// Always-On display; Reduce Motion is not applied for us, so every animated value goes through these accessors,
/// which return `nil` / `.identity` when motion is reduced (`Transaction` is unavailable to widgets, so the
/// per-value gate is the only gate).
enum HelmSurfaceMotion {
    static func isReduced(reduceMotion: Bool, luminanceReduced: Bool) -> Bool {
        reduceMotion || luminanceReduced
    }

    /// The to-par numeral and counters: settles without a visible overshoot, well inside the two-second cap.
    static func score(_ reduced: Bool) -> Animation? {
        reduced ? nil : .spring(duration: 0.5, bounce: 0.12)
    }

    /// The scorecard strip: the new mark pushes in from the trailing edge, the oldest leaves at the leading edge.
    static func strip(_ reduced: Bool) -> Animation? {
        reduced ? nil : .spring(duration: 0.45, bounce: 0.08)
    }

    /// Board rows re-ranking after a score posts.
    static func board(_ reduced: Bool) -> Animation? {
        reduced ? nil : .spring(duration: 0.4, bounce: 0)
    }

    /// Digits roll in the direction of the change: down as a player goes further under par.
    static func numeric(_ value: Int, reduced: Bool) -> ContentTransition {
        reduced ? .identity : .numericText(value: Double(value))
    }

    static func strip(transition reduced: Bool) -> AnyTransition {
        reduced ? .opacity : .push(from: .trailing)
    }
}

/// A view-level reader for the two motion gates, so a call site cannot read one and forget the other.
struct SurfaceMotionReader<Content: View>: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.isLuminanceReduced) private var isLuminanceReduced
    @ViewBuilder let content: (_ reduced: Bool) -> Content

    var body: some View {
        content(HelmSurfaceMotion.isReduced(reduceMotion: reduceMotion, luminanceReduced: isLuminanceReduced))
    }
}

/// The Dynamic Island is always black. Its views resolve the Dark variant of every colour whatever the phone's own
/// appearance, so ivory ink and mint scores keep their contrast there. Its geometry is the hardware's, not the
/// content's: the compact pill is about 37 pt tall, which a callout numeral fills at xxxLarge, so text scales to
/// xxxLarge and stops. The Lock Screen card, which has room, is where larger sizes read.
struct IslandAppearance: ViewModifier {
    func body(content: Content) -> some View {
        content
            .environment(\.colorScheme, .dark)
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
}

extension View {
    func islandAppearance() -> some View { modifier(IslandAppearance()) }
}
