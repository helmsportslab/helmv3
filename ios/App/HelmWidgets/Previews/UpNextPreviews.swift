// Up Next previews. The `as:` previews render through the real widget and scrub every state per family; the direct
// view previews cover what the widget macro cannot inject: Dynamic Type, the tinted (accented) rendering mode, RTL.

import SwiftUI
import WidgetKit

#Preview("Up Next · Small", as: .systemSmall) {
    UpNextWidget()
} timeline: {
    UpNextEntry.previewUpcoming
    UpNextEntry.previewSoon
    UpNextEntry.previewNow
    UpNextEntry.previewEmpty
    UpNextEntry.previewEmptyPartWeek
    UpNextEntry.previewSignedOut
    UpNextEntry.previewOutOfDate
    UpNextEntry.previewNeedsApp
}

#Preview("Up Next · Medium", as: .systemMedium) {
    UpNextWidget()
} timeline: {
    UpNextEntry.previewUpcoming
    UpNextEntry.previewSoon
    UpNextEntry.previewNow
    UpNextEntry.previewEmpty
    UpNextEntry.previewSignedOut
    UpNextEntry.previewOutOfDate
}

#Preview("Up Next · Rectangular", as: .accessoryRectangular) {
    UpNextWidget()
} timeline: {
    UpNextEntry.previewUpcoming
    UpNextEntry.previewNow
    UpNextEntry.previewEmpty
    UpNextEntry.previewSignedOut
    UpNextEntry.previewOutOfDate
}

#Preview("Up Next · Circular", as: .accessoryCircular) {
    UpNextWidget()
} timeline: {
    UpNextEntry.previewSoon
    UpNextEntry.previewUpcoming
    UpNextEntry.previewNow
    UpNextEntry.previewEmpty
    UpNextEntry.previewSignedOut
}

#Preview("Up Next · Inline", as: .accessoryInline) {
    UpNextWidget()
} timeline: {
    UpNextEntry.previewUpcoming
    UpNextEntry.previewNow
    UpNextEntry.previewEmpty
    UpNextEntry.previewSignedOut
}

/// A widget face for direct view previews: the system's standard 16 pt content margin on ivory.
private struct WidgetFace<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        content
            .padding(16)
            .background(HelmPalette.paper, in: .rect(cornerRadius: 22))
    }
}

#Preview("Small · AX5 (ceiling at AX2)", traits: .fixedLayout(width: 170, height: 170)) {
    WidgetFace { UpNextSmallView(entry: .previewUpcoming) }
        .dynamicTypeSize(.accessibility5)
}

#Preview("Small · signed out · AX2", traits: .fixedLayout(width: 170, height: 170)) {
    WidgetFace { UpNextSmallView(entry: .previewSignedOut) }
        .dynamicTypeSize(.accessibility2)
}

#Preview("Medium · AX2 (one column)", traits: .fixedLayout(width: 364, height: 170)) {
    WidgetFace { UpNextMediumView(entry: .previewSoon) }
        .dynamicTypeSize(.accessibility2)
}

#Preview("Small · Dark", traits: .fixedLayout(width: 170, height: 170)) {
    WidgetFace { UpNextSmallView(entry: .previewUpcoming) }
        .preferredColorScheme(.dark)
}

#Preview("Small · empty · Dark", traits: .fixedLayout(width: 170, height: 170)) {
    WidgetFace { UpNextSmallView(entry: .previewEmpty) }
        .preferredColorScheme(.dark)
}

#Preview("Medium · tinted Home Screen", traits: .fixedLayout(width: 364, height: 170)) {
    UpNextMediumView(entry: .previewUpcoming)
        .padding(16)
        .environment(\.widgetRenderingMode, .accented)
}

#Preview("Medium · RTL", traits: .fixedLayout(width: 364, height: 170)) {
    WidgetFace { UpNextMediumView(entry: .previewUpcoming) }
        .environment(\.layoutDirection, .rightToLeft)
}

#Preview("Medium · xxxLarge", traits: .fixedLayout(width: 364, height: 170)) {
    WidgetFace { UpNextMediumView(entry: .previewSoon) }
        .dynamicTypeSize(.xxxLarge)
}

#Preview("Rectangular · AX2", traits: .fixedLayout(width: 172, height: 76)) {
    UpNextRectangularView(entry: .previewUpcoming)
        .dynamicTypeSize(.accessibility2)
}
