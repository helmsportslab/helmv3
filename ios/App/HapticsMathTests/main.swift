// Unit tests for HelmHapticsMath (ios/App/App/HelmHapticsPlugin.swift, between BEGIN/END HelmHapticsMath). Not part
// of the app target: scripts/ios/haptics-math-test.mjs compiles that block with this file for the Mac and runs it;
// exit 1 on a failure. The Simulator cannot play a haptic, so the mapping and the message format are what is proved.
import Foundation

var failures = 0
var passes = 0

func check(_ condition: Bool, _ name: String) {
    if condition {
        passes += 1
    } else {
        failures += 1
        print("FAIL \(name)")
    }
}

typealias Math = HelmHapticsMath

// The vocabulary: CH_HAPTICS in src/clubhouse/lib/haptics.ts, kind for kind (motion-haptics.test.ts pins the web).
let vocabulary = [
    "select", "press", "commit", "threshold", "lift", "snap", "settle",
    "success", "warning", "error", "holed", "posted", "holedUnder",
]
check(Set(Math.kinds.keys) == Set(vocabulary), "the native vocabulary is the web's, no more and no less")

// Each kind on its feedback (haptics plan §2).
check(Math.kinds["select"] == .selection, "select is the selection tick")
check(Math.kinds["press"] == .impact(.light, intensity: 1.0), "press is a light impact")
check(Math.kinds["commit"] == .impact(.medium, intensity: 1.0), "commit is a medium impact")
check(Math.kinds["threshold"] == .impact(.rigid, intensity: 0.75), "threshold is rigid at 0.75")
check(Math.kinds["lift"] == .impact(.heavy, intensity: 0.6), "lift is heavy held back to 0.6")
check(Math.kinds["snap"] == .impact(.rigid, intensity: 0.5), "snap is rigid at 0.5")
check(Math.kinds["settle"] == .impact(.soft, intensity: 0.8), "settle is soft at 0.8")
check(Math.kinds["success"] == .notification(.success), "success is the system success")
check(Math.kinds["warning"] == .notification(.warning), "warning is the system warning")
check(Math.kinds["error"] == .notification(.error), "error is the system error (never repurposed)")
check(Math.kinds["holed"] == .signature("holed", fallback: .success), "holed is a signature, success standing in")
check(Math.kinds["posted"] == .signature("posted", fallback: .success), "posted is a signature, success standing in")
check(
    Math.kinds["holedUnder"] == .signature("holedUnder", fallback: .success),
    "holedUnder is a signature, success standing in")
// The announcement the page reads (src/lib/native/helm-haptics.ts nativeKnowsHaptic): every kind, at document start.
let announce = Math.announceScript
check(announce.hasPrefix(Math.announceMarker), "the announcement carries its marker")
check(vocabulary.allSatisfy { announce.contains("'\($0)'") }, "the announcement lists every kind")
check(announce.contains("window.__helmHaptics"), "the announcement sets window.__helmHaptics")
for (kind, feedback) in Math.kinds {
    if case .impact(_, let intensity) = feedback {
        check(intensity > 0 && intensity <= 1, "\(kind) intensity in (0, 1]")
    }
}

// Messages from the page.
check(Math.command(from: ["k": "press"]) == .play("press"), "{ k } plays")
check(Math.command(from: ["p": "lift"]) == .prepare("lift"), "{ p } prepares")
check(Math.command(from: ["s": "start"]) == .scrub(.start), "{ s: start } starts a scrub")
check(Math.command(from: ["s": "step"]) == .scrub(.step), "{ s: step } ticks a detent")
check(Math.command(from: ["s": "end"]) == .scrub(.end), "{ s: end } ends a scrub")
check(Math.command(from: ["on": false]) == .enabled(false), "{ on: false } mirrors the switch")
check(Math.command(from: ["on": true]) == .enabled(true), "{ on: true } mirrors the switch")
check(Math.command(from: ["k": "heavy"]) == nil, "a bare impact is not a kind: ignored")
check(Math.command(from: ["k": "impact"]) == nil, "an unknown kind is ignored")
check(Math.command(from: ["p": "nope"]) == nil, "an unknown prepare is ignored")
check(Math.command(from: ["s": "middle"]) == nil, "an unknown scrub phase is ignored")
check(Math.command(from: ["k": 3]) == nil, "a kind that is not a string is ignored")
check(Math.command(from: "press") == nil, "a body that is not an object is ignored")
check(Math.command(from: [String: Any]()) == nil, "an empty body is ignored")

