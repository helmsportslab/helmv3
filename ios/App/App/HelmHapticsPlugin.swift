// swiftlint:disable file_length
// One file on purpose: project.pbxproj is never edited by hand, so the haptics owner cannot gain a file of its own.
import Capacitor
import CoreHaptics
import Foundation
import UIKit
import WebKit
import os

// MARK: - Haptics v2 (haptics plan, 13 Dec 2026)
//
// One native owner for every haptic the app plays, web or native:
//   - HelmHapticsMath (below, pure, no UIKit): the vocabulary, what each kind plays, the message format and the
//     signature patterns. scripts/ios/haptics-math-test.mjs compiles that block on its own with
//     ios/App/HapticsMathTests/main.swift and runs the tests (the Simulator cannot play a haptic, so the mapping is
//     what is tested).
//   - HelmHaptics: kept, prepared UIFeedbackGenerators (light, medium, heavy, soft, rigid, selection, notification)
//     and the app's one CHHapticEngine, shared with the launch's wheel ticks (HelmLaunchTicks).
//   - HelmHapticMessageHandler: the `helmHaptic` WKScriptMessageHandler. The page posts `{ k: 'press' }` and does not
//     wait: no Capacitor promise, no shared `bridge` queue, no second main-queue hop. It arrives on the main thread
//     and goes straight to a prepared generator. Its presence is the `hapticsV2` capability the page checks
//     (src/lib/native/helm-haptics.ts): an older binary has no handler, and the page keeps @capacitor/haptics.
//   - HelmHapticsPlugin: the Capacitor plugin `HelmHaptics` (coreHapticsV1, build 10), kept for its contract and
//     routed through the same owner.
//
// The in-app haptics switch is enforced on the web side; the page mirrors it here (`{ on }`) for the haptics native
// starts itself (the launch ticks). System Haptics off is iOS's: it mutes UIKit and Core Haptics on its own, and is
// never guessed at. Every number is a starting value for the owner's on-device pass.

// BEGIN HelmHapticsMath
/// Pure: no UIKit, no Core Haptics. What each kind plays and how a message from the page reads.
enum HelmHapticsMath {
    enum Impact: String, Equatable { case light, medium, heavy, soft, rigid }
    enum Note: String, Equatable { case success, warning, error }

    /// What a kind plays on the native side.
    enum Feedback: Equatable {
        case selection
        case impact(Impact, intensity: Double)
        case notification(Note)
        /// A Core Haptics signature, with the stock notification that stands in when the engine cannot play it.
        case signature(String, fallback: Note)
    }

    /// The vocabulary: `CH_HAPTICS` in src/clubhouse/lib/haptics.ts, the same names. Names say what the moment means;
    /// this table owns how it feels (UIKit for the stock vocabulary, Core Haptics only for the two signatures).
    static let kinds: [String: Feedback] = [
        "select": .selection,
        "press": .impact(.light, intensity: 1.0),
        "commit": .impact(.medium, intensity: 1.0),
        // A threshold crossed mid-gesture (a pull armed, a swipe armed): a crisp, rigid catch.
        "threshold": .impact(.rigid, intensity: 0.75),
        // A long press lifting a thing off the page: heavy, held back to 0.6 so it does not desensitise.
        "lift": .impact(.heavy, intensity: 0.6),
        // A drag snapping to a detent, a slot or an end stop.
        "snap": .impact(.rigid, intensity: 0.5),
        // A soft, elastic landing: a sheet dragged shut.
        "settle": .impact(.soft, intensity: 0.8),
        "success": .notification(.success),
        "warning": .notification(.warning),
        "error": .notification(.error),
        "holed": .signature("holed", fallback: .success),
        "posted": .signature("posted", fallback: .success),
        // Native premium pass (2026-12-16): announced to the page (`announceScript`), which sends `holed` instead to
        // a binary that predates it.
        "holedUnder": .signature("holedUnder", fallback: .success),
    ]

