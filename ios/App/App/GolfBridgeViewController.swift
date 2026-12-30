// swiftlint:disable file_length
// One file on purpose: project.pbxproj is never edited by hand, so the glass and appearance owners stay here.
import Capacitor
import UIKit
import WebKit

/// Custom CAPBridgeViewController that monitors web navigation.
/// If the user navigates away from /golf/ (e.g. back to the landing page),
/// it calls `onNavigateAway`, which loads GolfHelm's sign-in (CapacitorView).
class GolfBridgeViewController: CAPBridgeViewController {

    /// Called when the user navigates away from the golf section
    var onNavigateAway: (() -> Void)?

    /// The cold launch's overlay (CapacitorView.swift, HelmLaunchOverlay): made in viewDidLoad, before the first frame,
    /// so the system's launch screen hands over to an identical picture; nil once it has handed off to the page.
    private(set) var launchOverlay: HelmLaunchOverlay?

    /// Dark glyphs while the ivory launch is up, in dark mode too (its light glyphs vanish on ivory); then the page's.
    override var preferredStatusBarStyle: UIStatusBarStyle {
        launchOverlay == nil ? super.preferredStatusBarStyle : .darkContent
    }

    private var urlObservation: NSKeyValueObservation?
    private var loadingObservation: NSKeyValueObservation?

    /// Edge swipe-back (MOT-13, RE-D1) is off while a round is tracked (a stray swipe must not leave the scorecard
    /// mid-hole), while the page reports an open sheet or dialog (`helmNav`, NativeSwipeBackBridge.tsx), and while a
    /// Clubhouse pushed screen runs its own edge swipe (`{ webSwipe }`, edge-swipe.ts claimWebSwipe). Every main-frame
    /// load drops that claim and asks again, so a stale claim cannot leave a page with no back gesture. The page reads
    /// the result as `window.__helmNativeSwipe` (docs/clubhouse/phone/shell-gestures.md).
    private var onTrackingRoute = false
    private var overlayOpen = false
    private var webHandlesSwipe = false
    private var installedSwipeFlag: Bool?
    private static let navMessageName = "helmNav"
    private static let swipeFlagMarker = "/* helm:nativeSwipe */"
    /// C4: iOS Reduce Transparency, mirrored onto the page as `html[data-reduce-transparency]` so Clubhouse turns its
    /// glass solid (src/clubhouse/styles/tokens.css). WebKit has no `prefers-reduced-transparency`, so the app says it.
    private static let reduceTransparencyMarker = "/* helm:reduceTransparency */"
    private var installedReduceTransparency: Bool?
    private var reduceTransparencyObserver: NSObjectProtocol?
    /// NA-9: iOS Bold Text, mirrored the same way as `html[data-bold-text]`, so Clubhouse steps its text weights up
    /// (src/clubhouse/styles/tokens.css). WebKit exposes no Bold Text signal to the page.
    private static let boldTextMarker = "/* helm:boldText */"
    private var installedBoldText: Bool?
    private var boldTextObserver: NSObjectProtocol?

    /// UserDefaults key holding the CFBundleVersion that last cleared the web cache.
    private static let cacheClearedBuildKey = "HelmWebCacheClearedForBuild"

    /// The native canvas: the launch screen, this view, the web view and its overscroll, before and around the page.
    /// It is the AppCanvas colour asset (light and dark), which LaunchScreen.storyboard also uses, so the launch
    /// screen, native view and web view are one colour in both appearances. Which palette it holds (Fairway's
    /// `--fw-color-canvas` or Clubhouse's phone `--ch-bg-page`) is one switch, config/native-canvas.json, written by
    /// scripts/native-canvas.mjs (A15); src/test/static/canvas-color-sync.test.ts pins it. The system background is
    /// only a fallback in case the asset is missing.
    static let canvasColor: UIColor = UIColor(named: "AppCanvas") ?? .systemBackground

