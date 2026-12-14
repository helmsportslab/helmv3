// swiftlint:disable file_length
// One file on purpose: project.pbxproj is never edited by hand, so the launch overlay cannot gain a file of its own.
import Capacitor
import SwiftUI
import UIKit
import WebKit

/// The web app's host. Capacitor 9 boots from SwiftUI (App.swift); this hands it our own bridge view controller,
/// which the deleted Main.storyboard used to load: app-local plugins, native swipe-back, appearance mirroring.
///
/// The launch overlay, its haptics, its plugin and its maths live in this file too (not files of their own) so the
/// Xcode target needs no new file reference: project.pbxproj is never edited by hand.
public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        let bridgeVC = GolfBridgeViewController()
        bridgeVC.onNavigateAway = { [weak bridgeVC] in
            // The web app navigated outside /golf/ (e.g. the marketing site): bring the user back to sign-in.
            let signIn = URL(string: "https://helmsportslabs.com/golf/login")
            guard let webView = bridgeVC?.webView, let url = signIn else { return }
            webView.load(URLRequest(url: url))
        }
        return bridgeVC
    }

    public func updateUIViewController(_ viewController: CAPBridgeViewController, context: Context) {}
}

// MARK: - Launch: "Turn and hand-off" (owner, 2026-12-13)
//
// LaunchScreen.storyboard is the system's launch picture: ivory, the hills (design E · Horizon) and the Helm mark.
// On a cold launch GolfBridgeViewController lays HelmLaunchOverlay over the web view before its first frame, with the
// storyboard's own constraints, so the hand-over from the system's picture to ours is pixel-identical. Then:
//   1. 150 ms after it appears the ship wheel turns 135 degrees (three spokes past 12 o'clock) on a spring with a 2
//      degree overshoot, about 900 ms, while the boat stays level (LaunchWheel over LaunchBoat,
//      scripts/ios/launch-layers.mjs). Each spoke crossing 12 o'clock fires a Core Haptics tick, read off the frame
//      that shows the crossing, not a timer: 0.55, 0.42, 0.30 intensity, a slowing ratchet.
//   2. It holds until 2 s from launch and the page's word (the HelmLaunch plugin, src/lib/native/helm-launch.ts).
//   3. With the sign-in lockup's mark on screen the page sends its rect: the overlay snapshots that mark, the page
//      hides
//      it, the Helm mark glides and shrinks into the rect on a gentle arc (critically damped, 550 ms) as the hills sink
//      and the ivory clears, and in the last 120 ms it crossfades into the snapshot. The page shows its own mark under
//      the snapshot and says so; the overlay goes. No frame has two marks, none has none.
//   4. No mark (signed in: the dashboard, a gate screen) or Reduce Motion: a 250 ms fade once the page has painted.
//   5. Safety: an 8 s ceiling always takes it away; it never takes touches once the hand-off starts; VoiceOver skips
//      it.

// BEGIN HelmLaunchMath
/// Pure timing and geometry for the launch, with no UIKit: scripts/ios/launch-math-test.mjs compiles this block on its
/// own with ios/App/LaunchMathTests/main.swift and runs the tests.
enum HelmLaunchMath {
    /// The turn: three spokes (45 degrees apart) past 12 o'clock.
    static let turnDegrees = 135.0
    static let spokeStep = 45.0
    static let spokes = 3
    static let turnDelay = 0.15
    /// The turn's spring: an under-damped spring from rest at 0 to 135 degrees, starting with a push (ease-out) and
    /// settling with a 2.2 degree overshoot; within 0.1 degree by 870 ms, ended at `turnDuration`.
    static let turnZeta = 0.8
    static let turnOmega = 9.5
    static let turnPush = 3.0
    static let turnDuration = 0.9

    /// Wheel ticks: a slowing ratchet.
    static let tickIntensity: [Float] = [0.55, 0.42, 0.30]
    static let tickSharpness: Float = 0.75