    /// Tells the page which kinds this binary plays, at document start: a kind native doesn't know is dropped, so the
    /// page sends its stand-in instead (src/lib/native/helm-haptics.ts `nativeKnowsHaptic`).
    static var announceScript: String {
        let list = kinds.keys.sorted().map { "'\($0)'" }.joined(separator: ",")
        return "\(announceMarker) window.__helmHaptics = Object.freeze({ kinds: Object.freeze([\(list)]) });"
    }

    static let announceMarker = "/* helm:haptics */"

    enum ScrubPhase: String, Equatable { case start, step, end }

    /// One message from the page.
    enum Command: Equatable {
        /// `{ k: kind }`: play it now.
        case play(String)
        /// `{ p: kind }`: a finger is down on something that will play `kind`: wake its generator (or the engine).
        case prepare(String)
        /// `{ s: 'start' | 'step' | 'end' }`: a scrub's detents.
        case scrub(ScrubPhase)
        /// `{ on: Bool }`: the in-app haptics switch, for the haptics native starts itself.
        case enabled(Bool)
    }

    /// Reads a message body (a dictionary from WebKit). Unknown kinds and malformed bodies read as nil: ignored,
    /// never a crash.
    static func command(from body: Any) -> Command? {
        guard let dict = body as? [String: Any] else { return nil }
        if let kind = dict["k"] as? String { return kinds[kind] == nil ? nil : .play(kind) }
        if let kind = dict["p"] as? String { return kinds[kind] == nil ? nil : .prepare(kind) }
        if let phase = dict["s"] as? String { return ScrubPhase(rawValue: phase).map { .scrub($0) } }
        if let enabled = dict["on"] as? Bool { return .enabled(enabled) }
        return nil
    }

    /// The kind the old `HelmHaptics.play({ pattern })` names stand for (coreHapticsV1). helmCommit is the stock
    /// medium impact, helmReject the system error (a notification type is never repurposed), helmMilestone is `posted`.
    static func legacyKind(_ pattern: String) -> String? {
        switch pattern {
        case "helmCommit": return "commit"
        case "helmReject": return "error"
        case "helmMilestone": return "posted"
        default: return kinds[pattern] == nil ? nil : pattern
        }
    }

    // MARK: Patterns

    struct Event: Equatable {
        var time: Double
        /// nil: a transient. A number: a continuous event of that many seconds.
        var duration: Double?
        var intensity: Double
        var sharpness: Double
        var attack: Double?
        var decay: Double?
    }

    struct Curve: Equatable {
        var time: Double
        var points: [(time: Double, value: Double)]

        static func == (lhs: Curve, rhs: Curve) -> Bool {
            lhs.time == rhs.time && lhs.points.map(\.time) == rhs.points.map(\.time)
                && lhs.points.map(\.value) == rhs.points.map(\.value)
        }
    }

    struct Pattern: Equatable {
        var events: [Event]
        /// Intensity-control curves (HapticIntensityControl), scaling every event under them.
        var curves: [Curve] = []

        /// When the last event ends.
        var duration: Double { events.map { $0.time + ($0.duration ?? 0) }.max() ?? 0 }
    }

    static func transient(_ time: Double, _ intensity: Double, _ sharpness: Double) -> Event {
        Event(time: time, duration: nil, intensity: intensity, sharpness: sharpness, attack: nil, decay: nil)
    }

    /// The longest a signature may run: short, event-driven, never looping (plan §3, AUC-01 "Continuous haptics").
    static let maxSignatureSeconds = 0.4

    /// `holed`: the putt drops. A roll you can feel while walking, the rim's knock (light, sharp), the drop into the
    /// cup (full and dull: the weight lands, AX-H), then the ball settling, fading out. Under 0.3 s, so it lands while
    /// the hole's score comes in. v2 (2026-12-16, haptics review): the v1 roll (0.22) was too faint to feel in a pocket
    /// hand, and its three taps in 130 ms could read as an error.
    static let holed = Pattern(
        events: [
            Event(time: 0, duration: 0.11, intensity: 0.38, sharpness: 0.12, attack: 0.03, decay: nil),
            transient(0.11, 0.45, 0.85),
            transient(0.17, 1.0, 0.25),
            Event(time: 0.19, duration: 0.10, intensity: 0.25, sharpness: 0.05, attack: nil, decay: nil),
        ],
        curves: [Curve(time: 0.19, points: [(0, 1.0), (0.10, 0)])]
    )

