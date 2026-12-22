// Behaviour checks for the pure logic the widgets and Live Activities depend on: score text and marks, deep-link
// safety, the Up Next snapshot contract and the timeline planner. NOT a member of any target: the whole file is
// compiled out unless HELM_CHECKS is defined. It runs as a small macOS executable, without a Simulator:
//
//     cd ios/App && xcrun swiftc -parse-as-library -D HELM_CHECKS -target arm64-apple-macos14.0 \
//         -module-name HelmChecks HelmShared/HelmScoring.swift HelmShared/HelmWireDate.swift \
//         HelmShared/HelmDeepLink.swift HelmShared/HelmUpNextSnapshot.swift HelmWidgets/UpNext/UpNextTimeline.swift \
//         HelmWidgets/Checks/HelmWidgetsChecks.swift -o "$TMPDIR/helm-widgets-checks" \
//         && "$TMPDIR/helm-widgets-checks"

#if HELM_CHECKS
    import Foundation
    import WidgetKit

    @main
    enum HelmWidgetsChecks {
        static func main() {
            var check = Checker()
            scoring(&check)
            deepLinks(&check)
            snapshot(&check)
            planner(&check)
            print("\(check.passed) passed, \(check.failures.count) failed")
            for failure in check.failures { print("FAIL \(failure)") }
            exit(check.failures.isEmpty ? 0 : 1)
        }

        // MARK: Scoring

        static func scoring(_ check: inout Checker) {
            check.expect(HelmToPar.text(-2) == "\u{2212}2", "under par uses the minus sign, not a hyphen")
            check.expect(HelmToPar.text(0) == "E", "even par reads E")
            check.expect(HelmToPar.text(3) == "+3", "over par carries a plus")

            check.expect(HelmScoreMark(strokes: 2, par: 5) == .eagleOrBetter, "albatross is eagle-or-better")
            check.expect(HelmScoreMark(strokes: 3, par: 5) == .eagleOrBetter, "eagle")
            check.expect(HelmScoreMark(strokes: 3, par: 4) == .birdie, "birdie")
            check.expect(HelmScoreMark(strokes: 4, par: 4) == .par, "par")
            check.expect(HelmScoreMark(strokes: 5, par: 4) == .bogey, "bogey")
            check.expect(HelmScoreMark(strokes: 6, par: 4) == .doubleOrWorse, "double")
            check.expect(HelmScoreMark(strokes: 9, par: 4) == .doubleOrWorse, "quintuple stays double-or-worse")

            let ace = HelmHoleResult(hole: 7, strokes: 1, par: 3)
            check.expect(ace.resultName == "hole in one", "an ace is named, got \(ace.resultName)")
            let encoded = (try? JSONEncoder().encode(ace)).flatMap { String(data: $0, encoding: .utf8) } ?? ""
            check.expect(encoded.contains("\"h\":7") && encoded.contains("\"s\":1"), "short wire keys, got \(encoded)")
        }

        // MARK: Deep links

        static func deepLinks(_ check: inout Checker) {
            let calendar = HelmDeepLink.url(HelmDeepLink.Path.calendar, source: .widget)
            check.expect(
                calendar.absoluteString == "helm://open?path=/golf/dashboard/calendar&source=widget",
                "calendar link, got \(calendar.absoluteString)"
            )
            let routed = HelmDeepLink.route(from: calendar)
            check.expect(routed?.path == HelmDeepLink.Path.calendar && routed?.source == .widget, "calendar round trip")

            let player = HelmDeepLink.Path.liveEvent("evt 1&x", player: "p/2")
            let playerRoute = HelmDeepLink.route(from: HelmDeepLink.url(player, source: .intent))
            check.expect(playerRoute?.path == player, "query values survive the round trip")
            check.expect(
                player == "/golf/dashboard/live?event=evt%201%26x&player=p%2F2", "values encoded, got \(player)")

            let login = HelmDeepLink.Path.login(next: HelmDeepLink.Path.calendar)
            check.expect(login == "/golf/login?next=%2Fgolf%2Fdashboard%2Fcalendar", "login next, got \(login)")
            check.expect(HelmDeepLink.isSafePath(login), "login with next is safe")

            let unsafe = [
                "https://evil.example/golf/", "//evil.example/golf/", "/golf//evil.example", "/golf/../admin",
                "/golf/%2E%2E/admin", "/golf/a%2fb", "/golf/x\ny", "/golf\\evil", "/admin", "golf/dashboard",
            ]
            for path in unsafe {
                check.expect(!HelmDeepLink.isSafePath(path), "\(path.debugDescription) is refused")
                let fallback = HelmDeepLink.route(from: HelmDeepLink.url(path, source: .widget))?.path
                check.expect(fallback == HelmDeepLink.Path.dashboard, "\(path.debugDescription) falls back")
            }
            let forged = URL(string: "helm://open?path=%2Fgolf%2F..%2Fadmin&source=widget")
            check.expect(forged.flatMap(HelmDeepLink.route(from:)) == nil, "a forged dot-segment URL routes nowhere")
            check.expect(
                URL(string: "https://example.com/open?path=/golf/x").flatMap(HelmDeepLink.route(from:)) == nil,
                "other schemes route nowhere"
            )
        }

        // MARK: Snapshot contract

        static let documentedJSON = """
            { "v": 1, "session": "signedIn", "writtenAt": "2026-12-16T14:41:07.123Z",
              "coversThrough": "2026-12-23T07:59:59Z",
              "events": [ { "id": "evt_9", "title": "Short game: wedges", "kind": "practice",
                            "start": "2026-12-17T14:30:00.000Z", "end": "2026-12-17T16:30:00.000Z",
                            "allDay": false, "place": "North range", "route": "/golf/dashboard/calendar?event=evt_9" },
                          { "id": "evt_10", "title": "Film", "kind": "video-review",
                            "start": "2026-12-18T15:00:00Z", "route": "https://evil.example" } ] }
            """

        static func snapshot(_ check: inout Checker) {
            let decoded = try? HelmSnapshotStore.decoder().decode(
                HelmUpNextSnapshot.self, from: Data(documentedJSON.utf8))
            guard let snapshot = decoded else {
                check.expect(false, "the documented JSON decodes")
                return
            }
            check.expect(snapshot.version == 1 && snapshot.session == .signedIn, "header fields")
            check.expect(snapshot.events.count == 2, "both events decode")
            check.expect(snapshot.events[1].kind == .other, "an unknown kind reads as other, not a decode failure")
            check.expect(snapshot.events[1].safeRoute == HelmDeepLink.Path.calendar, "an unsafe route falls back")
            check.expect(snapshot.events[0].safeRoute == "/golf/dashboard/calendar?event=evt_9", "a safe route stays")
            check.expect(
                snapshot.writtenAt.timeIntervalSince1970.truncatingRemainder(dividingBy: 1) > 0.1,
                "fractional seconds keep their milliseconds"
            )
        }

        // MARK: Planner

        static func planner(_ check: inout Checker) {
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = TimeZone(identifier: "UTC") ?? .gmt
            let now = Date(timeIntervalSince1970: 1_797_000_000)  // A fixed instant; nothing depends on the clock.
            let start = now.addingTimeInterval(3 * 3600)
            let practice = HelmTeamEvent(
                id: "p", title: "Practice", kind: .practice, start: start, end: start.addingTimeInterval(7200),
                allDay: false, place: nil, route: nil)
            let travel = HelmTeamEvent(
                id: "t", title: "Bus", kind: .travel, start: now.addingTimeInterval(30 * 3600), end: nil,
                allDay: nil, place: nil, route: nil)
            let snapshot = HelmUpNextSnapshot(
                version: 1, session: .signedIn, writtenAt: now, coversThrough: now.addingTimeInterval(7 * 86400),
                events: [travel, practice])

            func state(_ read: HelmSnapshotRead<HelmUpNextSnapshot>) -> UpNextEntry.State? {
                UpNextPlanner.plan(read, now: now, calendar: calendar).entries.first?.state
            }
            check.expect(state(.missing) == .needsApp, "no snapshot asks for the app")
            check.expect(state(.unreadable) == .needsApp, "an unreadable snapshot asks for the app")
            var signedOut = snapshot
            signedOut.session = .signedOut
            check.expect(state(.value(signedOut)) == .signedOut, "signed out")
            check.expect(
                state(.value(snapshot)) == .upcoming(next: practice, later: [travel]), "soonest first, sorted by start")
            var empty = snapshot
            empty.events = []
            check.expect(state(.value(empty)) == .empty(through: snapshot.coversThrough), "empty names its window")

            let dates = UpNextPlanner.transitionDates(snapshot, now: now, calendar: calendar)
            check.expect(dates.first == now, "the timeline starts now")
            check.expect(dates == dates.sorted() && Set(dates).count == dates.count, "sorted and unique")
            check.expect(dates.count <= UpNextPlanner.maxEntries, "bounded at \(UpNextPlanner.maxEntries)")
            check.expect(dates.contains(start) && dates.contains(start.addingTimeInterval(7200)), "start and end")
            check.expect(dates.contains(start.addingTimeInterval(-1800)), "the ring's half-hour steps")
            let midnight = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now))
            check.expect(midnight.map(dates.contains) == true, "midnight, so Tomorrow becomes Today on time")
            check.expect(dates.allSatisfy { $0 <= now.addingTimeInterval(UpNextPlanner.horizon) }, "within a day")

            let during = UpNextPlanner.entry(at: start.addingTimeInterval(600), snapshot: snapshot, calendar: calendar)
            check.expect(during.state == .upcoming(next: practice, later: [travel]), "an event under way stays next")
            check.expect(during.relevance?.score == 1, "under way ranks highest in a Smart Stack")
            let after = UpNextPlanner.entry(at: start.addingTimeInterval(7200), snapshot: snapshot, calendar: calendar)
            check.expect(after.state == .upcoming(next: travel, later: []), "a finished event leaves at its end")
            let late = UpNextPlanner.entry(
                at: snapshot.coversThrough.addingTimeInterval(1), snapshot: snapshot, calendar: calendar)
            check.expect(late.state == .outOfDate(lastUpdated: now), "past the window it never claims an empty week")

            let tooEarly = start.addingTimeInterval(-13 * 3600)
            check.expect(UpNextPlanner.leadInProgress(to: start, at: tooEarly) == nil, "outside the lead-in")
            check.expect(UpNextPlanner.leadInProgress(to: start, at: start) == nil, "nothing at the start")
            let quarter = UpNextPlanner.leadInProgress(to: start, at: start.addingTimeInterval(-9 * 3600)) ?? -1
            check.expect(abs(quarter - 0.25) < 0.0001, "nine hours out is a quarter full, got \(quarter)")
        }
    }

    struct Checker {
        private(set) var failures: [String] = []
        private(set) var passed = 0

        mutating func expect(_ condition: Bool, _ message: @autoclosure () -> String, line: Int = #line) {
            if condition { passed += 1 } else { failures.append("line \(line): \(message())") }
        }
    }
#endif
