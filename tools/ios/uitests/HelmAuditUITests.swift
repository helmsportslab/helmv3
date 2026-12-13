import XCTest

/// Accessibility audit and launch-time check for the Helm shell.
///
/// Add a "UI Testing Bundle" target named HelmUITests in Xcode (File > New > Target), drop this file in,
/// and `helm-ios a11y` starts running it. Not compiled in this repo yet: expect to adjust on first build.
final class HelmAuditUITests: XCTestCase {

    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testLaunchAccessibilityAudit() throws {
        let app = XCUIApplication()
        app.launchArguments += ["-HelmUITesting", "YES"]
        app.launch()

        // The shell hosts the site in a WKWebView; wait for it before auditing.
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 20), "web content never appeared")

        // Return true from the handler to ignore an issue. Every ignore needs a ticket in the comment.
        try app.performAccessibilityAudit(for: [
            .contrast, .elementDetection, .hitRegion, .sufficientElementDescription,
            .dynamicType, .textClipped, .trait,
        ]) { issue in
            // Example: return issue.auditType == .contrast && issue.element?.label == "Brand logo"  // H-0xx
            return false
        }
    }

    @MainActor
    func testColdLaunchTime() throws {
        measure(metrics: [XCTApplicationLaunchMetric()]) {
            XCUIApplication().launch()
        }
    }
}