    /// `holedUnder`: a hole finished under par (a birdie or better). `holed`, then one bright tap. A last bright tap is
    /// the one mark of a better-than-usual moment; nothing marks a bad one. The fade's curve comes back up before the
    /// tap, so the tap plays at its own strength.
    static let holedUnder = Pattern(
        events: holed.events + [transient(0.31, 0.70, 0.95)],
        curves: [Curve(time: 0.19, points: [(0, 1.0), (0.10, 0), (0.11, 1.0)])]
    )

    /// `posted`: the round is posted. It follows the drawn check (ch-check-ink): a pen-down tap, a stroke that builds,
    /// then the check landing. The page starts it with the ink (POSTED_INK_DELAY_MS), so the two begin together.
    static let posted = Pattern(
        events: [
            transient(0, 0.50, 0.55),
            Event(time: 0.02, duration: 0.22, intensity: 0.45, sharpness: 0.25, attack: nil, decay: nil),
            transient(0.26, 1.0, 0.70),
        ],
        // v2 (2026-12-16): the stroke starts at 0.27 effective (v1: 0.14, too faint to feel), so it reads as one line.
        curves: [Curve(time: 0.02, points: [(0, 0.6), (0.22, 1.0)])]
    )

    static let signatures: [String: Pattern] = ["holed": holed, "posted": posted, "holedUnder": holedUnder]

    /// The launch's wheel ticks (HelmLaunchMath.tickIntensity), one single-transient pattern per spoke.
    static func launchTicks(intensities: [Double], sharpness: Double) -> [Pattern] {
        intensities.map { Pattern(events: [transient(0, $0, sharpness)]) }
    }
}
// END HelmHapticsMath

/// The app's one haptics owner. Main thread only: WebKit delivers script messages there, the launch overlay ticks from
/// a display link there, and the Capacitor plugin hops there before calling in.
final class HelmHaptics {
    static let shared = HelmHaptics()

    static let log = Logger(subsystem: "com.helmsportslabs.golfhelm", category: "haptics")
    /// Points of Interest in Instruments: one event per haptic played, to line up against touches (plan §1, "How to
    /// measure it").
    private static let signposter = OSSignposter(subsystem: "com.helmsportslabs.golfhelm", category: .pointsOfInterest)

    /// The view the generators attach to on iOS 17.5 and later (the web view): set by HelmHapticsPlugin.load().
    weak var host: UIView?

    fileprivate var impacts: [HelmHapticsMath.Impact: UIImpactFeedbackGenerator] = [:]
    fileprivate var selectionGenerator: UISelectionFeedbackGenerator?
    fileprivate var notificationGenerator: UINotificationFeedbackGenerator?

    private var engine: CHHapticEngine?
    private var engineRunning = false
    private var engineStarting = false
    /// Stopped by auto-shutdown after idling: players are kept, and the next prepare wakes it (`wake`).
    private var engineAsleep = false
    /// While the launch overlay ticks, the engine stays up (no auto shutdown) and an idle stop restarts it at once.
    private var keepAlive = false
    /// Built once from HelmHapticsMath; a pattern survives an engine reset, a player does not (AX-P3).
    private var patterns: [String: CHHapticPattern] = [:]
    private var players: [String: CHHapticPatternPlayer] = [:]
    private var backgroundObserver: NSObjectProtocol?

    private let supportsCoreHaptics = CHHapticEngine.capabilitiesForHardware().supportsHaptics

    private init() {
        // A backgrounded app keeps no engine running (AUC-03 "Engine never stopped"); the next prepare starts it.
        backgroundObserver = NotificationCenter.default.addObserver(
            forName: UIScene.didEnterBackgroundNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.stopEngine() }
    }

    // MARK: Web-facing

