// HelmShared/AppOnly: target membership App ONLY.
//
// The shell bridge's `live.start`, `live.update` and `live.end` (the page's side: src/lib/native/live-round.ts). Not in
// any target yet: it needs the HelmWidgets extension, which Xcode has to create (../../HelmWidgets/README.md). Then
// GolfBridgeViewController.handleBridge passes the `live.` methods here and HelmShellCapabilities announces
// `capability`.

import Foundation

struct HelmLiveBridgeFailure: Error {
    /// A `BridgeErrorCode` of src/lib/native/helm-bridge.ts.
    let code: String
    let message: String
}

@available(iOS 16.2, *)
@MainActor
enum HelmLiveBridge {
    static let capability = "liveActivityV1"

    static func handle(method: String, params: [String: Any]) async -> Result<Any, HelmLiveBridgeFailure> {
        do {
            let controller = HelmLiveActivityController.shared
            switch method {
            case "live.start":
                return .success(["id": try await controller.start(try payload(params))])
            case "live.update":
                try await controller.update(id: try id(params), try payload(params["state"]))
            case "live.end":
                try await controller.end(id: try id(params), final: try params["final"].map(payload))
            default:
                return .failure(HelmLiveBridgeFailure(code: "unsupported", message: "\(method) is not in this build"))
            }
            return .success(NSNull())
        } catch HelmLiveActivityController.ControllerError.disabled {
            return .failure(HelmLiveBridgeFailure(code: "denied", message: "Live Activities are off"))
        } catch {
            return .failure(HelmLiveBridgeFailure(code: "invalid_params", message: String(describing: error)))
        }
    }

    private static func id(_ params: [String: Any]) throws -> String {
        guard let id = params["id"] as? String, !id.isEmpty else {
            throw HelmLiveActivityMappingError.missingValue("id")
        }
        return id
    }

    private static func payload(_ raw: Any?) throws -> HelmLiveActivityPayload {
        guard let raw, JSONSerialization.isValidJSONObject(raw) else {
            throw HelmLiveActivityMappingError.invalidValue("state")
        }
        return try JSONDecoder().decode(HelmLiveActivityPayload.self, from: JSONSerialization.data(withJSONObject: raw))
    }
}
