/**
 * The keyboard's height as the app publishes it (RD-006 I-1): CapacitorProvider writes `--keyboard-height` from the native
 * `keyboardWillShow`. The app keeps the web view at full height (Keyboard resize `ionic`), so `visualViewport` never moves there;
 * on a web page with no keyboard the property is absent or 0.
 */
export function publishedKeyboard(): number {
  const px = parseFloat(document.documentElement.style.getPropertyValue('--keyboard-height'));
  return Number.isFinite(px) && px > 0 ? px : 0;
}
