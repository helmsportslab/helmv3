// swiftlint:disable file_length
// One file on purpose: project.pbxproj is never edited by hand, so the shell bridge, glass and appearance owners stay here.
import Capacitor
import EventKit
import EventKitUI
import UIKit
import UserNotifications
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
    /// Keep-awake while scoring follows Low Power Mode too (it never holds the screen on then).
    private var powerStateObserver: NSObjectProtocol?
    /// Add to Calendar (iOS 17+): kept while its sheet is up.
    private var calendarPresenter: AnyObject?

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
        bridge?.registerPluginInstance(HelmLinksPlugin())

        // A notification tap the app delegate received before the push plugin existed (AppDelegate.swift); the plugin
        // keeps it until the page listens.
        if let response = HelmNotificationAnswers.held {
            HelmNotificationAnswers.held = nil
            bridge?.notificationRouter.pushNotificationHandler?.didReceive(response: response)
        }

        // Native edge-swipe back/forward through the web history, like any
        // iOS navigation stack (Capacitor leaves this WKWebView default off).
        webView?.configuration.userContentController.add(
            HelmNavMessageHandler(owner: self), name: Self.navMessageName)
        installGlass()
        applySwipeBack()
        installShellBridge()
        applyReduceTransparency()
        reduceTransparencyObserver = NotificationCenter.default.addObserver(
            forName: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.applyReduceTransparency() }
        applyBoldText()
        boldTextObserver = NotificationCenter.default.addObserver(
            forName: UIAccessibility.boldTextStatusDidChangeNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.applyBoldText() }
        powerStateObserver = NotificationCenter.default.addObserver(
            forName: Notification.Name.NSProcessInfoPowerStateDidChange, object: nil, queue: .main
        ) { [weak self] _ in self?.applyKeepAwake() }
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
            applyKeepAwake()
        }
        updateHandoff(url)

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
        if let observer = powerStateObserver { NotificationCenter.default.removeObserver(observer) }
        UIApplication.shared.isIdleTimerDisabled = false
        urlObservation?.invalidate()
        loadingObservation?.invalidate()
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: Self.navMessageName)
        webView?.configuration.userContentController.removeScriptMessageHandler(forName: HelmShellMessageHandler.name)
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

// MARK: - The shell bridge: helmBridge, contract v1 (native premium pass, 2026-12-16)
//
// src/lib/native/helm-bridge.ts is the contract; src/lib/native/helm-shell.ts is the page's side. The page posts a
// JSON request envelope `{ v: 1, kind: 'request', id, method, params }` to `helmBridge` and native answers with a
// response envelope through `window.__helmBridge.receive(json)`. What this build answers is also announced at document
// start as `window.__helmNative = { bridge: 1, caps: [...] }`, so the page can read a capability synchronously: true
// exactly on the builds that ship the Swift (capabilities.ts, RELEASE RULE), never guessed from a build number.
//
// Methods: bridge.hello, badge.set, quickActions.set, screen.keepAwake, calendar.addEvent (iOS 17+). Anything else is
// answered `unsupported`, so an older build never leaves the page waiting.

/// What the shell bridge in this build can do. The page's names: src/lib/native/helm-bridge.ts `Capability`.
enum HelmShellCapabilities {
    static func current() -> [String] {
        var caps = ["badgeV1", "quickActionsV1", "keepAwakeV1", "appIntentsV1", "webcalV1", "handoffV1"]
        if #available(iOS 17.0, *) { caps.append("calendarEventV1") }
        return caps
    }

    static var announceScript: String {
        let list = current().map { "'\($0)'" }.joined(separator: ",")
        return "\(marker) window.__helmNative = Object.freeze({ bridge: 1, caps: Object.freeze([\(list)]) });"
    }

    static let marker = "/* helm:native */"
}

/// A request's answer.
enum HelmBridgeAnswer {
    case success(Any)
    case failure(code: String, message: String)
}