    func handle(_ command: HelmHapticsMath.Command) {
        switch command {
        case .play(let kind): play(kind)
        case .prepare(let kind): prepare(kind)
        case .scrub(let phase): scrub(phase)
        case .enabled(let enabled): HelmLaunchTicks.remember(enabled: enabled)
        }
    }

    /// Plays a kind at once, then prepares its generator again for the next one (AUC-02 "UIKit fallback"; AX-P2).
    func play(_ kind: String) {
        guard let feedback = HelmHapticsMath.kinds[kind] else { return }
        Self.signposter.emitEvent("haptic", "\(kind, privacy: .public)")
        Self.log.debug("play \(kind, privacy: .public)")
        switch feedback {
        case .selection:
            let generator = selection()
            generator.selectionChanged()
            generator.prepare()
        case .impact(let style, let intensity):
            let generator = impact(style)
            generator.impactOccurred(intensity: CGFloat(intensity))
            generator.prepare()
        case .notification(let note):
            playNotification(note)
        case .signature(let name, let fallback):
            if !playPattern(name) {
                // A cold engine never makes the moment late (AX-C): the stock notification plays now, and the engine
                // starts for the next one.
                playNotification(fallback)
                startEngine()
            }
        }
    }

    /// A finger is down on something that will play `kind`: wake its generator, so the haptic is not ~50 ms late
    /// (AHE: "call prepare() during touchesBegan or gesture start"). For a signature, start the engine.
    func prepare(_ kind: String) {
        guard let feedback = HelmHapticsMath.kinds[kind] else { return }
        switch feedback {
        case .selection: selection().prepare()
        case .impact(let style, _): impact(style).prepare()
        case .notification: notification().prepare()
        case .signature:
            notification().prepare()
            startEngine()
        }
    }

    /// A scrub's detents on the kept selection generator: start prepares it, each step ticks and prepares again.
    func scrub(_ phase: HelmHapticsMath.ScrubPhase) {
        switch phase {
        case .start: selection().prepare()
        case .step:
            Self.signposter.emitEvent("haptic", "scrub")
            selection().selectionChanged()
            selection().prepare()
        case .end: break  // The generator is kept; it idles on its own after a few seconds.
        }
    }

    // MARK: Core Haptics (one engine, shared with the launch ticks)

    /// Registers the launch ticks' patterns and starts the engine synchronously (the overlay appears about 230 ms
    /// before the first tick, so the first tick has no start-up latency). Returns whether it is running.
    @discardableResult
    func startForLaunch(ticks: [HelmHapticsMath.Pattern]) -> Bool {
        for (index, tick) in ticks.enumerated() {
            if let pattern = try? Self.makePattern(tick) { patterns["launchTick\(index + 1)"] = pattern }
        }
        keepAlive = true
        guard let engine = makeEngine() else { return false }
        engine.isAutoShutdownEnabled = false
        do {
            try engine.start()
            didStart()
        } catch {
            engineRunning = false
        }
        return engineRunning
    }

    /// After the last tick: the engine is not kept running (battery); a later signature starts it again.
    func endLaunch() {
        keepAlive = false
        for key in players.keys where key.hasPrefix("launchTick") { players[key] = nil }
        stopEngine()
    }

    /// Plays a cached pattern on a running engine. False when the engine is not up (the caller falls back).
    @discardableResult
    func playPattern(_ name: String) -> Bool {
        guard engineRunning, let player = players[name] else { return false }
        do {
            try player.start(atTime: CHHapticTimeImmediate)
            engineAsleep = false
            return true
        } catch {
            Self.log.error("pattern \(name, privacy: .public) failed: \(error.localizedDescription, privacy: .public)")
            // The engine is not what we thought: forget it, so the caller's restart really starts it (otherwise every
            // later signature would fall back until the app relaunched).
            engineRunning = false
            engineAsleep = false
            players = [:]
            return false
        }
    }

