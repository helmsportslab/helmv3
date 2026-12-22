# HelmWidgets: Live Activities, the Up Next widget, and App Shortcuts

Status: **sources only.** There is no widget extension target yet (the owner's call). Everything here typechecks
against the iOS 27.2 SDK, and the pure logic runs under a macOS check harness, but none of it is in
`App.xcodeproj` until the target is created (steps below). Nothing under `ios/App/App/**` was changed.

| Surface | Who | Where it shows |
|---|---|---|
| **Your round** Live Activity | Player keeping score | Lock Screen, banner, Dynamic Island (compact, minimal, expanded), StandBy |
| **Team live** Live Activity | Coach on qualifier or tournament day | Same |
| **Up Next** widget | Everyone | Home Screen small and medium; Lock Screen rectangular, circular, inline |
| **App Shortcuts** | Everyone (two are for coaches) | Spotlight, Siri, Shortcuts, Action button |

Floors: the extension is designed for **iOS 17.0**, with iOS 18 (live countdown text) and iOS 27
(`isDynamicIslandLimitedInWidth`) refinements behind `#available`. The app target stays at iOS 16.0; the app-side
files below compile there, with ActivityKit calls gated at 16.2.

## Files and target membership

| File | App | HelmWidgets | What it is |
|---|:-:|:-:|---|
| `HelmShared/HelmScoring.swift` | yes | yes | To-par text (`−2`, `E`, `+3`, true minus sign), spoken forms, score marks, the 25-minute stale rule |
| `HelmShared/HelmWireDate.swift` | yes | yes | The one ISO 8601 parser for every wire (JS `toISOString()` with or without milliseconds) |
| `HelmShared/HelmActivityAttributes.swift` | yes | yes | `HelmRoundAttributes`, `HelmTeamLiveAttributes` and their `ContentState`s (each well under 4 KB) |
| `HelmShared/HelmLiveActivityPayload.swift` | yes | yes | Decodes the bridge's `LiveActivityState` and maps `values` to the typed state; size budget check |
| `HelmShared/HelmDeepLink.swift` | yes | yes | `helm://open?path=…&source=…` builder and parser, path safety gate, route constants |
| `HelmShared/HelmUpNextSnapshot.swift` | yes | yes | The Up Next JSON contract and the App Group file store |
| `HelmShared/AppOnly/HelmAppShortcuts.swift` | yes | **no** | Seven `AppIntent`s, the `AppShortcutsProvider`, `HelmRoute` (iOS 16-safe) |
| `HelmShared/AppOnly/HelmLiveActivityController.swift` | yes | **no** | `live.start/update/end` and `snapshot.write` handlers (ActivityKit requests, timeline reloads) |
| `HelmWidgets/HelmWidgetsBundle.swift` | | yes | `@main` bundle: Up Next, Your round, Team live |
| `HelmWidgets/Design/HelmSurfaceStyle.swift` | | yes | Palette (asset names), the motion vocabulary, the Reduce Motion and Always-On gate, island appearance |
| `HelmWidgets/Design/ToParText.swift` | | yes | The to-par numeral in five sizes, rolling digits, spoken label |
| `HelmWidgets/Design/ScoreMarks.swift` | | yes | Scorecard marks (circle, double circle, square, double square) and the five-hole strip |
| `HelmWidgets/LiveActivities/RoundLiveActivity.swift` | | yes | Your round: Lock Screen card and every Dynamic Island presentation |
| `HelmWidgets/LiveActivities/TeamLiveActivity.swift` | | yes | Team live: Lock Screen board and every Dynamic Island presentation |
| `HelmWidgets/UpNext/UpNextWidget.swift` | | yes | Widget configuration, family switch, container background |
| `HelmWidgets/UpNext/UpNextTimeline.swift` | | yes | Entry states, the timeline planner (pure), the provider |
| `HelmWidgets/UpNext/UpNextHomeViews.swift` | | yes | systemSmall, systemMedium, the non-event states, event vocabulary |
| `HelmWidgets/UpNext/UpNextAccessoryViews.swift` | | yes | accessoryRectangular, accessoryCircular, accessoryInline |
| `HelmWidgets/Previews/*.swift` | | yes | Preview fixtures and every state, family and hard configuration |
| `HelmWidgets/Assets.xcassets` | | yes | Colour sets (table below) |
| `HelmWidgets/Info.plist` | | yes | `NSExtensionPointIdentifier = com.apple.widgetkit-extension` |
| `HelmWidgets/HelmWidgets.entitlements` | | yes | App Group `group.com.helmsportslabs.golfhelm` |
| `HelmWidgets/Checks/HelmWidgetsChecks.swift` | **no** | **no** | Behaviour checks, compiled out unless `HELM_CHECKS` is set; exclude it from membership anyway |

## Colour assets

Every colour is a colour set in `HelmWidgets/Assets.xcassets` with Any, Dark, High Contrast and Dark High Contrast
variants, referenced by name (`Color("HelmAccent")`). No colour literal appears in code. Values come from
`DESIGN.md` and `src/clubhouse/styles/tokens.css`.

| Asset | Light | Dark | Light HC | Dark HC | Role |
|---|---|---|---|---|---|
| `HelmAccent` | `#155A39` | `#7CC79B` | `#0B3A25` | `#A9E0C0` | Frame green: the flag, the kind label, Posted, onward actions, keyline |
| `HelmInk` | `#1C1912` | `#F4F1E8` | `#141412` | `#FAF7EF` | Primary text and over-par scores (nothing is white) |
| `HelmInkSecondary` | `#55524B` | `#B3AFA5` | `#3A3833` | `#D9D5CA` | Thru, times, places, labels |
| `HelmPaper` | `#F4F1E8` | `#1B201C` | `#FAF7EF` | `#111512` | Widget face and Lock Screen card (ivory paper) |
| `HelmScoreUnder` | `#0F5233` | `#A9E0C0` | `#0B3A25` | `#C2F2D3` | Under par: the one scoring colour (the repo's gain token) |
| `HelmCaution` | `#7A4E09` | `#F0C77E` | `#5C3A05` | `#F6D69E` | Stale, unsaved, not posted (red stays for errors) |
| `AccentColor` | same as `HelmAccent` | | | | The extension's global tint |

Contrast against `HelmPaper` in the same appearance (WCAG 2 ratio; the last column is the Dark variant on the
Dynamic Island's black):

| Foreground | Light | Dark | Light HC | Dark HC | Island |
|---|---|---|---|---|---|
| `HelmInk` | 15.53 | 14.64 | 17.23 | 17.21 | 18.59 |
| `HelmInkSecondary` | 6.90 | 7.55 | 10.94 | 12.56 | 9.59 |
| `HelmAccent` | 7.28 | 8.27 | 11.92 | 12.38 | 10.50 |
| `HelmScoreUnder` | 8.17 | 11.11 | 11.92 | 14.86 | 14.11 |
| `HelmCaution` | 6.37 | 10.37 | 9.51 | 13.19 | 13.18 |

Island views force the dark scheme (`islandAppearance()`), because the island is black in every appearance.
Tinted and clear Home Screens and the Lock Screen's vibrant mode drop hue entirely: `widgetAccentable()` marks the
accent elements (kind label, glyphs, action line) as the tinted group, and hierarchy comes from weight and
`.secondary`, never from colour alone. Score marks are shapes (circle, double circle, square, double square), so a
birdie still reads in monochrome.

## What the host app needs (for whoever owns `ios/App/App` when this is approved)

**Info.plist (App target):**

| Key | Value | Why |
|---|---|---|
| `NSSupportsLiveActivities` | `YES` | Required for `Activity.request` |
| `NSSupportsLiveActivitiesFrequentUpdates` | **leave out** | Only for push-driven activities that need a higher push budget. v1 updates from the app with no push, so asking for it would be wrong. Add it if push updates land and the per-hole cadence needs it |
| `INAlternativeAppNames` | `[{INAlternativeAppName: "Helm"}, {INAlternativeAppName: "GolfHelm"}]` | The display name is "Helm Sports Labs"; this lets "Start a round in Helm" match. At most three entries per localization |
| `CFBundleURLTypes` | one entry, scheme `helm`, role Viewer | Widget, Live Activity and intent taps arrive as `helm://open?path=…`. The app has no URL scheme today |

**Entitlements:** the App Group `group.com.helmsportslabs.golfhelm` on **both** the App and HelmWidgets targets
(add it to `App.entitlements`; create the group in the developer portal for team `MK49MSX29G`). The group ID is an
assumption; if you pick another, change `HelmSnapshotStore.appGroup` and both entitlements.

**Wiring (SceneDelegate and the bridge view controller):**

1. `scene(_:openURLContexts:)` and, on cold launch, `connectionOptions.urlContexts`: pass each URL to
   `HelmDeepLink.route(from:)`. A non-nil result navigates the web view to that same-origin path and emits the
   bridge event `link.opened { route: path, source }` (the bridge type already has this event and these sources).
   A nil result is ignored: the parser already refused it.
2. Make the bridge view controller conform to `HelmRouting` (`func open(_ path: String)`), set
   `HelmRoute.router = self` once the web view exists, then call `HelmRoute.takePendingPath()` and open it. App
   Shortcuts can run before the web view loads; `HelmRoute` holds the path until then.
3. Bridge methods: `live.start` decodes `HelmLiveActivityPayload` and returns
   `{ id: try await HelmLiveActivityController.shared.start(payload) }`; `live.update` and `live.end` call
   `update(id:_:)` and `end(id:final:)`; `snapshot.write` calls
   `HelmWidgetSnapshots.write(json, key:, reloadTimelines:)`. Answer `ControllerError.disabled` as a soft
   "Live Activities are off" result, never as an error toast.
4. The web type `LiveActivityState.kind` needs `'teamLive'` added (`'round' | 'game' | 'teamLive'`). `'game'`
   (BaseballHelm) is refused with `unsupportedKind` until it has a design.
5. The golf sign-in page reads no return path today (`src/app/golf/(auth)/login/page.tsx`). The signed-out widget
   sends `/golf/login?next=/golf/dashboard/calendar` anyway; it is inert until sign-in honours `next`, at which point
   signing in from the widget lands on the calendar instead of the dashboard.

## Wire contracts

All dates are ISO 8601 strings as `toISOString()` writes them, or epoch milliseconds for the Live Activity values.
`savedAt` is **the last save the server confirmed**, never the time of the bridge call: it is what makes the stale
state honest.

**Your round** (`kind: 'round'`; `progress` is ignored):

| key | type | maps to |
|---|---|---|
| (title) | string | `attributes.courseName` |
| `roundId` | string | `attributes.roundId` (routes; one card per round) |
| `holes` | 9 or 18, default 18 | `attributes.holeCount` |
| `phase` | `'playing'`, `'posted'`, `'notPosted'`; default playing | `state.phase` |
| `hole` | 1 to 18 | the hole being played |
| `par` | 3 to 6 | par of `hole` |
| `toPar` | integer, negative under par | `state.toPar` |
| `thru` | 0 to 18 | holes completed |
| `strokes` | integer, optional | total, shown on the posted card |
| `recent` | `"7:4:4,8:3:4"` (hole:strokes:par, oldest first) | last five kept |
| `savedAt` | ISO string or epoch ms | last confirmed save |
| `unsaved` | integer, default 0 | holes scored but not yet saved |

**Team live** (`kind: 'teamLive'`):

| key | type | maps to |
|---|---|---|
| (title) | string | `attributes.eventName` |
| (subtitle) | string | `attributes.courseName` |
| `eventId` | string | `attributes.eventId` |
| `round` | string, optional (`"Round 2"`) | `attributes.roundLabel` |
| `holes` | 9 or 18, default 18 | `attributes.holeCount` |
| `hideNames` | `1`/`0` or `"true"`/`"false"` | `attributes.hidesNamesOnLockScreen` |
| `phase` | `'live'` or `'final'`; default live | `state.phase` |
| `onCourse`, `finished` | integers | counts in the footer and compact view |
| `savedAt` | ISO string or epoch ms | last confirmed update |
| `p1Id p1Pos p1Label p1ToPar p1Thru` (then `p2…`, `p3…`) | string, string (`"T2"`), string (initials, 12 max), int, int | `state.leaders` |

Labels are initials or short names, never photos. `hideNames` removes the name column on the Lock Screen (the
island, which only shows on an unlocked phone, keeps it), and names are `.privacySensitive()` everywhere.

**Up Next** (`snapshot.write { key: 'upNext', value, reloadTimelines: true }`): the documented example is in
`HelmUpNextSnapshot.swift`. `coversThrough` is the end of the window the web read (at least seven days); past it the
widget says "Schedule out of date" rather than claim an empty week it never saw. Write it on sign-in, sign-out
(`session: 'signedOut'`, empty events), after any calendar change, and on foreground at most every 15 minutes.
Unknown event kinds read as `other`; a `route` that fails the path gate falls back to the calendar.

## Creating the target in Xcode (when approved)

1. File > New > Target > **Widget Extension**. Product name `HelmWidgets`; bundle ID
   `com.helmsportslabs.golfhelm.HelmWidgets`; check **Include Live Activity**; uncheck Include Configuration App
   Intent. Embed in App.
2. Delete the template's Swift files, asset catalog and Info.plist. Point the target at this folder: add
   `ios/App/HelmWidgets` (a folder reference or synchronized group is fine; exclude `Checks/` and `README.md`).
3. Build settings: `IPHONEOS_DEPLOYMENT_TARGET = 17.0`, `INFOPLIST_FILE = HelmWidgets/Info.plist`,
   `CODE_SIGN_ENTITLEMENTS = HelmWidgets/HelmWidgets.entitlements`, `ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME =
   AccentColor`, `SWIFT_VERSION` matching the app. Keep `GENERATE_INFOPLIST_FILE = YES` so the display name and
   version keys are filled in.
4. Add `HelmShared/*.swift` (not `AppOnly/`) to HelmWidgets; add `HelmShared/*.swift` **and** `HelmShared/AppOnly/*`
   to App. A shared source folder, not a framework: the extension stays small and launches fast.
5. Add the App Group capability to both targets and the host Info.plist keys above. Then build both schemes and open
   the previews in `Previews/` (every state and family is there).
6. Not yet: `supplementalActivityFamilies([.small])` (Apple Watch and CarPlay Live Activity presentations) needs an
   iOS 18 extension floor, because `Widget.body` cannot branch on availability. Revisit when the floor moves.

## Verification run on 2026-12-16 (Xcode 27.2, iOS 27.2 SDK)

From `ios/App`:

```sh
# Extension sources plus shared files, iOS 17.0, Swift 5 and Swift 6 language modes (previews need the macro plugin)
xcrun --sdk iphoneos swiftc -typecheck -parse-as-library -swift-version 6 \
  -plugin-path /Applications/Xcode.app/Contents/Developer/Platforms/iPhoneOS.platform/Developer/usr/lib/swift/host/plugins \
  -target arm64-apple-ios17.0 -module-name HelmWidgets \
  HelmShared/*.swift HelmWidgets/*.swift HelmWidgets/Design/*.swift HelmWidgets/LiveActivities/*.swift \
  HelmWidgets/UpNext/*.swift HelmWidgets/Previews/*.swift HelmWidgets/Checks/*.swift

# App-side files (shared plus AppOnly), iOS 16.0, Swift 5 and Swift 6
xcrun --sdk iphoneos swiftc -typecheck -swift-version 6 -target arm64-apple-ios16.0 -module-name App \
  HelmShared/*.swift HelmShared/AppOnly/*.swift

# Behaviour checks (macOS executable; see the file header)
# Asset catalog
xcrun actool HelmWidgets/Assets.xcassets --compile "$TMPDIR/helm-actool" --platform iphoneos \
  --minimum-deployment-target 17.0 --target-device iphone --accent-color AccentColor \
  --output-partial-info-plist "$TMPDIR/helm-actool/partial.plist"
```

swift-format (`ios/.swift-format`) and SwiftLint (`ios/App/.swiftlint.yml`) are clean on every file. Not run:
xcodebuild, the Simulator, on-device rendering. Previews are typechecked, not rendered.
