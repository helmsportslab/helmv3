import Capacitor
import UIKit
import WebKit

#if DEBUG
    /// UI-test launch values, compiled into Debug builds only (never into TestFlight or App Store builds).
    /// `helm-ios` starts the simulator app with them, as environment variables (simctl's `SIMCTL_CHILD_` prefix,
    /// XCUITest's `launchEnvironment`) or as launch arguments (`-HELM_TEST_PATH /golf/dashboard/roster`, Maestro):
    ///
    /// - `HELM_TEST_PATH`: a path on the configured server to open instead of the start page.
    /// - `HELM_TEST_COOKIES`: a JSON array of cookies (`name`, `value`, `domain`, `path`, `secure`, `httpOnly`,
    ///   `expires`), a staging demo session from scripts/clubhouse/audit/session.mjs. Accepted only while the app
    ///   loads a dev server on this Mac, so a Debug build is never handed a session for a real site.
    extension GolfBridgeViewController {
        private static let localHosts: Set<String> = ["127.0.0.1", "localhost"]

        private static func launchValue(_ key: String) -> String? {
            let value = ProcessInfo.processInfo.environment[key] ?? UserDefaults.standard.string(forKey: key)
            guard let value, !value.isEmpty else { return nil }
            return value
        }

        /// Debug builds only: let Safari's Web Inspector and agent tools reach the web view (roadmap H-015).
        /// capacitor.config.ts keeps `webContentsDebuggingEnabled: false`, which still governs Release.
        func enableWebInspector() {
            if #available(iOS 16.4, *) { webView?.isInspectable = true }
        }

        func applyUITestLaunchValues() {
            let path = Self.launchValue("HELM_TEST_PATH")
            let cookieJSON = Self.launchValue("HELM_TEST_COOKIES")
            guard path != nil || cookieJSON != nil, let webView, let server = bridge?.config.serverURL else { return }

            var target = server
            if let path {
                guard path.hasPrefix("/"), !path.hasPrefix("//"),
                    let url = URL(string: path, relativeTo: server)?.absoluteURL, url.host == server.host
                else { return }
                target = url
            }

            var cookies: [HTTPCookie] = []
            if let cookieJSON {
                guard let host = server.host, Self.localHosts.contains(host) else { return }
                cookies = Self.cookies(fromJSON: cookieJSON, host: host)
            }

            let store = webView.configuration.websiteDataStore.httpCookieStore
            let load: () -> Void = { [weak webView] in _ = webView?.load(URLRequest(url: target)) }
            guard cookieJSON != nil else {
                load()
                return
            }
            // The session handed in replaces whatever this Mac's server left in the app: a Supabase session spans
            // several cookies, and a coach run's leftovers beside a player's session signed the player run in as the
            // coach (iPhone pass, 12 Dec 2026). Only cookies for the local server are touched.
            store.getAllCookies { existing in
                let group = DispatchGroup()
                for old in existing
                where Self.localHosts.contains(old.domain.trimmingCharacters(in: CharacterSet(charactersIn: "."))) {
                    group.enter()
                    store.delete(old) { group.leave() }
                }
                group.notify(queue: .main) {
                    let added = DispatchGroup()
                    for cookie in cookies {
                        added.enter()
                        store.setCookie(cookie) { added.leave() }
                    }
                    added.notify(queue: .main, execute: load)
                }
            }
        }

        private static func cookies(fromJSON json: String, host: String) -> [HTTPCookie] {
            guard let data = json.data(using: .utf8),
                let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
            else { return [] }
            return list.compactMap { item in
                guard let name = item["name"] as? String, let value = item["value"] as? String else { return nil }
                let domain = (item["domain"] as? String) ?? host
                guard Self.localHosts.contains(domain.trimmingCharacters(in: CharacterSet(charactersIn: "."))) else {
                    return nil
                }
                var properties: [HTTPCookiePropertyKey: Any] = [
                    .name: name, .value: value, .domain: domain, .path: (item["path"] as? String) ?? "/",
                ]
                if item["secure"] as? Bool == true { properties[.secure] = "TRUE" }
                if item["httpOnly"] as? Bool == true { properties[HTTPCookiePropertyKey("HttpOnly")] = "TRUE" }
                if let expires = item["expires"] as? Double, expires > 0 {
                    properties[.expires] = Date(timeIntervalSince1970: expires)
                }
                return HTTPCookie(properties: properties)
            }
        }
    }
#endif