    /// The hand-off: a critically damped glide, normalised to land exactly at `glideDuration`.
    static let glideOmega = 13.5
    static let glideDuration = 0.55
    static let crossfadeFrom = 0.43
    static let glideExtraDegrees = 8.0
    static let arcLift = 0.16

    static let minimumHold = 2.0
    static let ceiling = 8.0
    static let fadeDuration = 0.25

    /// The wheel's turn `elapsed` seconds after it starts, in degrees.
    static func turnAngle(_ elapsed: Double) -> Double {
        if elapsed <= 0 { return 0 }
        if elapsed >= turnDuration { return turnDegrees }
        let zeta = turnZeta
        let omega = turnOmega
        let damped = omega * (1 - zeta * zeta).squareRoot()
        let cosPart = -1.0
        let sinPart = (turnPush + zeta * omega * cosPart) / damped
        let offset = exp(-zeta * omega * elapsed) * (cosPart * cos(damped * elapsed) + sinPart * sin(damped * elapsed))
        return turnDegrees * (1 + offset)
    }

    /// The spokes (1-based, in order) whose crossing of 12 o'clock lies in (from, to], skipping any already fired.
    /// Spoke n is at 12 o'clock when the wheel has turned n x 45 degrees; each fires once, on its first crossing, so
    /// the
    /// overshoot and settle past the third never fire it twice.
    static func crossings(from previous: Double, to current: Double, fired: Int) -> [Int] {
        guard current > previous else { return [] }
        var out: [Int] = []
        var spoke = fired + 1
        while spoke <= spokes {
            let angle = Double(spoke) * spokeStep
            guard previous < angle && angle <= current else { break }
            out.append(spoke)
            spoke += 1
        }
        return out
    }

    /// When the crossing of `angle` happened between two frames, by linear interpolation.
    static func crossingTime(
        of angle: Double, before: (time: Double, angle: Double), after: (time: Double, angle: Double)
    ) -> Double {
        guard after.angle != before.angle else { return after.time }
        return before.time + (angle - before.angle) / (after.angle - before.angle) * (after.time - before.time)
    }

    /// The glide's progress, 0 to exactly 1 at `glideDuration` (a critically damped spring, normalised).
    static func glideProgress(_ elapsed: Double) -> Double {
        if elapsed <= 0 { return 0 }
        if elapsed >= glideDuration { return 1 }
        let omega = glideOmega
        let spring = { (time: Double) in 1 - (1 + omega * time) * exp(-omega * time) }
        return spring(elapsed) / spring(glideDuration)
    }

    /// The mark's crossfade into the page's own: 0 until `crossfadeFrom`, 1 at `glideDuration`.
    static func crossfade(_ elapsed: Double) -> Double {
        min(1, max(0, (elapsed - crossfadeFrom) / (glideDuration - crossfadeFrom)))
    }

    /// A point on a gentle arc from `start` to `end`: a quadratic curve whose control point sits off the chord's middle
    /// by `arcLift` of its length, on the side towards the top of the screen.
    static func arcPoint(from start: CGPoint, to end: CGPoint, progress: Double) -> CGPoint {
        let chordX = end.x - start.x
        let chordY = end.y - start.y
        let length = (chordX * chordX + chordY * chordY).squareRoot()
        guard length > 0 else { return end }
        var normal = CGPoint(x: -chordY / length, y: chordX / length)
        if normal.y > 0 { normal = CGPoint(x: -normal.x, y: -normal.y) }
        let lift = CGFloat(arcLift) * length
        let control = CGPoint(x: (start.x + end.x) / 2 + normal.x * lift, y: (start.y + end.y) / 2 + normal.y * lift)
        let along = CGFloat(progress)
        let rest = 1 - along
        return CGPoint(
            x: rest * rest * start.x + 2 * rest * along * control.x + along * along * end.x,
            y: rest * rest * start.y + 2 * rest * along * control.y + along * along * end.y
        )
    }

