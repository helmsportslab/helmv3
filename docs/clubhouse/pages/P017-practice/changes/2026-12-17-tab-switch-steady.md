# Practice tab switches keep the head and tabs steady

Owner's iPhone recording, 17 Dec 2026.

- `PracticeTabs.tsx`: a tab change goes through `chSwitchTo`, so the page in
  view is held until the next one, or its skeleton, is drawn, then they
  crossfade (no slide, no drop to a grey page).
- `PracticeSkeletons.tsx`, `PracticeLoading.tsx`: the Drills, Groups and
  Templates skeletons draw the page's own title, the New drill / New group key
  and the phone bar's + as held pictures (plain spans, not controls), so they
  stand through the switch. The tabs were already drawn held at the tab being
  loaded. Groups' + shows even for a team with no groups, where the loaded page
  hides it.
