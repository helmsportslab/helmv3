import XCTest

/// Accessibility audit and launch-time check for the Helm shell. `helm-ios a11y` runs it.
///
/// Screens: HELM_TEST_PATHS (comma-separated paths), else the start page. With HELM_TEST_COOKIES (a staging demo
/// session, set by `helm-ios signed-in`) each screen is opened signed in. Both reach the app through
/// ios/App/App/UITestLaunchValues.swift, which exists in Debug builds only.
final class HelmAuditUITests: XCTestCase {

    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    private var paths: [String] {
        let list = (ProcessInfo.processInfo.environment["HELM_TEST_PATHS"] ?? "")
            .split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        return list.isEmpty ? [""] : list
    }

    @MainActor
    private func launch(at path: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += ["-HelmUITesting", "YES"]
        if !path.isEmpty { app.launchEnvironment["HELM_TEST_PATH"] = path }
        if let cookies = ProcessInfo.processInfo.environment["HELM_TEST_COOKIES"], !cookies.isEmpty {
            app.launchEnvironment["HELM_TEST_COOKIES"] = cookies
        }
        app.launch()
        return app
    }

    @MainActor
    func testLaunchAccessibilityAudit() throws {
        guard #available(iOS 17.0, *) else {
            throw XCTSkip("performAccessibilityAudit needs iOS 17 or newer")
        }
        continueAfterFailure = true  // audit every screen, then report them all
        for path in paths {
            let name = path.isEmpty ? "start page" : path
            guard let app = open(path, name: name) else { continue }

            XCTContext.runActivity(named: "Audit \(name)") { _ in
                // An audit of a large page can run out of time on a slow (dev) server; try once more before failing.
                for attempt in 1...2 {
                    do {
                        try audit(app)
                        return
                    } catch let error as NSError where error.code == -56 && attempt == 1 {
                        sleep(5)
                    } catch {
                        XCTFail("\(name): \(error)")
                        return
                    }
                }
            }
            app.terminate()
        }
    }

    /// Launches at `path` and waits for the page. The shell shows its offline page (public/offline.html) when the
    /// server does not answer, for example while a local dev server restarts or is paused under memory pressure;
    /// that page is not the screen under test, so wait and launch again. Nil, with a failure, if it never loads.
    @MainActor
    private func open(_ path: String, name: String) -> XCUIApplication? {
        for attempt in 1...3 {
            let app = launch(at: path)
            // The shell hosts the site in a WKWebView; wait for it, then for the page to put text on screen.
            let web = app.webViews.firstMatch
            let drawn = web.waitForExistence(timeout: 60) && web.staticTexts.firstMatch.waitForExistence(timeout: 60)
            if drawn && !web.staticTexts["You're offline"].exists { return app }
            app.terminate()
            if attempt < 3 { sleep(20) }
        }
        XCTFail("\(name): the page never loaded (blank or the offline page after 3 launches); is the server up?")
        return nil
    }

    @available(iOS 17.0, *)
    @MainActor
    private func audit(_ app: XCUIApplication) throws {
        // Return true from the handler to ignore an issue. Every ignore needs a ticket in the comment.
        try app.performAccessibilityAudit(for: [
            .contrast, .elementDetection, .hitRegion, .sufficientElementDescription,
            .dynamicType, .textClipped, .trait,
        ]) { issue in
            let ignored = Self.ignored(issue)
            // Web content reports every issue as "WebAccessibilityObjectWrapper", so name the element: a line per issue
            // in the log (ignored ones too, marked), which `helm-ios a11y` sums up.
            print("HELM-AUDIT: \(ignored ? "ignored | " : "")\(Self.describe(issue))")
            return ignored
        }
    }

    /// Issues that are not about the app. Each names why; add one only with a reason a reviewer can check.
    @available(iOS 17.0, *)
    private static func ignored(_ issue: XCUIAccessibilityAuditIssue) -> Bool {
        guard issue.auditType == .hitRegion, let element = issue.element else { return false }
        // A run of text is not a target: in a web view the audit measures the words inside a link or a tappable card
        // ("New round" is 72x19 inside a 338x46 button). The control around it is what a finger hits.
        if element.elementType == .staticText { return true }
        // Nor is a picture: an image with nothing to press (Roster's class-year bar, 338x13, says its split in
        // words). A pressable one reaches the audit as a button or a link, so this leaves every target measured.
        if element.elementType == .image { return true }
        // sonner's toast region: a hidden live region that takes focus only for the desktop shortcut, never a tap.
        if element.elementType == .other && element.label.hasPrefix("Notifications") && element.frame.height < 20 {
            return true
        }
        return false
    }

    @available(iOS 17.0, *)
    private static func describe(_ issue: XCUIAccessibilityAuditIssue) -> String {
        let kinds: [(XCUIAccessibilityAuditType, String)] = [
            (.contrast, "contrast"), (.elementDetection, "element detection"), (.hitRegion, "hit region"),
            (.sufficientElementDescription, "description"), (.dynamicType, "dynamic type"),
            (.textClipped, "text clipped"), (.trait, "trait"),
        ]
        let kind = kinds.first { $0.0 == issue.auditType }?.1 ?? "audit \(issue.auditType.rawValue)"
        guard let element = issue.element else { return "\(kind) | (no element) | \(issue.compactDescription)" }
        let frame = element.frame.integral
        let types: [XCUIElement.ElementType: String] = [
            .staticText: "text", .link: "link", .button: "button", .image: "image", .textField: "field",
            .other: "other", .switch: "switch", .cell: "cell", .searchField: "search",
        ]
        let type = types[element.elementType] ?? "type \(element.elementType.rawValue)"
        return "\(kind) | \(type) '\(element.label)' | x \(Int(frame.minX)) y \(Int(frame.minY)) "
            + "\(Int(frame.width))x\(Int(frame.height)) | \(issue.compactDescription)"
    }

    @MainActor
    func testColdLaunchTime() throws {
        measure(metrics: [XCTApplicationLaunchMetric()]) {
            XCUIApplication().launch()
        }
    }
}