extension GolfBridgeViewController {
    /// The `helmBridge` handler and the document-start announcement of what this build answers.
    fileprivate func installShellBridge() {
        guard let controller = webView?.configuration.userContentController else { return }
        controller.removeScriptMessageHandler(forName: HelmShellMessageHandler.name)
        controller.add(HelmShellMessageHandler(owner: self), name: HelmShellMessageHandler.name)
        replaceUserScript(marker: HelmShellCapabilities.marker, source: HelmShellCapabilities.announceScript)
        webView?.evaluateJavaScript(HelmShellCapabilities.announceScript, completionHandler: nil)
    }

    fileprivate func handleBridge(method: String, params: [String: Any], reply: @escaping (HelmBridgeAnswer) -> Void) {
        switch method {
        case "bridge.hello":
            let build = Int(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "") ?? 0
            reply(
                .success([
                    "bridge": 1, "build": build, "os": UIDevice.current.systemVersion,
                    "capabilities": HelmShellCapabilities.current(),
                ]))
        case "badge.set":
            Self.setBadge(params["count"] as? Int ?? 0)
            reply(.success(NSNull()))
        case "quickActions.set":
            let items = HelmQuickActions.items(from: params["items"])
            HelmQuickActions.apply(items)
            reply(.success(["count": items.count]))
        case "screen.keepAwake":
            // `{ enabled }` sets it; `{}` reads it. Either way the answer is the setting now.
            if let enabled = params["enabled"] as? Bool {
                Self.keepAwakeWhileScoring = enabled
                applyKeepAwake()
            }
            reply(.success(["enabled": Self.keepAwakeWhileScoring]))
        case "calendar.addEvent":
            addToCalendar(params, reply: reply)
        default:
            reply(.failure(code: "unsupported", message: "\(method) is not in this build"))
        }
    }

    /// Sends a response envelope to the page. The JSON travels as one JS string literal, never spliced as code.
    fileprivate func replyBridge(id: String, _ answer: HelmBridgeAnswer) {
        var envelope: [String: Any] = ["v": 1, "kind": "response", "id": id]
        switch answer {
        case .success(let result):
            envelope["ok"] = true
            envelope["result"] = result
        case .failure(let code, let message):
            envelope["ok"] = false
            envelope["error"] = ["code": code, "message": message]
        }
        guard JSONSerialization.isValidJSONObject(envelope),
            let json = try? JSONSerialization.data(withJSONObject: envelope),
            let text = String(data: json, encoding: .utf8),
            let literal = try? JSONSerialization.data(withJSONObject: text, options: [.fragmentsAllowed]),
            let quoted = String(data: literal, encoding: .utf8)
        else { return }
        webView?.evaluateJavaScript(
            "window.__helmBridge && window.__helmBridge.receive(\(quoted));", completionHandler: nil)
    }

    // MARK: Badge

