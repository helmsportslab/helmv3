// Preview fixtures: one source of truth for every #Preview in the extension, so variants never drift. Player labels
// are initials, the same privacy-first default the web sends for minors.

import Foundation

// MARK: - Your round

extension HelmRoundAttributes {
    static let preview = HelmRoundAttributes(
        roundId: "preview-round",
        courseName: "Pebble Creek Golf Club",
        holeCount: 18
    )

    static let previewLongName = HelmRoundAttributes(
        roundId: "preview-round-long",
        courseName: "The Golf Club at Black Rock Canyon, North Course",
        holeCount: 18
    )
}

extension HelmRoundAttributes.ContentState {
    private static let savedAt = Date.now.addingTimeInterval(-4 * 60)

    /// Hole 12, two under through 11; the strip holds every mark shape.
    static let previewPlaying = HelmRoundAttributes.ContentState(
        phase: .playing,
        hole: 12,
        par: 4,
        toPar: -2,
        thru: 11,
        strokes: nil,
        recent: [
            HelmHoleResult(hole: 7, strokes: 5, par: 4),
            HelmHoleResult(hole: 8, strokes: 3, par: 4),
            HelmHoleResult(hole: 9, strokes: 3, par: 5),
            HelmHoleResult(hole: 10, strokes: 4, par: 4),
            HelmHoleResult(hole: 11, strokes: 6, par: 4),
        ],
        savedAt: savedAt,
        unsaved: 0
    )

    /// The next update: birdie on 12. Scrubbing from `previewPlaying` shows the signature push and the roll to −3.
    static let previewBirdie = HelmRoundAttributes.ContentState(
        phase: .playing,
        hole: 13,
        par: 3,
        toPar: -3,
        thru: 12,
        strokes: nil,
        recent: [
            HelmHoleResult(hole: 8, strokes: 3, par: 4),
            HelmHoleResult(hole: 9, strokes: 3, par: 5),
            HelmHoleResult(hole: 10, strokes: 4, par: 4),
            HelmHoleResult(hole: 11, strokes: 6, par: 4),
            HelmHoleResult(hole: 12, strokes: 3, par: 4),
        ],
        savedAt: Date.now,
        unsaved: 0
    )

    static let previewEven = HelmRoundAttributes.ContentState(
        phase: .playing,
        hole: 4,
        par: 5,
        toPar: 0,
        thru: 3,
        strokes: nil,
        recent: [
            HelmHoleResult(hole: 1, strokes: 4, par: 4),
            HelmHoleResult(hole: 2, strokes: 4, par: 3),
            HelmHoleResult(hole: 3, strokes: 3, par: 4),
        ],
        savedAt: savedAt,
        unsaved: 0
    )

    /// Two holes scored on a dead zone of the course: the numbers are local, the label says they are not saved.
    static let previewUnsaved = HelmRoundAttributes.ContentState(
        phase: .playing,
        hole: 14,
        par: 5,
        toPar: 3,
        thru: 13,
        strokes: nil,
        recent: [
            HelmHoleResult(hole: 9, strokes: 5, par: 5),
            HelmHoleResult(hole: 10, strokes: 5, par: 4),
            HelmHoleResult(hole: 11, strokes: 4, par: 4),
            HelmHoleResult(hole: 12, strokes: 4, par: 3),
            HelmHoleResult(hole: 13, strokes: 5, par: 4),
        ],
        savedAt: Date.now.addingTimeInterval(-11 * 60),
        unsaved: 2
    )

    static let previewPosted = HelmRoundAttributes.ContentState(
        phase: .posted,
        hole: 18,
        par: 4,
        toPar: -1,
        thru: 18,
        strokes: 71,
        recent: [
            HelmHoleResult(hole: 14, strokes: 4, par: 4),
            HelmHoleResult(hole: 15, strokes: 3, par: 4),
            HelmHoleResult(hole: 16, strokes: 3, par: 3),
            HelmHoleResult(hole: 17, strokes: 6, par: 5),
            HelmHoleResult(hole: 18, strokes: 4, par: 4),
        ],
        savedAt: Date.now,
        unsaved: 0
    )

    static let previewNotPosted = HelmRoundAttributes.ContentState(
        phase: .notPosted,
        hole: 14,
        par: 4,
        toPar: 2,
        thru: 14,
        strokes: nil,
        recent: [
            HelmHoleResult(hole: 10, strokes: 4, par: 4),
            HelmHoleResult(hole: 11, strokes: 5, par: 4),
            HelmHoleResult(hole: 12, strokes: 3, par: 3),
            HelmHoleResult(hole: 13, strokes: 7, par: 5),
            HelmHoleResult(hole: 14, strokes: 4, par: 4),
        ],
        savedAt: Date.now.addingTimeInterval(-40 * 60),
        unsaved: 0
    )
}

// MARK: - Team live

extension HelmTeamLiveAttributes {
    static let preview = HelmTeamLiveAttributes(
        eventId: "preview-event",
        eventName: "Spring Qualifier",
        roundLabel: "Round 2",
        courseName: "Pebble Creek GC",
        holeCount: 18,
        hidesNamesOnLockScreen: false
    )

    static let previewNamesHidden = HelmTeamLiveAttributes(
        eventId: "preview-event-private",
        eventName: "Spring Qualifier",
        roundLabel: "Round 2",
        courseName: "Pebble Creek GC",
        holeCount: 18,
        hidesNamesOnLockScreen: true
    )
}