    /// App-local Capacitor plugins register here (the documented hook for
    /// plugins that live in the app target rather than a package — CapApp-SPM's
    /// manifest is CLI-managed, so it cannot host first-party targets).
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HelmHapticsPlugin())
        bridge?.registerPluginInstance(HelmAppearancePlugin())
        bridge?.registerPluginInstance(HelmOpenRoundPlugin())
        bridge?.registerPluginInstance(HelmLaunchPlugin())

        // Native edge-swipe back/forward through the web history, like any
        // iOS navigation stack (Capacitor leaves this WKWebView default off).
        webView?.configuration.userContentController.add(
            HelmNavMessageHandler(owner: self), name: Self.navMessageName)
        installGlass()
        applySwipeBack()
        applyReduceTransparency()
        reduceTransparencyObserver = NotificationCenter.default.addObserver(
            forName: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.applyReduceTransparency() }
        applyBoldText()
        boldTextObserver = NotificationCenter.default.addObserver(
            forName: UIAccessibility.boldTextStatusDidChangeNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.applyBoldText() }
    }

    /// The handler's presence is the page's `liquidGlassV1` capability, so older systems keep the page's own glass.
    private func installGlass() {
        guard #available(iOS 26.0, *), let webView = webView else { return }
        webView.configuration.userContentController.add(
            HelmGlassMessageHandler(webView: webView), name: HelmGlassMessageHandler.name)
    }

    /// Tells the page now, and installs the value for the next page load (a document-start script).
    private func applyReduceTransparency() {
        let enabled = UIAccessibility.isReduceTransparencyEnabled
        webView?.evaluateJavaScript(Self.reduceTransparencySource(enabled), completionHandler: nil)
        guard installedReduceTransparency != enabled else { return }
        replaceUserScript(marker: Self.reduceTransparencyMarker, source: Self.reduceTransparencySource(enabled))
        installedReduceTransparency = enabled
    }

    private static func reduceTransparencySource(_ enabled: Bool) -> String {
        let set =
            enabled ? "setAttribute('data-reduce-transparency', '')" : "removeAttribute('data-reduce-transparency')"
        return "\(reduceTransparencyMarker) document.documentElement && document.documentElement.\(set);"
    }

    /// NA-9: as applyReduceTransparency, for Bold Text.
    private func applyBoldText() {
        let enabled = UIAccessibility.isBoldTextEnabled
        webView?.evaluateJavaScript(Self.boldTextSource(enabled), completionHandler: nil)
        guard installedBoldText != enabled else { return }
        replaceUserScript(marker: Self.boldTextMarker, source: Self.boldTextSource(enabled))
        installedBoldText = enabled
    }

    private static func boldTextSource(_ enabled: Bool) -> String {
        let set = enabled ? "setAttribute('data-bold-text', '')" : "removeAttribute('data-bold-text')"
        return "\(boldTextMarker) document.documentElement && document.documentElement.\(set);"
    }

    fileprivate func setOverlayOpen(_ open: Bool) {
        overlayOpen = open
        applySwipeBack()
    }

    fileprivate func setWebHandlesSwipe(_ handles: Bool) {
        webHandlesSwipe = handles
        applySwipeBack()
    }

    private func applySwipeBack() {
        let nativeSwipe = !(onTrackingRoute || overlayOpen || webHandlesSwipe)
        webView?.allowsBackForwardNavigationGestures = nativeSwipe
        // Tell the page now, and install the value for the next page load.
        webView?.evaluateJavaScript("window.__helmNativeSwipe = \(nativeSwipe);", completionHandler: nil)
        installSwipeFlagScript(nativeSwipe)
    }

    /// Replaces the document-start script that sets `window.__helmNativeSwipe`.
    /// WKUserContentController cannot remove one script, so every script but
    /// ours (Capacitor's bridge, the viewport fix) is put back in order.
    private func installSwipeFlagScript(_ nativeSwipe: Bool) {
        guard installedSwipeFlag != nativeSwipe, webView != nil else { return }
        let source = "\(Self.swipeFlagMarker) window.__helmNativeSwipe = \(nativeSwipe);"
        replaceUserScript(marker: Self.swipeFlagMarker, source: source)
        installedSwipeFlag = nativeSwipe
    }

    /// Replaces the document-start script that starts with `marker`. WKUserContentController cannot remove one
    /// script, so every other script (Capacitor's bridge, the viewport fix, the other flag) is put back in order.
    private func replaceUserScript(marker: String, source: String) {
        guard let controller = webView?.configuration.userContentController else { return }
        let kept = controller.userScripts.filter { !$0.source.hasPrefix(marker) }
        controller.removeAllUserScripts()
        for script in kept {
            controller.addUserScript(script)
        }
        controller.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    /// Round entry: new round and continue round (FairwayDashboardShell
    /// renders both without chrome for the same reason).
    private static func isTrackingRoute(_ url: String) -> Bool {
        url.contains("/golf/dashboard/rounds/new") || url.contains("/golf/dashboard/rounds/continue")
    }

    /// A page the app ships (capacitor:// or file:// origin, or localhost), such as offline.html.
    static func isBundledPage(_ url: String) -> Bool {
        guard let parsed = URL(string: url) else { return false }
        if parsed.scheme == "capacitor" || parsed.scheme == "file" { return true }
        return parsed.host == "localhost" && parsed.path.hasSuffix("offline.html")
    }

    /// Clears the WKWebView HTTP cache once per installed build instead of on
    /// every launch. Next.js `/_next/static` assets are content-hashed and the
    /// HTML is served no-cache, so a warm cache never serves a stale deploy;
    /// wiping it every launch only forced a full JS/CSS re-download on each
    /// cold start. A new CFBundleVersion still starts from a clean cache.
    private func clearWebCacheIfBuildChanged() {
        let defaults = UserDefaults.standard
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""
        guard defaults.string(forKey: Self.cacheClearedBuildKey) != build else { return }

        let dataTypes: Set<String> = [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache]
        WKWebsiteDataStore.default().removeData(ofTypes: dataTypes, modifiedSince: .distantPast) {
            // Recorded only after the clear finishes, so a launch killed
            // mid-clear retries on the next launch.
            defaults.set(build, forKey: Self.cacheClearedBuildKey)
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()

        clearWebCacheIfBuildChanged()

        if let webView = webView {
            fillScreen(with: webView)
            addViewportFit(to: webView)
        }

        // The launch overlay, over the web view, before the first frame (a cold launch only: this runs once).
        let overlay = HelmLaunchOverlay(in: view, above: webView)
        overlay.onGone = { [weak self] in
            self?.launchOverlay = nil
            self?.setNeedsStatusBarAppearanceUpdate()
        }
        launchOverlay = overlay
        setNeedsStatusBarAppearanceUpdate()

        observeLoading()
        observeURL()

        #if DEBUG
            enableWebInspector()
            applyUITestLaunchValues()
        #endif
    }

    private func fillScreen(with webView: WKWebView) {
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        // Remove Capacitor's default constraints
        for constraint in view.constraints {
            if constraint.firstItem === webView || constraint.secondItem === webView {
                view.removeConstraint(constraint)
            }
        }

        // Edge-to-edge so backgrounds (sidebar, modals) fill the whole screen
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])

        // Same canvas as the launch screen and the page, light and dark,
        // so a cold start has no colour step (and no flash in dark mode).
        let canvas = Self.canvasColor
        view.backgroundColor = canvas
        webView.isOpaque = false
        webView.backgroundColor = canvas
        webView.scrollView.backgroundColor = canvas

        // iOS 26 draws a scroll edge effect under the status bar: a blur, and with Reduce Transparency on, an opaque
        // fill in the canvas colour that covered the page's green bar and left the clock white on linen. The page
        // paints its own bar under the status bar, so the effect is off.
        if #available(iOS 26.0, *) {
            webView.scrollView.topEdgeEffect.isHidden = true
        }
    }

    private func addViewportFit(to webView: WKWebView) {
        // Inject viewport-fit=cover as a safety net if the HTML is missing it. We intentionally do NOT inject
        // body-level safe-area padding: the web code handles env(safe-area-inset-*) per component (page header,
        // bottom nav, sidebar). Body padding here doubled the top padding and pushed content ~120px below the
        // Dynamic Island on notched iPhones.
        let script = """
            (function() {
                var meta = document.querySelector('meta[name="viewport"]');
                if (meta) {
                    var content = meta.getAttribute('content') || '';
                    if (content.indexOf('viewport-fit') === -1) {
                        meta.setAttribute('content', content + ', viewport-fit=cover');
                    }
                } else {
                    meta = document.createElement('meta');
                    meta.name = 'viewport';
                    meta.content = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
                    document.head.appendChild(meta);
                }
            })();
            """
        let userScript = WKUserScript(source: script, injectionTime: .atDocumentEnd, forMainFrameOnly: false)
        webView.configuration.userContentController.addUserScript(userScript)
    }

    private func observeLoading() {
        // A main-frame load starting or finishing drops the page's swipe claim
        // (the native swipe comes back on). When it finishes, the new page is
        // asked to claim again if a pushed screen is up.
        loadingObservation = webView?.observe(\.isLoading, options: [.new]) { [weak self] webView, _ in
            guard let self = self else { return }
            if self.webHandlesSwipe {
                self.setWebHandlesSwipe(false)
            }
            if !webView.isLoading {
                webView.evaluateJavaScript(
                    "if (typeof window.__helmWebSwipeResync === 'function') { window.__helmWebSwipeResync(); }",
                    completionHandler: nil)
            }
        }
    }

    private func observeURL() {
        // Observe the web view's URL to detect navigation away from /golf/
        urlObservation = webView?.observe(\.url, options: [.new]) { [weak self] _, change in
            guard let url = change.newValue??.absoluteString else { return }
            self?.webViewDidMove(to: url)
        }
    }

    private func webViewDidMove(to url: String) {
        // Clubhouse renders only under /golf/: anywhere else the page cannot
        // hold the swipe, so the native one comes back.
        if !url.contains("/golf/") && webHandlesSwipe == true {
            setWebHandlesSwipe(false)
        }

        // pushState navigations update `url` too, so this follows the SPA.
        let tracking = Self.isTrackingRoute(url)
        if tracking != onTrackingRoute {
            onTrackingRoute = tracking
            applySwipeBack()
        }

        // If the URL is NOT a /golf/ page (e.g. landing page "/", "/products", etc.)
        // then go back to sign-in (onNavigateAway)
        let isGolfPage = url.contains("/golf/")
        let isAboutPage = url.contains("/about") || url.contains("/privacy") || url.contains("/terms")

        // The bundled offline page (capacitor.config errorPath, served from the app's own
        // origin) is not "leaving golf". Treating it as such reloaded the online sign-in,
        // which failed offline and landed back here: a reload loop on an offline cold start.
        // offline.html retries on its own when the connection returns.
        if Self.isBundledPage(url) {
            // The offline page never talks to the launch overlay: it fades once the hold is over.
            launchOverlay?.fallback()
            return
        }

        if !isGolfPage && !isAboutPage && !url.isEmpty {
            // Small delay to let the navigation settle, then go back to native
            DispatchQueue.main.async { [weak self] in
                self?.onNavigateAway?()
            }
        }
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        view.window?.backgroundColor = UIColor(named: "LaunchIvory") ?? Self.canvasColor  // the default is black
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        launchOverlay?.didAppear()
    }

    deinit {
        if let observer = reduceTransparencyObserver { NotificationCenter.default.removeObserver(observer) }
        if let observer = boldTextObserver { NotificationCenter.default.removeObserver(observer) }
        urlObservation?.invalidate()
        loadingObservation?.invalidate()
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: Self.navMessageName)
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: "helmGlass")
    }
}