    /// Starts the engine without blocking the caller (a cold start is tens of milliseconds); players are made once it
    /// is up. Low Power Mode or a busy audio session can refuse: the stock fallback covers it (Axiom, "Engine fails to
    /// start").
    func startEngine() {
        if engineRunning && engineAsleep {
            wake()
            return
        }
        guard !engineRunning, !engineStarting, let engine = makeEngine() else { return }
        engineStarting = true
        engine.isAutoShutdownEnabled = !keepAlive
        engine.start { [weak self] error in
            DispatchQueue.main.async {
                // Stopped while it was starting (the app went to the background): it stays stopped, never "running".
                guard let self = self, self.engineStarting else { return }
                self.engineStarting = false
                if let error = error {
                    Self.log.error("engine start failed: \(error.localizedDescription, privacy: .public)")
                    self.engineRunning = false
                    return
                }
                self.didStart()
            }
        }
    }

    func stopEngine() {
        guard let engine = engine else { return }
        players = [:]
        engineRunning = false
        engineStarting = false
        engineAsleep = false
        engine.stop(completionHandler: nil)
    }

    /// An engine auto-shutdown put to sleep: a finger is down on a signature, so bring the hardware back now rather
    /// than on the player's start (the header: resuming "may affect the start times of the pattern players").
    private func wake() {
        guard let engine = engine, !engineStarting else { return }
        engineStarting = true
        engine.start { [weak self] error in
            DispatchQueue.main.async {
                guard let self = self, self.engineStarting else { return }
                self.engineStarting = false
                if error != nil {
                    // It won't wake: start over next time (the stock fallback covers this moment).
                    self.engineRunning = false
                    self.players = [:]
                }
                self.engineAsleep = false
            }
        }
    }

    private func makeEngine() -> CHHapticEngine? {
        guard supportsCoreHaptics else { return nil }
        if let engine = engine { return engine }
        guard let created = try? CHHapticEngine() else { return nil }
        // No audio session: never ducks the person's music.
        created.playsHapticsOnly = true
        // By reason (AX-P3): an audio interruption or a suspension waits for the next play; an idle timeout or a
        // system error restarts at once while the launch needs it, and otherwise waits too.
        created.stoppedHandler = { [weak self] reason in
            DispatchQueue.main.async {
                guard let self = self else { return }
                Self.log.info("engine stopped \(reason.rawValue)")
                // Auto-shutdown's idle stop is a sleep, not a loss: the engine "will stop the hardware if it was
                // running idle … and restart it later when required" (CHHapticEngine.h). Players are kept, and a
                // signature's prepare wakes it as the finger lands (`wake`). Holes are minutes apart: without this,
                // every `holed` had to rebuild the engine in the moment and fell back to the stock success.
                if reason == .idleTimeout && !self.keepAlive {
                    self.engineAsleep = true
                    return
                }
                self.engineRunning = false
                self.engineAsleep = false
                self.players = [:]
                if self.keepAlive && (reason == .idleTimeout || reason == .systemError) { self.restartNow() }
            }
        }
        // A reset loses every player: start again and rebuild them (the patterns are kept).
        created.resetHandler = { [weak self] in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.engineRunning = false
                self.engineAsleep = false
                self.players = [:]
                self.restartNow()
            }
        }
        engine = created
        return created
    }

    private func restartNow() {
        guard let engine = engine else { return }
        do {
            try engine.start()
            didStart()
        } catch {
            engineRunning = false
        }
    }

    /// The engine is up: build the patterns (once) and a player for each.
    private func didStart() {
        guard let engine = engine else { return }
        for (name, spec) in HelmHapticsMath.signatures where patterns[name] == nil {
            if let pattern = try? Self.makePattern(spec) { patterns[name] = pattern }
        }
        var made: [String: CHHapticPatternPlayer] = [:]
        for (name, pattern) in patterns {
            if !keepAlive && name.hasPrefix("launchTick") { continue }
            if let player = try? engine.makePlayer(with: pattern) { made[name] = player }
        }
        players = made
        engineRunning = true
    }

    static func makePattern(_ spec: HelmHapticsMath.Pattern) throws -> CHHapticPattern {
        let events = spec.events.map { event -> CHHapticEvent in
            var parameters = [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(event.intensity)),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: Float(event.sharpness)),
            ]
            if let attack = event.attack {
                parameters.append(CHHapticEventParameter(parameterID: .attackTime, value: Float(attack)))
            }
            if let decay = event.decay {
                parameters.append(CHHapticEventParameter(parameterID: .decayTime, value: Float(decay)))
            }
            if let duration = event.duration {
                return CHHapticEvent(
                    eventType: .hapticContinuous, parameters: parameters, relativeTime: event.time,
                    duration: duration)
            }
            return CHHapticEvent(eventType: .hapticTransient, parameters: parameters, relativeTime: event.time)
        }
        let curves = spec.curves.map { curve in
            CHHapticParameterCurve(
                parameterID: .hapticIntensityControl,
                controlPoints: curve.points.map {
                    CHHapticParameterCurve.ControlPoint(relativeTime: $0.time, value: Float($0.value))
                },
                relativeTime: curve.time)
        }
        return try CHHapticPattern(events: events, parameterCurves: curves)
    }
}