    /// The app icon's badge: the person's unread messages ("badges mean unread work, nothing else"). Shown only if they
    /// allowed notifications with badges; iOS ignores it otherwise. Zero clears it.
    fileprivate static func setBadge(_ count: Int) {
        let clamped = max(0, min(count, 9_999))
        if #available(iOS 17.0, *) {
            UNUserNotificationCenter.current().setBadgeCount(clamped) { _ in }
        } else {
            UIApplication.shared.applicationIconBadgeNumber = clamped
        }
    }

    // MARK: Keep the screen on while scoring

    private static let keepAwakeKey = "HelmKeepAwakeWhileScoring"

    /// On by default: a phone that locks between shots makes a golfer unlock it at every hole. Settings › This device
    /// turns it off (`screen.keepAwake`).
    fileprivate static var keepAwakeWhileScoring: Bool {
        get { UserDefaults.standard.object(forKey: keepAwakeKey) as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: keepAwakeKey) }
    }

    /// The screen stays on only on a round's scoring screens (the tracking routes), only while the person wants it,
    /// and never in Low Power Mode. Leaving those screens gives auto-lock back at once.
    fileprivate func applyKeepAwake() {
        let keep = onTrackingRoute && Self.keepAwakeWhileScoring && !ProcessInfo.processInfo.isLowPowerModeEnabled
        if UIApplication.shared.isIdleTimerDisabled != keep {
            UIApplication.shared.isIdleTimerDisabled = keep
        }
    }

    // MARK: Handoff

    /// The screen open now, offered to the person's Mac or iPad (Handoff): Safari there opens the same page. Only
    /// signed-in screens (`/golf/dashboard…`), by path alone (no query: nothing a link might carry), never searchable
    /// or indexed. Any other page withdraws the offer.
    fileprivate func updateHandoff(_ url: String) {
        guard let page = Self.handoffURL(url) else {
            userActivity?.invalidate()
            userActivity = nil
            return
        }
        if let current = userActivity, current.webpageURL == page { return }
        userActivity?.invalidate()
        let activity = NSUserActivity(activityType: NSUserActivityTypeBrowsingWeb)
        activity.webpageURL = page
        activity.isEligibleForHandoff = true
        activity.isEligibleForSearch = false
        activity.isEligibleForPublicIndexing = false
        activity.isEligibleForPrediction = false
        userActivity = activity
        activity.becomeCurrent()
    }

    static func handoffURL(_ url: String) -> URL? {
        guard let parsed = URLComponents(string: url), parsed.scheme == "https",
            parsed.host == "helmsportslabs.com" || parsed.host == "www.helmsportslabs.com",
            parsed.path == "/golf/dashboard" || parsed.path.hasPrefix("/golf/dashboard/")
        else { return nil }
        return URL(string: HelmRoute.origin + parsed.path)
    }

    // MARK: Add to Calendar (NA-6, owner pick 2026-12-03)

    fileprivate func addToCalendar(_ params: [String: Any], reply: @escaping (HelmBridgeAnswer) -> Void) {
        guard #available(iOS 17.0, *) else {
            return reply(.failure(code: "unsupported", message: "Add to Calendar needs iOS 17"))
        }
        guard let draft = HelmCalendarDraft(params) else {
            return reply(.failure(code: "invalid_params", message: "an event needs a title and a start"))
        }
        guard calendarPresenter == nil else {
            return reply(.failure(code: "cancelled", message: "Add to Calendar is already open"))
        }
        let presenter = HelmCalendarPresenter()
        calendarPresenter = presenter
        var host: UIViewController = self
        while let next = host.presentedViewController { host = next }
        presenter.present(draft, from: host) { [weak self] saved in
            self?.calendarPresenter = nil
            reply(.success(["saved": saved]))
        }
    }
}

/// Receives the page's helmBridge requests. Only from the app's own site, in the main frame: a page the web view
/// should never show cannot drive native. Holds the controller weakly (WebKit retains its handlers).
final class HelmShellMessageHandler: NSObject, WKScriptMessageHandler {
    static let name = "helmBridge"
    private weak var owner: GolfBridgeViewController?

    init(owner: GolfBridgeViewController) {
        self.owner = owner
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, Self.isTrusted(message.frameInfo.securityOrigin),
            let request = HelmBridgeRequest(message.body)
        else { return }
        owner?.handleBridge(method: request.method, params: request.params) { [weak owner] answer in
            owner?.replyBridge(id: request.id, answer)
        }
    }

    static func isTrusted(_ origin: WKSecurityOrigin) -> Bool {
        let ours = origin.host == "helmsportslabs.com" || origin.host.hasSuffix(".helmsportslabs.com")
        if origin.protocol == "https", ours { return true }
        #if DEBUG
            // `npm run ios:dev` points the app at this Mac's dev server (capacitor.config.ts accepts only local hosts).
            return origin.protocol == "http"
        #else
            return false
        #endif
    }
}

/// One request envelope, read from a message body (a JSON string). Anything else reads as nil and is ignored.
struct HelmBridgeRequest {
    let id: String
    let method: String
    let params: [String: Any]

    init?(_ body: Any) {
        guard let text = body as? String, text.utf8.count <= 64 * 1_024, let data = text.data(using: .utf8),
            let envelope = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
            envelope["v"] as? Int == 1, envelope["kind"] as? String == "request",
            let id = envelope["id"] as? String, !id.isEmpty, id.count <= 64,
            let method = envelope["method"] as? String
        else { return nil }
        self.id = id
        self.method = method
        self.params = envelope["params"] as? [String: Any] ?? [:]
    }
}

