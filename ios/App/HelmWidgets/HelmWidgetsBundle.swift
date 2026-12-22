// The HelmWidgets extension's entry point: one Home Screen and Lock Screen widget, two Live Activities.

import SwiftUI
import WidgetKit

@main
struct HelmWidgetsBundle: WidgetBundle {
    var body: some Widget {
        UpNextWidget()
        RoundLiveActivityWidget()
        TeamLiveActivityWidget()
    }
}
