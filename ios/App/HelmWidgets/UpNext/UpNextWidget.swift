// Up Next: the team's next practice, qualifier, trip or class.

import SwiftUI
import WidgetKit

struct UpNextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: HelmWidgetKind.upNext, provider: UpNextProvider()) { entry in
            UpNextEntryView(entry: entry)
                .containerBackground(for: .widget) {
                    UpNextBackground()
                }
        }
        .configurationDisplayName("Up Next")
        .description("Your team's next practice, qualifier, trip or class.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}

struct UpNextEntryView: View {
    let entry: UpNextEntry

    @Environment(\.widgetFamily) private var family

    var body: some View {
        Group {
            switch family {
            case .systemMedium: UpNextMediumView(entry: entry)
            case .accessoryRectangular: UpNextRectangularView(entry: entry)
            case .accessoryCircular: UpNextCircularView(entry: entry)
            case .accessoryInline: UpNextInlineView(entry: entry)
            default: UpNextSmallView(entry: entry)
            }
        }
        .widgetURL(entry.url)
    }
}

/// Ivory paper on the Home Screen and in StandBy. A tinted or clear Home Screen replaces it with the system's glass,
/// and the Lock Screen families draw on the wallpaper, so they get nothing.
struct UpNextBackground: View {
    @Environment(\.widgetFamily) private var family

    var body: some View {
        switch family {
        case .accessoryCircular, .accessoryRectangular, .accessoryInline:
            Color.clear
        default:
            HelmPalette.paper
        }
    }
}
