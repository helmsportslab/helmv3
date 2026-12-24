import { createLucideIcon } from 'lucide-react';

/**
 * The drawing's own glyphs for Ask (RD-010; the design's icons2.js), as Lucide icons so ui/Icon draws them at the app's
 * weights. Everything else on Ask is a Lucide glyph already.
 */

/** Chats: two speech bubbles. */
export const AskChats = createLucideIcon('ask-chats', [
  ['path', { d: 'M4 6h11v8H8l-4 3Z', key: 'front' }],
  ['path', { d: 'M15 9h5v8l-3-2h-6v-1', key: 'back' }],
]);

/** New chat: a pencil over a page. */
export const AskCompose = createLucideIcon('ask-compose', [
  ['path', { d: 'M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6', key: 'page' }],
  ['path', { d: 'M17.5 3.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z', key: 'pencil' }],
]);

/** Send: a long arrow up. */
export const AskSend = createLucideIcon('ask-send', [['path', { d: 'M12 19V5M6 11l6-6 6 6', key: 'arrow' }]]);

/** Stop: a filled rounded square. */
export const AskStop = createLucideIcon('ask-stop', [['rect', { x: '7', y: '7', width: '10', height: '10', rx: '2', fill: 'currentColor', stroke: 'none', key: 'square' }]]);

/** Add date range: a calendar without its dates. */
export const AskRange = createLucideIcon('ask-range', [
  ['rect', { x: '3.5', y: '5', width: '17', height: '15', rx: '3', key: 'sheet' }],
  ['path', { d: 'M3.5 10h17M8 3v4M16 3v4', key: 'rule' }],
]);

/** Show or hide the chats column. */
export const AskSide = createLucideIcon('ask-side', [
  ['rect', { x: '3', y: '4', width: '18', height: '16', rx: '3', key: 'window' }],
  ['path', { d: 'M9 4v16', key: 'edge' }],
]);
