// The HelmWidgets extension's entry point: the round's Live Activity only. The Up Next widget and Team live are kept
// as sources but left out until the web writes their data; a widget that can only say it is out of date is not shipped.

import SwiftUI
import WidgetKit

@main
struct HelmWidgetsBundle: WidgetBundle {
    var body: some Widget {
        RoundLiveActivityWidget()
    }
}
