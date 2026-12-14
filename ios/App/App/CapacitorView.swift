import Capacitor
import SwiftUI

/// The web app's host. Capacitor 9 boots from SwiftUI (App.swift); this hands it our own bridge view controller,
/// which the deleted Main.storyboard used to load: app-local plugins, native swipe-back, appearance mirroring.
public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        let bridgeVC = GolfBridgeViewController()
        bridgeVC.onNavigateAway = { [weak bridgeVC] in
            // The web app navigated outside /golf/ (e.g. the marketing site): bring the user back to sign-in.
            let signIn = URL(string: "https://www.helmsportslabs.com/golf/login")
            guard let webView = bridgeVC?.webView, let url = signIn else { return }
            webView.load(URLRequest(url: url))
        }
        return bridgeVC
    }

    public func updateUIViewController(_ viewController: CAPBridgeViewController, context: Context) {}
}
