# CoachHelm plans: Print in the iOS app

- `printPlan` / `printNode` in the app draw the sheet to a PDF and hand it to
  the share sheet (which has Print and Save to Files) instead of
  `window.print()`, which does nothing there. They resolve `false` when
  nothing came of it, and the plan page says so.
- `sharePlanPdf` is now `sharePdf` over any printed pages (`ChPdfJob`); in the
  app it never falls back to a download.
- The plan card's More menu shows only Share PDF in the app (Print would be
  the same thing). A failed PDF in the app says "Nothing was shared. Try
  again." rather than pointing at Print.
