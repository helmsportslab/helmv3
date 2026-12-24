// HelmShared: source-shared. Target membership: App and HelmWidgets.

import Foundation

/// Every system surface opens the app the same way: `helm://open?path=<web route>&source=<surface>`. The host app's
/// scene delegate reads it with `route(from:)` and posts the bridge event `link.opened { route, source }`, so the web
/// router is the one place that decides what a route means for a signed-out person or the wrong role.
enum HelmDeepLink {
    static let scheme = "helm"
    static let host = "open"

    /// The bridge's `link.opened` source union.
    enum Source: String, Sendable {
        case widget
        case intent
        case spotlight
        case push
        case universal
    }

    /// Web routes the surfaces open. Paths only, never URLs: a widget can never send the web view off-site.
    enum Path {
        static let dashboard = "/golf/dashboard"
        static let calendar = "/golf/dashboard/calendar"
        static let messages = "/golf/dashboard/messages"
        static let stats = "/golf/dashboard/stats"
        static let roster = "/golf/dashboard/roster"
        static let live = "/golf/dashboard/live"
        static let rounds = "/golf/dashboard/rounds"
        static let newRound = "/golf/dashboard/rounds/new"
        static let login = "/golf/login"

        /// Sign-in that returns to `next` afterwards, not to the root.
        static func login(next: String) -> String { "\(login)?next=\(segment(next))" }

        /// The scorecard at the hole being played.
        static func continueRound(_ roundId: String) -> String { "/golf/dashboard/rounds/continue/\(segment(roundId))" }

        /// A finished round's card.
        static func round(_ roundId: String) -> String { "/golf/dashboard/rounds/\(segment(roundId))" }

        /// The coach's live board for one event, optionally focused on one player.
        static func liveEvent(_ eventId: String, player playerId: String? = nil) -> String {
            var path = "\(live)?event=\(segment(eventId))"
            if let playerId { path += "&player=\(segment(playerId))" }
            return path
        }

        private static func segment(_ id: String) -> String {
            id.addingPercentEncoding(withAllowedCharacters: unreserved) ?? ""
        }
    }

    /// RFC 3986 unreserved characters. Everything else, including `/ ? & = #`, is percent-encoded inside a value.
    static let unreserved = CharacterSet(
        charactersIn:
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")

    /// A same-origin Clubhouse path: starts at `/golf/`, no scheme, no protocol-relative `//`, no backslash, no
    /// whitespace or control characters, and no dot segments (plain or percent-encoded) that would resolve out of
    /// `/golf/`. Any app or web page can open a `helm://` URL, so this is the gate, not a formality; the web still
    /// enforces sign-in and roles on whatever it opens.
    static func isSafePath(_ path: String) -> Bool {
        guard path.hasPrefix("/golf/"), !path.contains("//"), !path.contains("\\"), !path.contains("://") else {
            return false
        }
        let disallowed = CharacterSet.whitespacesAndNewlines.union(.controlCharacters)
        guard !path.unicodeScalars.contains(where: disallowed.contains) else { return false }
        let route = path.prefix { $0 != "?" && $0 != "#" }.lowercased()
        let segments = route.split(separator: "/", omittingEmptySubsequences: false)
        return !segments.contains { $0 == "." || $0 == ".." || $0.contains("%2e") || $0.contains("%2f") }
    }

    /// The path as an https link on the app's own site: the app opens it like any universal link, with no URL scheme
    /// to register.
    static func webURL(_ path: String) -> URL {
        let safe = isSafePath(path) ? path : Path.dashboard
        return URL(string: "https://helmsportslabs.com\(safe)") ?? URL(fileURLWithPath: "/")
    }

    static func url(_ path: String, source: Source) -> URL {
        let safe = isSafePath(path) ? path : Path.dashboard
        let encodedPath =
            safe.addingPercentEncoding(withAllowedCharacters: unreserved.union(CharacterSet(charactersIn: "/"))) ?? ""
        // Built from constants and an encoded value, so it always parses; the fallback only keeps it non-optional.
        return URL(string: "\(scheme)://\(host)?path=\(encodedPath)&source=\(source.rawValue)")
            ?? URL(fileURLWithPath: "/")
    }

    /// The route and source in a `helm://open` URL, or nil for anything else (including an unsafe path).
    static func route(from url: URL) -> (path: String, source: Source)? {
        guard url.scheme == scheme, url.host == host,
            let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
            let path = items.first(where: { $0.name == "path" })?.value,
            isSafePath(path)
        else { return nil }
        let source = items.first(where: { $0.name == "source" })?.value.flatMap(Source.init(rawValue:)) ?? .widget
        return (path, source)
    }
}
