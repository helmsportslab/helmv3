# HelmWidgets: the round on the Lock Screen, and widget sources kept for later

Status (2026-12-23): **no widget extension target yet, so nothing in this folder is in the app.** Creating the target
needs Xcode (steps below). Already in the app without it: the App Shortcuts, "Continue my round" among them
(`ios/App/App/App.swift`), and the notification buttons (`AppDelegate.swift`). Already on the web: the driver for the
Lock Screen card (`src/lib/native/live-round.ts`), which does nothing until the app announces `liveActivityV1`.

| Surface | Who | State |
|---|---|---|
| **Your round** Live Activity | Player keeping score | Sources, web driver and `HelmLiveBridge` ready; needs the target |
| **Team live** Live Activity | Coach on qualifier or tournament day | Sources only, not in the bundle; nothing on the web drives it |
| **Up Next** widget | Everyone | Sources only, not in the bundle; needs a web snapshot writer and an App Group |

Floors: the extension is designed for **iOS 17.0**, with iOS 18 (live countdown text) and iOS 27
(`isDynamicIslandLimitedInWidth`) refinements behind `#available`. The app target stays at iOS 16.0; the app-side
files below compile there, with ActivityKit calls gated at 16.2.

## Creating the target (the round card only)

1. Xcode: File > New > Target > **Widget Extension**. Product name `HelmWidgets`, bundle ID
   `com.helmsportslabs.golfhelm.HelmWidgets`, **Include Live Activity** on, Configuration App Intent off, embed in App.
2. Delete the template's Swift files, assets and Info.plist. Add to the HelmWidgets target: `HelmWidgetsBundle.swift`,
   `Design/*`, `LiveActivities/*`, `UpNext/*`, `Assets.xcassets`. Leave out `Checks/` and `README.md`.
3. Build settings: `IPHONEOS_DEPLOYMENT_TARGET = 17.0`, `INFOPLIST_FILE = HelmWidgets/Info.plist`,
   `ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor`, `SWIFT_VERSION` as the app,
   `GENERATE_INFOPLIST_FILE = YES`. **No entitlements file:** the round card needs no App Group.
4. `HelmShared/*.swift` goes in both targets. `HelmShared/AppOnly/HelmLiveActivityController.swift` and
   `HelmLiveBridge.swift` go in App only. **Do not add `HelmAppShortcuts.swift`:** `App.swift` has the shortcuts, and
   an app may have one provider.
5. App target Info.plist: `NSSupportsLiveActivities = YES` (no frequent-updates key: there is no push to the card).
6. `GolfBridgeViewController.swift`: in `handleBridge`, pass `live.start`, `live.update` and `live.end` to
   `HelmLiveBridge.handle(method:params:)` (iOS 16.2, main actor) and reply with its result; add
   `HelmLiveBridge.capability` to `HelmShellCapabilities.current()` behind the same availability check.

Signing on a real iPhone then needs the new App ID `com.helmsportslabs.golfhelm.HelmWidgets`.

Card taps are `https://helmsportslabs.com/golf/...` links (`HelmDeepLink.webURL`), which the app already routes; no
URL scheme to register.

The Up Next widget, when it is built, also needs the App Group `group.com.helmsportslabs.golfhelm` on both targets
(`HelmWidgets.entitlements` here, plus `App.entitlements`).

## Files

| File | Target | What it is |
|---|---|---|
| `HelmShared/HelmScoring.swift` | both | To-par text, spoken forms, score marks, the 25-minute stale rule |
| `HelmShared/HelmWireDate.swift` | both | The one ISO 8601 parser for every wire |
| `HelmShared/HelmActivityAttributes.swift` | both | `HelmRoundAttributes`, `HelmTeamLiveAttributes` and their states (each under 4 KB) |
| `HelmShared/HelmLiveActivityPayload.swift` | both | Decodes the bridge's `LiveActivityState`; size budget check |
| `HelmShared/HelmDeepLink.swift` | both | The path gate and route constants; `webURL` for card taps |
| `HelmShared/HelmUpNextSnapshot.swift` | both | The Up Next JSON contract and the App Group file store |
| `HelmShared/AppOnly/HelmLiveActivityController.swift` | App | ActivityKit start, update, end; widget snapshot writes |
| `HelmShared/AppOnly/HelmLiveBridge.swift` | App | `live.*` bridge methods |
| `HelmShared/AppOnly/HelmAppShortcuts.swift` | none | Superseded by `App.swift`; do not add |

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
