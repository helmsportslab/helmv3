// HelmShared/AppOnly: target membership App ONLY. ActivityKit requests and WidgetKit reloads happen in the app.
// The App target's floor is iOS 16.0; the ActivityContent API used here is 16.2, hence the annotations.

import ActivityKit
import Foundation
import WidgetKit

/// The bridge's `live.start`, `live.update` and `live.end`. No push token is requested in v1: the app updates the
/// activity while the person uses it, and `staleDate` lets the Lock Screen say so honestly once it stops.
@available(iOS 16.2, *)
@MainActor
final class HelmLiveActivityController {
    static let shared = HelmLiveActivityController()

    enum ControllerError: Error, Equatable {
        /// The person turned Live Activities off for Helm. The bridge answers `denied`; the web keeps working.
        case disabled
        case notFound(String)
    }

    /// How long a finished card stays on the Lock Screen.
    enum Linger {
        static let posted: TimeInterval = 60 * 60
        static let teamFinal: TimeInterval = 2 * 60 * 60
    }

    /// `live.start`. Idempotent per round and per event: a web reload never stacks a second card for the same thing.
    func start(_ payload: HelmLiveActivityPayload) async throws -> String {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { throw ControllerError.disabled }
        switch payload.kind {
        case "round":
            let attributes = try payload.roundAttributes()
            let state = try payload.roundState()
            try HelmActivityPayloadBudget.check(attributes, state)
            if let existing = Activity<HelmRoundAttributes>.activities.first(where: {
                $0.attributes.roundId == attributes.roundId
            }) {
                await existing.update(Self.content(state))
                return existing.id
            }
            return try Activity.request(attributes: attributes, content: Self.content(state), pushType: nil).id
        case "teamLive":
            let attributes = try payload.teamAttributes()
            let state = try payload.teamState()
            try HelmActivityPayloadBudget.check(attributes, state)
            if let existing = Activity<HelmTeamLiveAttributes>.activities.first(where: {
                $0.attributes.eventId == attributes.eventId
            }) {
                await existing.update(Self.content(state))
                return existing.id
            }
            return try Activity.request(attributes: attributes, content: Self.content(state), pushType: nil).id
        default:
            throw HelmLiveActivityMappingError.unsupportedKind(payload.kind)
        }
    }

    /// `live.update`. Called after every save the web sees land (and after a save fails, with `unsaved` raised and
    /// `savedAt` unchanged, so the card never claims a save that did not happen).
    func update(id: String, _ payload: HelmLiveActivityPayload) async throws {
        switch payload.kind {
        case "round":
            guard let activity = Activity<HelmRoundAttributes>.activities.first(where: { $0.id == id }) else {
                throw ControllerError.notFound(id)
            }
            let state = try payload.roundState()
            try HelmActivityPayloadBudget.check(activity.attributes, state)
            await activity.update(Self.content(state))
        case "teamLive":
            guard let activity = Activity<HelmTeamLiveAttributes>.activities.first(where: { $0.id == id }) else {
                throw ControllerError.notFound(id)
            }
            let state = try payload.teamState()
            try HelmActivityPayloadBudget.check(activity.attributes, state)
            await activity.update(Self.content(state))
        default:
            throw HelmLiveActivityMappingError.unsupportedKind(payload.kind)
        }
    }

    /// `live.end`. A posted round stays an hour so the player sees "Posted"; a round ended without posting stays as
    /// long as the system allows, because it still has an onward action; a final team board stays two hours. A round
    /// ended with no final state (discarded, or the person signed out) leaves at once.
    func end(id: String, final payload: HelmLiveActivityPayload?) async throws {
        if let activity = Activity<HelmRoundAttributes>.activities.first(where: { $0.id == id }) {
            let state = try payload?.roundState()
            let policy: ActivityUIDismissalPolicy =
                switch state?.phase {
                case nil: .immediate
                case .posted: .after(Date().addingTimeInterval(Linger.posted))
                default: .default
                }
            await activity.end(state.map(Self.content), dismissalPolicy: policy)
            return
        }
        if let activity = Activity<HelmTeamLiveAttributes>.activities.first(where: { $0.id == id }) {
            let state = try payload?.teamState()
            await activity.end(
                state.map(Self.content),
                dismissalPolicy: .after(Date().addingTimeInterval(Linger.teamFinal))
            )
            return
        }
        throw ControllerError.notFound(id)
    }

    // A playing round outranks a coach board if one phone somehow has both.
    private static func content(
        _ state: HelmRoundAttributes.ContentState
    ) -> ActivityContent<HelmRoundAttributes.ContentState> {
        ActivityContent(state: state, staleDate: state.staleDate, relevanceScore: state.isTerminal ? 20 : 80)
    }

    private static func content(
        _ state: HelmTeamLiveAttributes.ContentState
    ) -> ActivityContent<HelmTeamLiveAttributes.ContentState> {
        ActivityContent(state: state, staleDate: state.staleDate, relevanceScore: state.isTerminal ? 10 : 60)
    }
}

/// The bridge's `snapshot.write`: store the web's JSON for the extension, then reload only the timeline that reads
/// it. Change-driven, so it is not gated on Low Power Mode or reduced-resource signals: a new practice time is
/// exactly the reload the widget budget exists for.
enum HelmWidgetSnapshots {
    static func write(_ json: Data, key: String, reloadTimelines: Bool) throws {
        try HelmSnapshotStore.write(json, key: key)
        guard reloadTimelines else { return }
        if key == HelmSnapshotStore.upNextKey {
            WidgetCenter.shared.reloadTimelines(ofKind: HelmWidgetKind.upNext)
        } else {
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