// The old plugin's names (coreHapticsV1).
check(Math.legacyKind("helmCommit") == "commit", "helmCommit is the stock medium")
check(Math.legacyKind("helmReject") == "error", "helmReject is the system error")
check(Math.legacyKind("helmMilestone") == "posted", "helmMilestone is posted")
check(Math.legacyKind("holed") == "holed", "a vocabulary name passes")
check(Math.legacyKind("nope") == nil, "an unknown pattern is refused")

// Signatures: short, never looping, every value in range, in time order.
for (name, pattern) in Math.signatures {
    check(pattern.duration > 0 && pattern.duration <= Math.maxSignatureSeconds, "\(name) runs at most 0.4 s")
    check(pattern.events.map(\.time) == pattern.events.map(\.time).sorted(), "\(name) events in time order")
    for event in pattern.events {
        check((0...1).contains(event.intensity) && (0...1).contains(event.sharpness), "\(name) values in 0...1")
        if let duration = event.duration { check(duration > 0 && duration <= 0.25, "\(name) continuous part is short") }
    }
    for curve in pattern.curves {
        check(curve.points.allSatisfy { (0...1).contains($0.value) }, "\(name) curve values in 0...1")
        check(curve.time + (curve.points.last?.time ?? 0) <= pattern.duration, "\(name) curve ends inside it")
    }
}
// holed: roll, rim, drop, settle. The drop is the strongest and dull; the rim is sharp.
let holed = Math.holed
check(holed.events.count == 4, "holed has four parts")
check(holed.events[0].duration != nil, "holed starts with a continuous roll")
let drop = holed.events.max { $0.intensity < $1.intensity }
check(drop?.time == 0.17 && (drop?.sharpness ?? 1) <= 0.3, "holed's strongest moment is the dull drop at 0.17 s")
check(holed.events[1].sharpness > (drop?.sharpness ?? 1), "the rim's knock is sharper than the drop")
check(holed.duration < 0.3, "holed lands in under 0.3 s")
// posted: a pen-down tap, a building stroke, the check landing at full strength.
let posted = Math.posted
check(posted.events.first?.duration == nil && posted.events.first?.time == 0, "posted starts with a tap")
check(posted.events.contains { $0.duration != nil }, "posted has a stroke")
let stroke = posted.curves.first?.points ?? []
check(posted.curves.count == 1 && (stroke.first?.value ?? 1) < (stroke.last?.value ?? 0), "the stroke builds")
check(posted.events.last?.intensity == 1.0, "the check lands at full strength")

// holedUnder: holed, then one bright tap that plays at its own strength (the fade's curve comes back first).
let under = Math.holedUnder
check(Array(under.events.prefix(holed.events.count)) == holed.events, "holedUnder starts as holed")
let bright = under.events.last
check(bright?.duration == nil && (bright?.sharpness ?? 0) >= 0.9, "holedUnder ends on a bright tap")
check((bright?.time ?? 0) > holed.duration, "the bright tap comes after holed has finished")
check(under.curves.first?.points.last?.value == 1.0, "the curve is back to full before the tap")
check(under.duration <= Math.maxSignatureSeconds, "holedUnder stays short")
check(Math.signatures.keys.sorted() == ["holed", "holedUnder", "posted"], "every signature has a pattern")
check(Math.signatures.values.allSatisfy { $0.duration <= Math.maxSignatureSeconds }, "no signature runs long")

// The launch ticks: one single transient per spoke, at its own intensity.
let ticks = Math.launchTicks(intensities: [0.55, 0.42, 0.30], sharpness: 0.75)
check(ticks.count == 3, "three ticks")
check(ticks.map { $0.events.count } == [1, 1, 1], "each tick is one transient")
check(ticks.map { $0.events[0].intensity } == [0.55, 0.42, 0.30], "the ratchet slows")
check(ticks.allSatisfy { $0.events[0].duration == nil && $0.events[0].sharpness == 0.75 }, "transients, 0.75 sharp")

print("haptics math: \(passes) passed, \(failures) failed")
exit(failures == 0 ? 0 : 1)
