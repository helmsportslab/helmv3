---
paths:
  - "ios/**"
  - "src/lib/native/**"
---

# iOS code rules

- Deployment target is iOS 16 today. Anything newer sits behind `#available`, with a real fallback, never a stub.
- Gate each API with its own floor. Liquid Glass APIs (`glassEffect`, `GlassEffectContainer`, glass button styles) are iOS 26+. Below that, use `Material` and a hairline stroke so the screen still looks designed.
- Never wrap `glassEffect` in an `.if` helper. Use a ternary (`flag ? .regular : .identity`) or a `ViewModifier`.
- Use `clipShape(.rect(cornerRadius:))`, not `.cornerRadius`. Use `toolbarBackgroundVisibility`, not `toolbarBackground(_:for:)`. Use `Tab(...)`, not `.tabItem`.
- `scrollEdgeEffectStyle` takes `.automatic`, `.hard`, `.soft`. There is no `scrollExtensionMode`; if Xcode's bundled docs suggest it, they are wrong.
- In sheets and popovers, `controlSize` and `ButtonBorderShape` reset on the iOS 27 SDK. Set them inside the sheet content.
- `.overlay { ... }` and `.background { ... }` use trailing closures.
- Swift 6 readiness: new files compile cleanly under `-strict-concurrency=complete`. UI types are `@MainActor`. Plugin methods that touch UIKit hop to the main actor explicitly.
- No force unwraps, no `try!`, no `print` in shipped code (use `os.Logger` with a subsystem).
- Respect Reduce Motion, Reduce Transparency, Increase Contrast, Bold Text and Dynamic Type. Read them from the environment; never override them.
- Hit targets are at least 44 x 44 pt. Every custom control has an accessibility label, role and an identifier of the form `helm.<area>.<name>`.
- Bridge messages are defined in `src/lib/native/helm-bridge.ts` first, then implemented in Swift. Unknown methods return `unsupported`; they never crash.
- Persist nothing sensitive in `UserDefaults`. Use the Keychain.
