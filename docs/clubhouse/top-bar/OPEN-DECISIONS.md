# Top bar: open decisions

1. **Glass on desktop overrides "no gloss".** Nick ruled out gloss and sheen on 2026-12-12. His 2026-12-13 ask for
   "premium glass" on desktop search and notifications is read as an exception for those two overlays only, built
   with no sheen or moving highlight. Phone stays flat.
2. **The team name goes back to the top of the sidebar.** On 2026-10-16 Nick asked to "put the team name somewhere
   else", and the brand slot shows the wordmark today. Option 2 puts the team there again, led by the Glyph. Picking
   option 2 is read as his new call; the build should also remove the switch from the Team group head.
3. **Blur the app, not only the backdrop.** The spec blurs the app root with a CSS filter because `backdrop-filter`
   did not paint in the WebKit used to check this. In Safari and Chrome on a Mac both work; blurring the app is
   heavier on very long pages. Worth a look on a real Mac before build.
4. **Sample content is invented.** The round results, the top hit stats and the CoachHelm insight in the screens are
   design fixtures, not real reads. The top hit card and the Rounds group need new data reads.
5. **Back and forward were dropped** from the desktop top bar. Say if you want them back.
6. **Page actions stay outside the iPhone groups** (Roster's invite). The alternative is a third group; the screens
   show it outside.