/// Receives `{ overlayOpen: Bool }` and `{ webSwipe: Bool }` from the page.
/// Holds the controller weakly: WKUserContentController retains its handlers,
/// so a strong reference would keep the controller alive forever.
private final class HelmNavMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var owner: GolfBridgeViewController?

    init(owner: GolfBridgeViewController) {
        self.owner = owner
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        if let open = body["overlayOpen"] as? Bool {
            owner?.setOverlayOpen(open)
        }
        if let handles = body["webSwipe"] as? Bool {
            owner?.setWebHandlesSwipe(handles)
        }
    }
}

/// Apple's Liquid Glass inside the page (src/lib/native/helm-glass.ts). WebKit backs every scrolling element with a
/// native UIScrollView; the page puts an empty one under a control's words and names it by its content height. A
/// UIGlassEffect view goes in that scroll view, so the page's words and keys still draw above the glass. Only public
/// UIKit is used. If WebKit ever stops doing this the layer is not found, the page is never told `on`, and its own
/// CSS glass stays.
@available(iOS 26.0, *)
private final class HelmGlassMessageHandler: NSObject, WKScriptMessageHandler {
    static let name = "helmGlass"
    /// The layer reaches this process a frame or more after the message does.
    private static let attempts = 40
    private static let attemptGap: TimeInterval = 0.05

