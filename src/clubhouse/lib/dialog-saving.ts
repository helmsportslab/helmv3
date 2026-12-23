/**
 * Whether a sheet's own key is saving: a filled or red Button in it is `busy` (ui/Button.tsx, `aria-busy`). Asked at the
 * moment something would put the sheet away (Esc, a tap outside, a swipe), so no screen has to pass `busy` for its form to
 * still be there if the save fails (every-page-03). A quiet key at work (a file being made, a row fetching) doesn't hold it.
 *
 * A sheet that keeps itself open while it saves and says why in its own words marks that part `data-ch-says-saving`
 * (calendar/editor-tournament.tsx, calendar/editor-round.tsx): it is asked to close as ever, so its line is still heard.
 */
export function chDialogSaving(dialog: Element | null | undefined): boolean {
  if (!dialog || dialog.querySelector('[data-ch-says-saving]')) return false;
  return !!dialog.querySelector('.ch-btn--primary[aria-busy="true"], .ch-btn--danger[aria-busy="true"]');
}