extension HelmTeamLiveAttributes.ContentState {
    static let previewLive = HelmTeamLiveAttributes.ContentState(
        phase: .live,
        onCourse: 5,
        finished: 2,
        leaders: [
            HelmLeader(id: "p1", position: "1", label: "JP", toPar: -3, thru: 14),
            HelmLeader(id: "p2", position: "T2", label: "AK", toPar: -1, thru: 18),
            HelmLeader(id: "p3", position: "T2", label: "MR", toPar: -1, thru: 12),
        ],
        savedAt: Date.now.addingTimeInterval(-3 * 60)
    )

    /// A birdie moves MR into the lead: scrubbing from `previewLive` shows the board re-rank.
    static let previewReranked = HelmTeamLiveAttributes.ContentState(
        phase: .live,
        onCourse: 4,
        finished: 3,
        leaders: [
            HelmLeader(id: "p3", position: "T1", label: "MR", toPar: -3, thru: 13),
            HelmLeader(id: "p1", position: "T1", label: "JP", toPar: -3, thru: 15),
            HelmLeader(id: "p2", position: "3", label: "AK", toPar: -1, thru: 18),
        ],
        savedAt: Date.now
    )

    static let previewNoScores = HelmTeamLiveAttributes.ContentState(
        phase: .live,
        onCourse: 6,
        finished: 0,
        leaders: [],
        savedAt: Date.now
    )

    static let previewFinal = HelmTeamLiveAttributes.ContentState(
        phase: .final,
        onCourse: 0,
        finished: 7,
        leaders: [
            HelmLeader(id: "p1", position: "1", label: "JP", toPar: -4, thru: 18),
            HelmLeader(id: "p3", position: "2", label: "MR", toPar: -2, thru: 18),
            HelmLeader(id: "p2", position: "3", label: "AK", toPar: 0, thru: 18),
        ],
        savedAt: Date.now
    )
}

// MARK: - Up Next

enum UpNextPreviewData {
    static let now = Date.now

    static func date(days: Int, hour: Int, minute: Int = 0) -> Date {
        let calendar = Calendar.current
        let day = calendar.date(byAdding: .day, value: days, to: calendar.startOfDay(for: now)) ?? now
        return calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day) ?? day
    }

    static let practice = HelmTeamEvent(
        id: "practice",
        title: "Short game: wedges and bunker play",
        kind: .practice,
        start: date(days: 1, hour: 7, minute: 30),
        end: date(days: 1, hour: 9, minute: 30),
        allDay: false,
        place: "North range",
        route: "/golf/dashboard/calendar?event=practice"
    )

    /// Starts three hours from now: inside the lead-in, so the circular ring and the medium countdown show.
    static let qualifierSoon = HelmTeamEvent(
        id: "qualifier",
        title: "Spring qualifier, round 1",
        kind: .qualifier,
        start: now.addingTimeInterval(3 * 3600),
        end: now.addingTimeInterval(8 * 3600),
        allDay: false,
        place: "Pebble Creek GC",
        route: "/golf/dashboard/qualifiers"
    )

    static let underWay = HelmTeamEvent(
        id: "lift",
        title: "Team lift",
        kind: .practice,
        start: now.addingTimeInterval(-20 * 60),
        end: now.addingTimeInterval(40 * 60),
        allDay: false,
        place: "Athletics weight room",
        route: nil
    )

    static let travel = HelmTeamEvent(
        id: "travel",
        title: "Bus to the Cardinal Invitational",
        kind: .travel,
        start: date(days: 2, hour: 6),
        end: nil,
        allDay: false,
        place: "Athletics lot",
        route: nil
    )

    static let lecture = HelmTeamEvent(
        id: "class",
        title: "KIN 210",
        kind: .class,
        start: date(days: 1, hour: 13),
        end: date(days: 1, hour: 14, minute: 15),
        allDay: false,
        place: "Hall B",
        route: nil
    )

    static let tournament = HelmTeamEvent(
        id: "tournament",
        title: "Cardinal Invitational",
        kind: .tournament,
        start: date(days: 3, hour: 0),
        end: nil,
        allDay: true,
        place: nil,
        route: "/golf/dashboard/tournaments"
    )
}

extension UpNextEntry {
    static let previewUpcoming = UpNextEntry(
        date: UpNextPreviewData.now,
        state: .upcoming(
            next: UpNextPreviewData.practice,
            later: [UpNextPreviewData.lecture, UpNextPreviewData.travel, UpNextPreviewData.tournament]
        )
    )

    static let previewSoon = UpNextEntry(
        date: UpNextPreviewData.now,
        state: .upcoming(next: UpNextPreviewData.qualifierSoon, later: [UpNextPreviewData.practice])
    )

    static let previewNow = UpNextEntry(
        date: UpNextPreviewData.now,
        state: .upcoming(next: UpNextPreviewData.underWay, later: [UpNextPreviewData.practice])
    )

    static let previewEmpty = UpNextEntry(
        date: UpNextPreviewData.now,
        state: .empty(through: UpNextPreviewData.date(days: 7, hour: 23))
    )

    static let previewEmptyPartWeek = UpNextEntry(
        date: UpNextPreviewData.now,
        state: .empty(through: UpNextPreviewData.date(days: 3, hour: 23))
    )

    static let previewSignedOut = UpNextEntry(date: UpNextPreviewData.now, state: .signedOut)

    static let previewNeedsApp = UpNextEntry(date: UpNextPreviewData.now, state: .needsApp)

    static let previewOutOfDate = UpNextEntry(
        date: UpNextPreviewData.now,
        state: .outOfDate(lastUpdated: UpNextPreviewData.date(days: -3, hour: 18))
    )
}
