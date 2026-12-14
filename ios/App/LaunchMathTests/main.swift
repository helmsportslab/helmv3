// Unit tests for HelmLaunchMath (ios/App/App/CapacitorView.swift, between BEGIN/END HelmLaunchMath). Not part of the
// app target: scripts/ios/launch-math-test.mjs compiles that block with this file for the Mac and runs it; exit 1 on a
// failure. The app target cannot gain a test target without editing project.pbxproj, which is never edited by hand.
import CoreGraphics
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

func near(_ lhs: Double, _ rhs: Double, _ tolerance: Double) -> Bool { abs(lhs - rhs) <= tolerance }

// The turn: starts at 0, ends at exactly 135, overshoots 2 to 3 degrees, settles within 0.1 degree by 0.9 s.
check(HelmLaunchMath.turnAngle(0) == 0, "turn starts at 0")
check(HelmLaunchMath.turnAngle(HelmLaunchMath.turnDuration) == 135, "turn ends at 135")
var peak = 0.0
var settledBy = 0.0
var sample = 0.0
while sample < HelmLaunchMath.turnDuration {
    let angle = HelmLaunchMath.turnAngle(sample)
    peak = max(peak, angle)
    if abs(angle - 135) > 0.1 { settledBy = sample }
    sample += 0.0005
}
check(peak - 135 >= 2 && peak - 135 <= 3, "overshoot 2-3 degrees (got \(peak - 135))")
check(settledBy < 0.9, "settled within 0.1 degree before 0.9 s (got \(settledBy))")
check(abs(HelmLaunchMath.turnAngle(0.8999) - 135) < 0.1, "no visible snap at the end")
// Ease-out: the first 100 ms covers more than a third of the turn.
check(HelmLaunchMath.turnAngle(0.1) > 45, "eases out (fast start)")

// Crossings: each spoke once, in order, on its first crossing; none for a backwards step or the settle.
check(HelmLaunchMath.crossings(from: 0, to: 44.9, fired: 0).isEmpty, "no tick before 45")
check(HelmLaunchMath.crossings(from: 44.9, to: 45, fired: 0) == [1], "tick exactly at 45")
check(HelmLaunchMath.crossings(from: 30, to: 100, fired: 0) == [1, 2], "a long frame fires both spokes it passed")
check(HelmLaunchMath.crossings(from: 30, to: 100, fired: 1) == [2], "a fired spoke does not fire again")
check(HelmLaunchMath.crossings(from: 137, to: 134, fired: 3).isEmpty, "the settle back does not fire")
check(HelmLaunchMath.crossings(from: 134, to: 136, fired: 3).isEmpty, "the third fires once only")
check(HelmLaunchMath.crossings(from: 0, to: 400, fired: 0) == [1, 2, 3], "never more than three ticks")

// Simulated frames at 120 Hz and at 60 Hz under load: ticks land within a frame of the true crossing, three exactly.
for (rate, label) in [(1.0 / 120, "120 Hz"), (1.0 / 60, "60 Hz"), (1.0 / 24, "24 Hz (heavy load)")] {
    var fired = 0
    var last = 0.0
    var lastTime = 0.0
    var ticks: [(Int, Double, Double)] = []
    var time = rate
    while time <= HelmLaunchMath.turnDuration + rate {
        let angle = HelmLaunchMath.turnAngle(time)
        for spoke in HelmLaunchMath.crossings(from: last, to: angle, fired: fired) {
            fired = spoke
            let crossed = HelmLaunchMath.crossingTime(
                of: Double(spoke) * 45, before: (lastTime, last), after: (time, angle))
            ticks.append((spoke, time, crossed))
        }
        last = angle
        lastTime = time
        time += rate
    }
    check(ticks.map { $0.0 } == [1, 2, 3], "\(label): three ticks in order")
    for tick in ticks {
        // The true crossing, by bisection on the curve.
        var low = 0.0
        var high = HelmLaunchMath.turnDuration
        for _ in 0..<60 {
            let mid = (low + high) / 2
            if HelmLaunchMath.turnAngle(mid) < Double(tick.0) * 45 { low = mid } else { high = mid }
        }
        check(tick.1 >= high && tick.1 - high <= rate + 1e-9, "\(label): tick \(tick.0) fires on the frame showing it")
        check(abs(tick.2 - high) <= rate, "\(label): interpolated crossing within a frame")
    }
}

// The glide: 0 to exactly 1, monotonic, nearly there before the crossfade ends, no step at the end.
check(HelmLaunchMath.glideProgress(0) == 0, "glide starts at 0")
check(HelmLaunchMath.glideProgress(HelmLaunchMath.glideDuration) == 1, "glide ends at exactly 1")
var previous = 0.0
var monotonic = true
var step = 0.0
while step <= HelmLaunchMath.glideDuration {
    let value = HelmLaunchMath.glideProgress(step)
    if value < previous { monotonic = false }
    previous = value
    step += 0.001
}
check(monotonic, "glide never goes back (critically damped)")
check(1 - HelmLaunchMath.glideProgress(HelmLaunchMath.glideDuration - 1.0 / 120) < 0.002, "last frame step under 0.2%")
check(HelmLaunchMath.crossfade(0.3) == 0 && HelmLaunchMath.crossfade(0.55) == 1, "crossfade in the last 120 ms")
check(near(HelmLaunchMath.crossfade(0.49), 0.5, 0.01), "crossfade halfway at 490 ms")

// The arc: ends where asked, bows toward the top of the screen.
let from = CGPoint(x: 201, y: 373)
let destination = CGPoint(x: 52, y: 326)
check(HelmLaunchMath.arcPoint(from: from, to: destination, progress: 0) == from, "arc starts at the start")
let end = HelmLaunchMath.arcPoint(from: from, to: destination, progress: 1)
check(near(Double(end.x), 52, 1e-9) && near(Double(end.y), 326, 1e-9), "arc ends at the target")
let middle = HelmLaunchMath.arcPoint(from: from, to: destination, progress: 0.5)
check(middle.y < (from.y + destination.y) / 2, "arc bows upward")

// Rect conversion: CSS px are points at zoom 1; the inset and the web view's origin add; zoom scales.
let css = CGRect(x: 24, y: 300, width: 28, height: 28)
check(HelmLaunchMath.overlayRect(css: css, webViewOrigin: .zero, inset: .zero, zoom: 1) == css, "identity at rest")
check(HelmLaunchMath.overlayRect(css: css, webViewOrigin: CGPoint(x: 0, y: 20), inset: CGPoint(x: 0, y: 47), zoom: 1)
      == CGRect(x: 24, y: 367, width: 28, height: 28), "origin and inset add")
check(HelmLaunchMath.overlayRect(css: css, webViewOrigin: .zero, inset: .zero, zoom: 2)
      == CGRect(x: 48, y: 600, width: 56, height: 56), "page zoom scales")
check(near(Double(HelmLaunchMath.glideScale(markWidth: 28)), 28.0 * 115 / 116 / 120, 1e-12), "glide scale")

print("launch math: \(passes) passed, \(failures) failed")
exit(failures == 0 ? 0 : 1)