    /// A rect from the page (getBoundingClientRect, CSS px of the layout viewport) in the web view's coordinates: CSS
    /// px x the page zoom, offset by the scroll view's adjusted content inset (the page's scroll cancels against the
    /// content offset). The overlay then adds the web view's own origin in its coordinates.
    static func webViewRect(css: CGRect, inset: CGPoint, zoom: CGFloat) -> CGRect {
        CGRect(
            x: css.minX * zoom + inset.x, y: css.minY * zoom + inset.y,
            width: css.width * zoom, height: css.height * zoom)
    }

    static func overlayRect(css: CGRect, webViewOrigin: CGPoint, inset: CGPoint, zoom: CGFloat) -> CGRect {
        webViewRect(css: css, inset: inset, zoom: zoom).offsetBy(dx: webViewOrigin.x, dy: webViewOrigin.y)
    }

    /// The scale that takes the 120pt launch wheel to the page's mark: the HelmMark's spokes reach 115 of its 116
    /// units.
    static func glideScale(markWidth: CGFloat, launchWidth: CGFloat = 120) -> CGFloat {
        markWidth * 115 / 116 / launchWidth
    }
}
// END HelmLaunchMath

/// The launch picture's canvas: lays out the ivory, the hills and the mark exactly as LaunchScreen.storyboard's
/// constraints do (the hills full width on the bottom edge at 390:300; the mark 120x122, centred across, its centre at
/// 0.855 of the view's centre), by hand, on every layout pass. Bounds and centre, not frames, so the hand-off's
/// transforms on the hills and the mark are left alone.
final class HelmLaunchCanvas: UIView {
    weak var ivory: UIView?
    weak var hills: UIView?
    weak var mark: UIView?

    override func layoutSubviews() {
        super.layoutSubviews()
        let size = bounds.size
        ivory?.frame = bounds
        let hillsHeight = size.width * 300.0 / 390.0
        hills?.bounds = CGRect(x: 0, y: 0, width: size.width, height: hillsHeight)
        hills?.center = CGPoint(x: size.width / 2, y: size.height - hillsHeight / 2)
        mark?.bounds = CGRect(origin: .zero, size: HelmLaunchOverlay.markSize)
        mark?.center = CGPoint(x: size.width / 2, y: 0.855 * size.height / 2)
    }
}

/// The overlay. Owned by GolfBridgeViewController for one cold launch; gone after the hand-off.
final class HelmLaunchOverlay {  // swiftlint:disable:this type_body_length
    enum Mode: String { case glide, fade, fallback }

    let view = HelmLaunchCanvas()
    private let ivory = UIView()
    private let hills = UIImageView(image: UIImage(named: "LaunchHills"))
    private let mark = UIView()
    private let boat = UIImageView(image: UIImage(named: "LaunchBoat"))
    private let wheel = UIImageView(image: UIImage(named: "LaunchWheel"))
    private var replica: UIImageView?
    private weak var webView: WKWebView?
    private let ticks: HelmLaunchTicks?
    private var backgroundObserver: NSObjectProtocol?
    private var fading = false
    private let reduceMotion = UIAccessibility.isReduceMotionEnabled
    /// The wheel's centre in LaunchMark's 120x122 canvas (config/native-canvas/launch-layers.json, measured by
    /// scripts/ios/launch-layers.mjs; a test pins these numbers to it).
    static let wheelCentre = CGPoint(x: 60, y: 60.833)
    static let markSize = CGSize(width: 120, height: 122)

    private var link: CADisplayLink?
    private var turnStart: CFTimeInterval?
    private var lastAngle = 0.0
    private var lastTime: CFTimeInterval = 0
    private var fired = 0
    private var turnDone = false
    private var appeared = false

    private var targetRect: CGRect?
    private var pending: (mark: Bool, reply: (Mode) -> Void)?
    private var glideStart: CFTimeInterval?
    private var glideFrom = CGPoint.zero
    private var glideScale: CGFloat = 1
    private var finishTimer: Timer?
    private var ceilingTimer: Timer?
    private var running = false
    private(set) var finished = false
    var onGone: (() -> Void)?