extension HelmHaptics {
    // MARK: Generators (made once, kept)

    fileprivate func impact(_ style: HelmHapticsMath.Impact) -> UIImpactFeedbackGenerator {
        if let generator = impacts[style] { return generator }
        let uiStyle: UIImpactFeedbackGenerator.FeedbackStyle
        switch style {
        case .light: uiStyle = .light
        case .medium: uiStyle = .medium
        case .heavy: uiStyle = .heavy
        case .soft: uiStyle = .soft
        case .rigid: uiStyle = .rigid
        }
        let generator: UIImpactFeedbackGenerator
        if #available(iOS 17.5, *), let host = host {
            generator = UIImpactFeedbackGenerator(style: uiStyle, view: host)
        } else {
            generator = UIImpactFeedbackGenerator(style: uiStyle)
        }
        impacts[style] = generator
        return generator
    }

    func selection() -> UISelectionFeedbackGenerator {
        if let generator = selectionGenerator { return generator }
        let generator: UISelectionFeedbackGenerator
        if #available(iOS 17.5, *), let host = host {
            generator = UISelectionFeedbackGenerator(view: host)
        } else {
            generator = UISelectionFeedbackGenerator()
        }
        selectionGenerator = generator
        return generator
    }

    fileprivate func notification() -> UINotificationFeedbackGenerator {
        if let generator = notificationGenerator { return generator }
        let generator: UINotificationFeedbackGenerator
        if #available(iOS 17.5, *), let host = host {
            generator = UINotificationFeedbackGenerator(view: host)
        } else {
            generator = UINotificationFeedbackGenerator()
        }
        notificationGenerator = generator
        return generator
    }

    fileprivate func playNotification(_ note: HelmHapticsMath.Note) {
        let generator = notification()
        switch note {
        case .success: generator.notificationOccurred(.success)
        case .warning: generator.notificationOccurred(.warning)
        case .error: generator.notificationOccurred(.error)
        }
        generator.prepare()
    }
}

/// Receives the page's haptics (`window.webkit.messageHandlers.helmHaptic`). WebKit calls it on the main thread.
/// Installed by HelmHapticsPlugin.load(); holds nothing, so it retains nothing.
final class HelmHapticMessageHandler: NSObject, WKScriptMessageHandler {
    static let name = "helmHaptic"

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let command = HelmHapticsMath.command(from: message.body) else { return }
        HelmHaptics.shared.handle(command)
    }
}