    private struct Slot {
        let height: CGFloat
        let size: CGSize
        let radius: CGFloat
        let dark: Bool
    }

    private weak var webView: WKWebView?
    private var slots: [Int: Slot] = [:]
    private var panes: [Int: HelmGlassPane] = [:]

    init(webView: WKWebView) {
        self.webView = webView
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let id = body["id"] as? Int
        else { return }
        guard body["on"] as? Bool == true, let height = body["h"] as? Double, let radius = body["r"] as? Double,
            let box = body["box"] as? [Double], box.count == 2
        else {
            slots[id] = nil
            panes.removeValue(forKey: id)?.retire()
            return
        }
        slots[id] = Slot(
            height: height, size: CGSize(width: box[0], height: box[1]), radius: radius,
            dark: body["dark"] as? Bool ?? false)
        place(id, attemptsLeft: Self.attempts)
    }

    private func place(_ id: Int, attemptsLeft: Int) {
        guard let slot = slots[id], let webView = webView else { return }
        guard let host = Self.layer(in: webView.scrollView, height: slot.height) else {
            guard attemptsLeft > 0 else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.attemptGap) { [weak self] in
                self?.place(id, attemptsLeft: attemptsLeft - 1)
            }
            return
        }
        let pane = panes[id] ?? HelmGlassPane()
        panes[id] = pane
        pane.onShown = { [weak self] shown in self?.tell(id, shown: shown) }
        // The page says its size: WebKit resizes the layer without telling the views inside it.
        pane.frame = CGRect(origin: .zero, size: slot.size)
        pane.apply(radius: slot.radius, dark: slot.dark)
        host.isScrollEnabled = false
        host.showsVerticalScrollIndicator = false
        host.showsHorizontalScrollIndicator = false
        if pane.superview === host {
            tell(id, shown: pane.window != nil)
        } else {
            host.addSubview(pane)
        }
    }

    private func tell(_ id: Int, shown: Bool) {
        let source = "window.dispatchEvent(new CustomEvent('helm:glass', { detail: { id: \(id), on: \(shown) } }));"
        webView?.evaluateJavaScript(source, completionHandler: nil)
        // WebKit rebuilt the layer: find the new one.
        if !shown, panes[id]?.superview == nil {
            DispatchQueue.main.async { [weak self] in self?.place(id, attemptsLeft: Self.attempts) }
        }
    }

    private static func layer(in view: UIView, height: CGFloat) -> UIScrollView? {
        for child in view.subviews {
            if let scroll = child as? UIScrollView, abs(scroll.contentSize.height - height) < 0.5 { return scroll }
            if let found = layer(in: child, height: height) { return found }
        }
        return nil
    }
}