    /// Seconds since this process started (the tap), not since this object was made.
    static let processStart: TimeInterval = {
        var info = kinfo_proc()
        var size = MemoryLayout<kinfo_proc>.stride
        var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
        guard sysctl(&mib, u_int(mib.count), &info, &size, nil, 0) == 0 else { return Date().timeIntervalSince1970 }
        let started = info.kp_proc.p_starttime
        return TimeInterval(started.tv_sec) + TimeInterval(started.tv_usec) / 1_000_000
    }()

    static func sinceLaunch() -> TimeInterval { Date().timeIntervalSince1970 - processStart }

    static func log(_ message: String) {
        NSLog("HelmLaunch %.3f %@", sinceLaunch(), message)
    }

    init(in host: UIView, above webView: WKWebView?) {
        self.webView = webView
        ticks = UIAccessibility.isReduceMotionEnabled ? nil : HelmLaunchTicks()

        // The container follows the host by autoresizing (the host is sized by SwiftUI, not by constraints), so the
        // launch picture inside it resolves against the full screen from the first layout pass.
        view.frame = host.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.accessibilityElementsHidden = true
        view.isAccessibilityElement = false
        view.backgroundColor = .clear
        host.addSubview(view)

        ivory.backgroundColor =
            UIColor(named: "LaunchIvory") ?? UIColor(red: 0xF4 / 255, green: 0xF1 / 255, blue: 0xE8 / 255, alpha: 1)
        view.addSubview(ivory)

        // As LaunchScreen.storyboard: the hills full width on the view's bottom edge (not the safe area's), 390:300.
        hills.contentMode = .scaleAspectFill
        hills.clipsToBounds = true
        view.addSubview(hills)

        // As LaunchScreen.storyboard: the mark 120x122, centred across, its centre at 0.855 of the view's centre.
        view.addSubview(mark)
        for layer in [boat, wheel] {
            layer.frame = CGRect(origin: .zero, size: Self.markSize)
            mark.addSubview(layer)
        }
        // The wheel turns about its own centre, not the canvas's.
        let anchor = CGPoint(x: Self.wheelCentre.x / Self.markSize.width, y: Self.wheelCentre.y / Self.markSize.height)
        wheel.layer.anchorPoint = anchor
        wheel.layer.position = Self.wheelCentre

        view.ivory = ivory
        view.hills = hills
        view.mark = mark
        view.layoutIfNeeded()

        // Leaving the app mid-launch stops the ticks (the engine is not kept running in the background).
        backgroundObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.ticks?.stop() }
        let untilCeiling = max(0.5, HelmLaunchMath.ceiling - Self.sinceLaunch())
        ceilingTimer = Timer.scheduledTimer(withTimeInterval: untilCeiling, repeats: false) { [weak self] _ in
            Self.log("ceiling")
            self?.end(.fallback)
        }
        Self.log("overlay up (reduce motion \(reduceMotion))")
    }

    /// The overlay's first appearance: the turn starts 150 ms later.
    func didAppear() {
        guard !appeared else { return }
        appeared = true
        view.layoutIfNeeded()
        Self.log(
            "laid out view \(view.frame) in \(view.superview?.bounds ?? .zero) "
                + "mark \(mark.frame) hills \(hills.frame) "
                + "ambiguous \(mark.hasAmbiguousLayout || hills.hasAmbiguousLayout)")
        if reduceMotion {
            turnDone = true
            tryHandoff()
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + HelmLaunchMath.turnDelay) { [weak self] in self?.startTurn() }
    }

    private func startTurn() {
        guard !finished else { return }
        let link = CADisplayLink(target: HelmLaunchLinkProxy(self), selector: #selector(HelmLaunchLinkProxy.step(_:)))
        link.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
        link.add(to: .main, forMode: .common)
        self.link = link
        Self.log("turn start")
    }

    fileprivate func step(_ link: CADisplayLink) {
        // The frame this callback draws is shown at targetTimestamp: everything is computed for that moment.
        let now = link.targetTimestamp
        if !turnDone {
            if turnStart == nil {
                turnStart = now
                lastTime = now
            }
            let start = turnStart ?? now
            let elapsed = now - start
            let angle = HelmLaunchMath.turnAngle(elapsed)
            setWheel(degrees: angle)
            for spoke in HelmLaunchMath.crossings(from: lastAngle, to: angle, fired: fired) {
                fired = spoke
                ticks?.tick(spoke)
                let crossed = HelmLaunchMath.crossingTime(
                    of: Double(spoke) * HelmLaunchMath.spokeStep,
                    before: (lastTime - start, lastAngle),
                    after: (elapsed, angle)
                )
                let rate = 1 / max(0.001, link.targetTimestamp - link.timestamp)
                Self.log(String(format: "tick %d frame %.4f crossing %.4f fps %.0f", spoke, elapsed, crossed, rate))
            }
            lastAngle = angle
            lastTime = now
            if elapsed >= HelmLaunchMath.turnDuration {
                turnDone = true
                Self.log("turn done")
                ticks?.stop()
                tryHandoff()
            }
        }
        if let start = glideStart {
            glide(at: now - start)
        }
        if turnDone && glideStart == nil {
            link.isPaused = true
        }
    }

    private func setWheel(degrees: Double) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        wheel.transform = CGAffineTransform(rotationAngle: CGFloat(degrees * .pi / 180))
        CATransaction.commit()
    }

    // MARK: The page's side (HelmLaunchPlugin)

    /// The page's mark, in CSS px: kept as the glide's target, and snapshotted (the page shows it under the overlay).
    func prepare(css: CGRect, done: @escaping (Bool) -> Void) {
        guard !finished, !running, let webView = webView, css.width > 2, css.height > 2 else {
            done(false)
            return
        }
        let scroll = webView.scrollView
        let inset = CGPoint(x: scroll.adjustedContentInset.left, y: scroll.adjustedContentInset.top)
        let inWeb = HelmLaunchMath.webViewRect(css: css, inset: inset, zoom: scroll.zoomScale)
        let origin = webView.convert(CGPoint.zero, to: view)
        let rect = HelmLaunchMath.overlayRect(css: css, webViewOrigin: origin, inset: inset, zoom: scroll.zoomScale)
        Self.log("prepare asked")
        // The page's own mark, rendered from its component (scripts/ios/launch-web-mark.mjs), at the page's rect with
        // the page's drop-shadow: the glide's last 120 ms crossfade into it, then the page shows its own on top.
        // (Not a WKWebView snapshot: at launch that can come back before WebKit has painted the art, blank.)
        guard let image = UIImage(named: "LaunchWebMark") else {
            done(false)
            return
        }
        let replica = UIImageView(image: image)
        replica.frame = rect
        replica.alpha = 0
        replica.layer.shadowColor = UIColor(red: 10 / 255, green: 51 / 255, blue: 31 / 255, alpha: 1).cgColor
        replica.layer.shadowOpacity = 0.4
        replica.layer.shadowOffset = CGSize(width: 0, height: 1)
        replica.layer.shadowRadius = 1
        view.addSubview(replica)
        self.replica = replica
        targetRect = rect
        let note = String(
            format: "prepared css %.1f,%.1f %.1fx%.1f -> overlay %.1f,%.1f (web view %.1f,%.1f)",
            css.minX, css.minY, css.width, css.height, rect.minX, rect.minY, inWeb.minX, inWeb.minY)
        Self.log(note)
        done(true)
    }

    /// The page has painted: hand off now if the hold is over, else when it is. `mark` asks for the glide.
    func handoff(mark: Bool, reply: @escaping (Mode) -> Void) {
        guard !finished, !running, pending == nil else {
            reply(.fallback)
            return
        }
        pending = (mark, reply)
        Self.log("handoff asked (mark \(mark))")
        tryHandoff()
    }

    /// The page shows its own mark (under the replica): the overlay can go.
    func finish() {
        guard !finished else { return }
        Self.log("page mark shown")
        // Only a finished glide waits for the page; a fade (Reduce Motion, no mark, the ceiling) runs its full 250 ms
        // and removes the overlay itself.
        guard !fading else { return }
        remove()
    }

    /// The page will not say anything (the bundled offline page): fade once the hold is over.
    func fallback() {
        guard pending == nil, !finished else { return }
        pending = (false, { _ in })
        tryHandoff()
    }

    private func tryHandoff() {
        guard let request = pending, turnDone, !running, !finished else { return }
        let wait = HelmLaunchMath.minimumHold - Self.sinceLaunch()
        if wait > 0 {
            DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in self?.tryHandoff() }
            return
        }
        running = true
        view.isUserInteractionEnabled = false
        if request.mark, !reduceMotion, targetRect != nil, replica != nil {
            startGlide()
        } else {
            request.reply(.fade)
            pending = nil
            fadeAway()
        }
    }

    // MARK: The glide

    private func startGlide() {
        guard let rect = targetRect else { return }
        Self.log("glide start")
        glideFrom = mark.convert(Self.wheelCentre, to: view)
        glideScale = HelmLaunchMath.glideScale(markWidth: rect.width)
        // The hills sink and fade; the ivory clears from 100 ms on an ease-in over 200 ms. Half-clear ivory over the
        // dark course reads as a milky haze, so it holds, then goes quickly through the middle.
        UIView.animate(withDuration: 0.3, delay: 0, options: [.curveEaseIn, .allowUserInteraction]) {
            self.hills.transform = CGAffineTransform(translationX: 0, y: 40)
            self.hills.alpha = 0
        }
        UIView.animate(withDuration: 0.2, delay: 0.1, options: [.curveEaseIn, .allowUserInteraction]) {
            self.ivory.alpha = 0
        }
        if link == nil {
            let link = CADisplayLink(
                target: HelmLaunchLinkProxy(self), selector: #selector(HelmLaunchLinkProxy.step(_:)))
            link.preferredFrameRateRange = CAFrameRateRange(minimum: 80, maximum: 120, preferred: 120)
            link.add(to: .main, forMode: .common)
            self.link = link
        }
        link?.isPaused = false
        glideStart = CACurrentMediaTime()
    }

    private func glide(at elapsed: Double) {
        guard let rect = targetRect else { return }
        let progress = HelmLaunchMath.glideProgress(elapsed)
        let target = CGPoint(x: rect.midX, y: rect.midY)
        let centre = HelmLaunchMath.arcPoint(from: glideFrom, to: target, progress: progress)
        let scale = 1 + (glideScale - 1) * CGFloat(progress)
        let fade = CGFloat(HelmLaunchMath.crossfade(elapsed))
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        // The mark's transform is about its own centre; place the wheel's centre on the arc.
        let markCentre = CGPoint(x: mark.bounds.midX, y: mark.bounds.midY)
        let laidOut = mark.center
        let offset = CGPoint(
            x: (Self.wheelCentre.x - markCentre.x) * scale, y: (Self.wheelCentre.y - markCentre.y) * scale)
        mark.transform = CGAffineTransform(
            a: scale, b: 0, c: 0, d: scale,
            tx: centre.x - laidOut.x - offset.x, ty: centre.y - laidOut.y - offset.y)
        let degrees = HelmLaunchMath.turnDegrees + HelmLaunchMath.glideExtraDegrees * progress
        wheel.transform = CGAffineTransform(rotationAngle: CGFloat(degrees * .pi / 180))
        mark.alpha = 1 - fade
        if let replica = replica {
            let shrink = scale / glideScale
            replica.transform = CGAffineTransform(
                a: shrink, b: 0, c: 0, d: shrink, tx: centre.x - target.x, ty: centre.y - target.y)
            replica.alpha = fade
        }
        CATransaction.commit()
        if elapsed >= HelmLaunchMath.glideDuration {
            glideStart = nil
            link?.invalidate()
            link = nil
            Self.log("glide done")
            let reply = pending?.reply
            pending = nil
            reply?(.glide)
            // The page shows its mark and says so; if it does not within half a second, go anyway.
            finishTimer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: false) { [weak self] _ in
                Self.log("finish timeout")
                self?.remove()
            }
        }
    }

    // MARK: Endings

    private func fadeAway() {
        fading = true
        Self.log("fade")
        UIView.animate(withDuration: HelmLaunchMath.fadeDuration, delay: 0, options: [.curveEaseInOut]) {
            self.view.alpha = 0
        } completion: { _ in
            self.remove()
        }
    }

    /// The ceiling or a failure: answer anything waiting, then fade.
    private func end(_ mode: Mode) {
        guard !finished else { return }
        let reply = pending?.reply
        pending = nil
        reply?(mode)
        glideStart = nil
        running = true
        view.isUserInteractionEnabled = false
        fadeAway()
    }

    private func remove() {
        guard !finished else { return }
        finished = true
        link?.invalidate()
        link = nil
        finishTimer?.invalidate()
        ceilingTimer?.invalidate()
        ticks?.stop()
        if let observer = backgroundObserver { NotificationCenter.default.removeObserver(observer) }
        let reply = pending?.reply
        pending = nil
        reply?(.fallback)
        view.removeFromSuperview()
        Self.log("overlay gone")
        onGone?()
    }
}

