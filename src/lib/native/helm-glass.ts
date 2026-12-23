/**
 * Apple's own Liquid Glass inside the page (ios/App/App/GolfBridgeViewController.swift, HelmGlassMessageHandler).
 *
 * WebKit on iOS makes a native scroll view for every scrolling element. The page puts an empty scrolling layer under a control's
 * words and names it by its content height; native finds that scroll view and puts a UIGlassEffect view in it. The page's own
 * words and keys still draw, and take touches, above the glass.
 *
 *   page -> native  { id, h, box, r, dark, on }   h: the layer's content height, box: its width and height, r: corner radius, all in
 *                                                 points. Sent again on every change of size or theme
 *   native -> page  `helm:glass` { id, on }       only `on: true` lets the page drop its CSS glass
 *
 * The handler exists only on iOS 26 and up in builds that ship the Swift, so its presence is the `liquidGlassV1` capability.
 * Everywhere else, and whenever native cannot find the layer, the CSS glass stays.
 */

export const GLASS_HANDLER = 'helmGlass';
export const GLASS_EVENT = 'helm:glass';

export type GlassMessage = { id: number; on: false } | { id: number; on: true; h: number; box: [number, number]; r: number; dark: boolean };

interface MessageHandler {
  postMessage(body: unknown): void;
}

function handler(): MessageHandler | null {
  if (typeof window === 'undefined') return null;
  const handlers = (window as unknown as { webkit?: { messageHandlers?: Record<string, MessageHandler | undefined> } }).webkit?.messageHandlers;
  const h = handlers?.[GLASS_HANDLER];
  return h && typeof h.postMessage === 'function' ? h : null;
}

/** True when the installed app can draw Apple's glass in the page. */
export function hasNativeGlass(): boolean {
  return handler() !== null;
}

export function postGlass(message: GlassMessage): void {
  try {
    handler()?.postMessage(message);
  } catch {
    // The CSS glass is still there.
  }
}
