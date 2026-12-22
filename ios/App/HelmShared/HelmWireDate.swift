// HelmShared: source-shared. Target membership: App and HelmWidgets. Pure Foundation.

import Foundation

/// The one date format on every Helm wire: ISO 8601 as JavaScript's `toISOString()` writes it (with milliseconds),
/// or without fractional seconds. Shared by the Live Activity payload and the widget snapshot so they cannot drift.
enum HelmWireDate {
    static func parse(_ text: String) -> Date? {
        let withFraction = Date.ISO8601FormatStyle(includingFractionalSeconds: true)
        if let date = try? withFraction.parse(text) { return date }
        return try? Date.ISO8601FormatStyle().parse(text)
    }
}