/// An event for iOS Calendar, from the page (src/lib/native/helm-shell.ts `addEventToCalendar`, which reads the same
/// event the calendar file gives: /api/calendar/events/<id>/ics?format=json). A timed event carries ISO instants; an
/// all-day one carries its first and last days (inclusive) as YYYY-MM-DD, placed on this phone's calendar.
struct HelmCalendarDraft {
    let title: String
    let location: String?
    let start: Date
    let end: Date
    let allDay: Bool
    let url: URL?

    init?(_ params: [String: Any]) {
        guard let title = (params["title"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
            !title.isEmpty
        else { return nil }
        let allDay = params["allDay"] as? Bool ?? false
        let start: Date
        var end: Date?
        if allDay {
            guard let first = Self.day(params["startDay"]) else { return nil }
            start = first
            end = Self.day(params["endDay"])
        } else {
            guard let instant = Self.instant(params["start"]) else { return nil }
            start = instant
            end = Self.instant(params["end"])
        }
        self.title = String(title.prefix(200))
        self.location = (params["location"] as? String).flatMap { $0.isEmpty ? nil : String($0.prefix(300)) }
        self.allDay = allDay
        self.start = start
        // A timed event with no end (or a broken one) gets an hour, which the person can change before adding it.
        if let end = end, end >= start {
            self.end = end
        } else {
            self.end = allDay ? start : start.addingTimeInterval(3_600)
        }
        let path = (params["url"] as? String).flatMap { HelmRoute.isSafe($0) ? $0 : nil }
        self.url = path.flatMap { URL(string: HelmRoute.origin + $0) }
    }

    private static func instant(_ raw: Any?) -> Date? {
        guard let text = raw as? String else { return nil }
        let precise = ISO8601DateFormatter()
        precise.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return precise.date(from: text) ?? ISO8601DateFormatter().date(from: text)
    }

    private static func day(_ raw: Any?) -> Date? {
        guard let text = raw as? String else { return nil }
        let parts = text.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        return Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
    }
}

/// iOS's own "New Event" sheet (EventKitUI), filled in. From iOS 17 it runs outside the app, so adding one event needs
/// no calendar permission and the app never reads the person's calendars. Saved or cancelled, the page is told which.
@available(iOS 17.0, *)
final class HelmCalendarPresenter: NSObject, EKEventEditViewDelegate {
    private let store = EKEventStore()
    private var completion: ((Bool) -> Void)?

    func present(_ draft: HelmCalendarDraft, from host: UIViewController, completion: @escaping (Bool) -> Void) {
        let event = EKEvent(eventStore: store)
        event.title = draft.title
        event.location = draft.location
        event.isAllDay = draft.allDay
        event.startDate = draft.start
        event.endDate = draft.end
        event.url = draft.url
        let controller = EKEventEditViewController()
        controller.eventStore = store
        controller.event = event
        controller.editViewDelegate = self
        self.completion = completion
        host.present(controller, animated: true)
    }

    func eventEditViewController(
        _ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction
    ) {
        controller.dismiss(animated: true)
        let done = completion
        completion = nil
        done?(action == .saved)
    }
}

/// Links the web view should hand to iOS: a calendar feed's `webcal://` link opens Calendar's own Subscribe prompt
/// (NA-5, owner pick 2026-12-03). Without this the link's host is allowed (allowNavigation), so the web view tried to
/// load it itself and nothing opened (src/clubhouse/screens/calendar/add-to-calendar.ts).
@objc(HelmLinksPlugin)
public class HelmLinksPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HelmLinksPlugin"
    public let jsName = "HelmLinks"
    public let pluginMethods: [CAPPluginMethod] = []

    override public func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url, url.scheme?.lowercased() == "webcal" else { return nil }
        DispatchQueue.main.async { UIApplication.shared.open(url, options: [:], completionHandler: nil) }
        return true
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