/// The Capacitor plugin `HelmHaptics` (coreHapticsV1, build 10; src/lib/native/helm-haptics.ts). Kept so its contract
/// holds for any page that still calls it; it routes through HelmHaptics.
///
/// - `isAvailable()` resolves `{ available }`: whether this device has a Taptic Engine for Core Haptics.
/// - `play({ pattern })` never rejects for sensory reasons: it resolves `{ played }`, true when the signature itself
///   played (false when a stock stand-in did). The old names map to the vocabulary (HelmHapticsMath.legacyKind).
///
/// Registered in `GolfBridgeViewController.capacitorDidLoad()`: an app-local plugin, no pod or SPM package.
@objc(HelmHapticsPlugin)
public class HelmHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HelmHapticsPlugin"
    public let jsName = "HelmHaptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
    ]

    /// Registered once, in GolfBridgeViewController.capacitorDidLoad (registerPluginInstance calls this with the web
    /// view set): installs the `helmHaptic` handler, whose presence is the `hapticsV2` capability, and attaches the
    /// generators to the web view. The handler holds nothing, so WebKit retaining it keeps nothing else alive.
    override public func load() {
        guard let webView = webView else { return }
        HelmHaptics.shared.host = webView
        let controller = webView.configuration.userContentController
        controller.removeScriptMessageHandler(forName: HelmHapticMessageHandler.name)
        controller.add(HelmHapticMessageHandler(), name: HelmHapticMessageHandler.name)
        // The kinds this binary plays, for the page's stand-ins. Once: load() runs once per web view.
        let source = HelmHapticsMath.announceScript
        if !controller.userScripts.contains(where: { $0.source.hasPrefix(HelmHapticsMath.announceMarker) }) {
            controller.addUserScript(
                WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        webView.evaluateJavaScript(source, completionHandler: nil)
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": CHHapticEngine.capabilitiesForHardware().supportsHaptics])
    }

    @objc func play(_ call: CAPPluginCall) {
        guard let name = call.getString("pattern"), let kind = HelmHapticsMath.legacyKind(name) else {
            call.reject("Unknown pattern")
            return
        }
        // Off Capacitor's shared bridge queue: nothing queued behind it waits on the Taptic Engine.
        DispatchQueue.main.async {
            let haptics = HelmHaptics.shared
            if case .signature(let signature, _)? = HelmHapticsMath.kinds[kind], haptics.playPattern(signature) {
                call.resolve(["played": true])
                return
            }
            haptics.play(kind)
            call.resolve(["played": false])
        }
    }
}

/// The launch's wheel ticks (CapacitorView.swift, HelmLaunchOverlay), on the app's one engine (HelmHaptics): it is
/// started as the overlay appears, about 230 ms before the first tick, with a player made up front for each tick, so
/// a tick is one `start(atTime:)` on the frame that shows the crossing. A prepared UISelectionFeedbackGenerator stands
/// in where Core Haptics cannot run. The in-app haptics switch is honoured: the page passes it with every hand-off
/// and on every change (`prefKey`), and the next launch reads it.
final class HelmLaunchTicks {
    static let prefKey = "HelmLaunchHapticsEnabled"
    private let enabled: Bool
    private var engineUp = false

    init() {
        // Never in Low Power Mode (haptics review 2026-12-16): the launch is the one haptic the person didn't ask for.
        enabled =
            (UserDefaults.standard.object(forKey: Self.prefKey) as? Bool ?? true)
            && !ProcessInfo.processInfo.isLowPowerModeEnabled
        guard enabled else { return }
        let ticks = HelmHapticsMath.launchTicks(
            intensities: HelmLaunchMath.tickIntensity.map(Double.init),
            sharpness: Double(HelmLaunchMath.tickSharpness))
        engineUp = HelmHaptics.shared.startForLaunch(ticks: ticks)
        if !engineUp { HelmHaptics.shared.selection().prepare() }
    }

    /// Spoke `spoke` (1-based) has crossed 12 o'clock.
    func tick(_ spoke: Int) {
        guard enabled else { return }
        if HelmHaptics.shared.playPattern("launchTick\(spoke)") { return }
        let fallback = HelmHaptics.shared.selection()
        fallback.selectionChanged()
        fallback.prepare()
    }

    /// After the last tick, or the app leaving mid-launch: the engine is not kept running (battery), and nothing else
    /// at launch plays a haptic.
    func stop() {
        guard enabled else { return }
        HelmHaptics.shared.endLaunch()
    }

    static func remember(enabled: Bool) {
        UserDefaults.standard.set(enabled, forKey: prefKey)
    }
}