/// CADisplayLink holds its target strongly; this keeps it from holding the overlay.
private final class HelmLaunchLinkProxy: NSObject {
    private weak var overlay: HelmLaunchOverlay?
    init(_ overlay: HelmLaunchOverlay) { self.overlay = overlay }
    @objc func step(_ link: CADisplayLink) {
        guard let overlay = overlay else {
            link.invalidate()
            return
        }
        overlay.step(link)
    }
}

/// The page's side of the launch hand-off (src/lib/native/helm-launch.ts):
///   prepare({ rect })          the lockup mark's rect in CSS px; resolves { active, captured } once it is snapshotted
///   handoff({ mark, haptics }) the page has painted; resolves { active, mode } when the page should show its mark:
///                              'glide' at the end of the glide (under the overlay's replica), 'fade' as the fade
///                              starts,
///                              'fallback' if the overlay gave up (the ceiling)
///   finish()                   the page shows its mark; the overlay goes
/// Every call resolves { active: false } when there is no overlay (a warm start, or it is already gone).
@objc(HelmLaunchPlugin)
public class HelmLaunchPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HelmLaunchPlugin"
    public let jsName = "HelmLaunch"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "handoff", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise),
    ]

    private var overlay: HelmLaunchOverlay? {
        guard let host = bridge?.viewController as? GolfBridgeViewController,
            let overlay = host.launchOverlay, !overlay.finished
        else { return nil }
        return overlay
    }

    @objc func prepare(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let overlay = self.overlay else {
                call.resolve(["active": false, "captured": false])
                return
            }
            let rect = call.getObject("rect") ?? [:]
            let num = { (key: String) -> CGFloat in CGFloat((rect[key] as? NSNumber)?.doubleValue ?? 0) }
            let css = CGRect(x: num("x"), y: num("y"), width: num("width"), height: num("height"))
            overlay.prepare(css: css) { captured in
                call.resolve(["active": true, "captured": captured])
            }
        }
    }

    @objc func handoff(_ call: CAPPluginCall) {
        if let haptics = call.getBool("haptics") { HelmLaunchTicks.remember(enabled: haptics) }
        DispatchQueue.main.async {
            guard let overlay = self.overlay else {
                call.resolve(["active": false, "mode": "none"])
                return
            }
            overlay.handoff(mark: call.getBool("mark") ?? false) { mode in
                call.resolve(["active": true, "mode": mode.rawValue])
            }
        }
    }

    @objc func finish(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.overlay?.finish()
            call.resolve()
        }
    }
}