/// One pane of Apple's glass. It never takes touches: the page's keys above it do.
@available(iOS 26.0, *)
private final class HelmGlassPane: UIView {
    var onShown: ((Bool) -> Void)?
    private let glass = UIVisualEffectView(effect: UIGlassEffect(style: .regular))

    init() {
        super.init(frame: .zero)
        isUserInteractionEnabled = false
        glass.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        addSubview(glass)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    func apply(radius: CGFloat, dark: Bool) {
        glass.cornerConfiguration = .corners(radius: .fixed(radius))
        overrideUserInterfaceStyle = dark ? .dark : .light
    }

    func retire() {
        onShown = nil
        removeFromSuperview()
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        onShown?(window != nil)
    }
}

/// MOT-14: the web layer's theme choice, applied to the window so the dynamic `canvasColor` (web view, scroll view
/// and root view backgrounds, which the rubber-band bounce exposes) and the status bar resolve against the APP's
/// light/dark choice rather than only the system's. "system" clears the override. Lives in this file so the Xcode
/// target needs no new file reference. Web bridge: src/lib/native/helm-appearance.ts.
@objc(HelmAppearancePlugin)
public class HelmAppearancePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HelmAppearancePlugin"
    public let jsName = "HelmAppearance"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setStyle", returnType: CAPPluginReturnPromise)
    ]

    @objc func setStyle(_ call: CAPPluginCall) {
        let style: UIUserInterfaceStyle
        switch call.getString("style") {
        case "dark": style = .dark
        case "light": style = .light
        default: style = .unspecified
        }
        DispatchQueue.main.async { [weak self] in
            guard let window = self?.bridge?.viewController?.view.window else {
                call.resolve()
                return
            }
            window.overrideUserInterfaceStyle = style
            call.resolve()
        }
    }
}

/// APP-C04: which round and hole were open, so the bundled offline page (public/offline.html) can say the round is saved
/// and go back to it. That page loads from the app's own local address and can't read the site's storage; this is the
/// one place both can reach. Kept in UserDefaults on this phone only: a round id, a course name and a hole number, no
/// scores. Read as nothing after a day. Web bridge: src/lib/native/open-round.ts.
@objc(HelmOpenRoundPlugin)
public class HelmOpenRoundPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HelmOpenRoundPlugin"
    public let jsName = "HelmOpenRound"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "remember", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "forget", returnType: CAPPluginReturnPromise)
    ]

    private static let key = "HelmOpenRound"
    private static let keepFor: TimeInterval = 24 * 60 * 60

    @objc func remember(_ call: CAPPluginCall) {
        guard let hole = call.getInt("hole"), (1...18).contains(hole) else {
            call.reject("hole must be 1 to 18")
            return
        }
        var round: [String: Any] = ["hole": hole, "savedAt": Date().timeIntervalSince1970]
        if let course = call.getString("course") { round["course"] = String(course.prefix(120)) }
        if let roundId = call.getString("roundId") { round["roundId"] = roundId }
        UserDefaults.standard.set(round, forKey: Self.key)
        call.resolve()
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let round = UserDefaults.standard.dictionary(forKey: Self.key),
              let hole = round["hole"] as? Int,
              let savedAt = round["savedAt"] as? Double,
              Date().timeIntervalSince1970 - savedAt < Self.keepFor else {
            UserDefaults.standard.removeObject(forKey: Self.key)
            call.resolve([:])
            return
        }
        var result: [String: Any] = ["hole": hole]
        if let course = round["course"] as? String { result["course"] = course }
        if let roundId = round["roundId"] as? String { result["roundId"] = roundId }
        call.resolve(result)
    }

    @objc func forget(_ call: CAPPluginCall) {
        UserDefaults.standard.removeObject(forKey: Self.key)
        call.resolve()
    }
}
