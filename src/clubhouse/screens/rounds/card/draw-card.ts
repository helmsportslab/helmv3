import { formatSigned, formatToPar } from '../../../lib/format';
import { cardLine, countText, figure, holesLine, type CardBand, type CardHole, type CardModel } from './card-model';

/**
 * P011: the round card drawn with the Canvas 2D API, from the card's data (not a rasterised copy of the page). The layout
 * is 600 units wide and is drawn at 2x, so the picture is 1200px across. The green head says whose round it is, where, the
 * score and how it ran; under it a table for each nine, the strokes gained and where the card came from (design A, approved
 * 31 Dec 2026). Numbers are centred in a cell of their own, since a canvas has no tabular-figures setting.
 */

export const CARD_W = 600;
export const CARD_SCALE = 2;

const PAD = 27;
/** The tables' own edges: the tinted hole row runs a little past the words. */
const EDGE = 17;
const HOLE_X = 110;
const HOLE_W = 48;
const TOT_X = 551;
/** The head's rows: the kicker's line, each line of the course, the tees, then the running line. */
const HEAD = { kicker: 48, course: 38, line: 30, tees: 32, run: 112, foot: 28 } as const;
const COURSE_LINES = 3;
const SCORE_W = 132;
const ROW = { head: 37, par: 33, score: 49, putts: 31, mark: 28 } as const;
const TOP_GAP = 23;
const BAND_GAP = 19;
const SG_H = 104;
const FOOT_H = 64;

export interface CardPalette {
  paper: string;
  ink: string;
  soft: string;
  rule: string;
  under: string;
  gain: string;
  loss: string;
  band: string;
  hit: string;
  brand: string;
  /** The green head: its two ends, the light at its corner, and what is written and drawn on it. */
  head: readonly [string, string];
  glow: string;
  onHead: string;
  onHeadSoft: string;
  headRule: string;
  headGain: string;
  sans: string;
}

/** What goes on the picture: the player can leave the strokes gained, or the putts and greens, off a card they share. */
export interface CardOptions {
  sg: boolean;
  tally: boolean;
}

/** The page's own tokens, read at draw time, so the card is drawn in the Clubhouse's ink and paper (light or night). */
export function readPalette(doc: Document = document): CardPalette {
  const host = doc.querySelector('[data-ui="clubhouse"]') ?? doc.documentElement;
  const cs = getComputedStyle(host);
  const t = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    paper: t('--ch-card-bg', '#fffdf9'),
    ink: t('--ch-text-primary', '#1c1b18'),
    soft: t('--ch-text-secondary', '#3a3833'),
    rule: t('--ch-border-hairline', 'rgb(28 25 18 / 0.1)'),
    under: t('--ch-score-under', '#0f5233'),
    gain: t('--ch-chart-gain', '#0f5233'),
    loss: t('--ch-chart-loss', '#7a4500'),
    band: t('--ch-bg-subtle', '#eef2ef'),
    hit: t('--ch-action', '#1f6b45'),
    brand: t('--ch-action', '#1f6b45'),
    // The masthead's own gradient (--ch-home-light), which a canvas can't read as one value: a lit green to the deep one.
    head: [t('--ch-feature-solid', '#0f4a2f'), t('--ch-green-800', '#0b3a25')],
    glow: t('--ch-band-accent', '#d9b66e'),
    onHead: t('--ch-on-green-ink', '#f4eedd'),
    onHeadSoft: t('--ch-on-green-ink-meta', '#d3e3d7'),
    headRule: t('--ch-on-green-ring', 'rgb(244 241 232 / 0.28)'),
    headGain: t('--ch-stage-gain', '#8fd3aa'),
    sans: t('--ch-font-sans', 'system-ui, sans-serif'),
  };
}

const bandRows = (m: CardModel, o: CardOptions) => ({ putts: o.tally && m.rows.putts, fir: o.tally && m.rows.fir, gir: o.tally && m.rows.gir });

function bandHeight(m: CardModel, o: CardOptions): number {
  const r = bandRows(m, o);
  return ROW.head + ROW.par + ROW.score + (r.putts ? ROW.putts : 0) + (r.fir ? ROW.mark : 0) + (r.gir ? ROW.mark : 0);
}

const headHeight = (m: CardModel, lines: number): number => HEAD.kicker + lines * HEAD.course + HEAD.tees + (cardLine(m).length ? HEAD.run : 0) + HEAD.foot;

/** The picture's height in layout units, so the canvas can be sized before anything is drawn. `lines` is how many the course's name takes. */
export function cardHeight(m: CardModel, o: CardOptions, lines = 1): number {
  const bands = m.bands.length ? TOP_GAP + m.bands.length * bandHeight(m, o) + (m.bands.length - 1) * BAND_GAP : 0;
  return headHeight(m, lines) + bands + (o.sg && m.sg ? SG_H : 0) + FOOT_H;
}

const FONT = (p: Pick<CardPalette, 'sans'>, w: 400 | 500 | 600, px: number) => `${w} ${px}px ${p.sans}`;

/** The text cut to a width with an ellipsis, for a long course name. */
function fit(g: CanvasRenderingContext2D, text: string, width: number): string {
  if (g.measureText(text).width <= width) return text;
  let s = text;
  while (s.length > 1 && g.measureText(s + '…').width > width) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}

/** The course's name over up to three lines, broken between words; what is still too long is cut with an ellipsis. */
export function courseLines(g: CanvasRenderingContext2D, m: CardModel, p: Pick<CardPalette, 'sans'>): string[] {
  const width = CARD_W - PAD * 2 - SCORE_W;
  g.font = FONT(p, 600, 32);
  const lines: string[] = [];
  for (const word of m.course.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (g.measureText(`${last} ${word}`).width <= width || lines.length === COURSE_LINES)) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.map((l) => fit(g, l, width));
}

function rrect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  if (typeof g.roundRect === 'function') g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
}

function hline(g: CanvasRenderingContext2D, y: number, color: string, x1 = PAD, x2 = CARD_W - PAD, width = 1): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x1, y);
  g.lineTo(x2, y);
  g.stroke();
}

/** One hole's notation: a circle for a birdie, a double circle for an eagle or better, a square for a bogey, a double square for a double bogey or worse. */
function drawMark(g: CanvasRenderingContext2D, p: CardPalette, mark: NonNullable<CardHole['mark']>, cx: number, cy: number): void {
  g.lineWidth = 2;
  if (mark === 'birdie' || mark === 'eagle') {
    g.strokeStyle = p.under;
    g.beginPath();
    g.arc(cx, cy, 16, 0, Math.PI * 2);
    g.stroke();
    if (mark === 'eagle') {
      g.beginPath();
      g.arc(cx, cy, 20, 0, Math.PI * 2);
      g.stroke();
    }
    return;
  }
  g.strokeStyle = p.ink;
  rrect(g, cx - 16, cy - 16, 32, 32, 6);
  g.stroke();
  if (mark === 'double') {
    rrect(g, cx - 20, cy - 20, 40, 40, 9);
    g.stroke();
  }
}

/** A dot for a hit, a ring for a miss; a hole it doesn't apply to is left blank, as on the page. */
function drawYesNo(g: CanvasRenderingContext2D, p: CardPalette, v: boolean | null, cx: number, cy: number): void {
  if (v == null) return;
  g.beginPath();
  g.arc(cx, cy, v ? 6 : 5, 0, Math.PI * 2);
  if (v) {
    g.fillStyle = p.hit;
    g.fill();
  } else {
    g.strokeStyle = p.soft;
    g.lineWidth = 1.8;
    g.stroke();
  }
}

function drawBand(g: CanvasRenderingContext2D, p: CardPalette, m: CardModel, o: CardOptions, b: CardBand, top: number): void {
  const r = bandRows(m, o);
  const colX = (i: number) => HOLE_X + HOLE_W * i;
  const cell = (text: string, x: number, y: number, font: string, color: string) => {
    g.font = font;
    g.fillStyle = color;
    g.fillText(text, x, y);
  };
  const row = (label: string, y: number, strong = false) => {
    g.textAlign = 'left';
    cell(label, PAD, y, FONT(p, strong ? 600 : 500, 18), strong ? p.ink : p.soft);
    g.textAlign = 'center';
  };
  let y = top;
  // The hole numbers, on a tinted head.
  g.fillStyle = p.band;
  rrect(g, EDGE, y, CARD_W - EDGE * 2, ROW.head, 4);
  g.fill();
  row('Hole', y + 25, true);
  b.holes.forEach((h, i) => cell(String(h.label), colX(i), y + 25, FONT(p, 500, 17), p.soft));
  cell(b.label, TOT_X, y + 25, FONT(p, 600, 18), p.ink);
  y += ROW.head;
  row('Par', y + 21);
  b.holes.forEach((h, i) => cell(figure(h.par), colX(i), y + 21, FONT(p, 400, 17), p.soft));
  cell(figure(b.par), TOT_X, y + 21, FONT(p, 400, 17), p.soft);
  y += ROW.par;
  // Score, with its marks.
  row('Score', y + 29, true);
  b.holes.forEach((h, i) => {
    const cy = y + 23;
    if (h.mark) drawMark(g, p, h.mark, colX(i), cy);
    cell(figure(h.score), colX(i), cy + 7, FONT(p, 600, 20), h.mark === 'birdie' || h.mark === 'eagle' ? p.under : p.ink);
  });
  cell(figure(b.score), TOT_X, y + 30, FONT(p, 600, 21), p.ink);
  y += ROW.score;
  if (r.putts || r.fir || r.gir) hline(g, y - 1, p.rule, EDGE, CARD_W - EDGE);
  if (r.putts) {
    row('Putts', y + 21);
    b.holes.forEach((h, i) => {
      const three = h.putts != null && h.putts >= 3;
      cell(figure(h.putts), colX(i), y + 21, FONT(p, three ? 600 : 400, 17), three ? p.loss : p.soft);
    });
    cell(figure(b.putts), TOT_X, y + 21, FONT(p, 400, 17), p.soft);
    y += ROW.putts;
  }
  for (const [key, label] of [['fir', 'FIR'], ['gir', 'GIR']] as const) {
    if (!r[key]) continue;
    row(label, y + 20);
    b.holes.forEach((h, i) => drawYesNo(g, p, h[key], colX(i), y + 14));
    cell(countText(b[key]), TOT_X, y + 20, FONT(p, 400, 17), p.soft);
    y += ROW.mark;
  }
}

/** The green head: whose round, the course, the tees, the score, and the running score to par with a dot where it moved. */
function drawHead(g: CanvasRenderingContext2D, p: CardPalette, m: CardModel, lines: readonly string[], height: number): void {
  const wash = g.createLinearGradient?.(0, 0, CARD_W * 0.7, height);
  wash?.addColorStop(0, p.head[0]);
  wash?.addColorStop(1, p.head[1]);
  g.fillStyle = wash ?? p.head[0];
  g.fillRect(0, 0, CARD_W, height);
  const light = g.createRadialGradient?.(CARD_W, 0, 0, CARD_W, 0, CARD_W * 0.65);
  if (light) {
    light.addColorStop(0, p.glow);
    light.addColorStop(1, 'transparent');
    g.globalAlpha = 0.14;
    g.fillStyle = light;
    g.fillRect(0, 0, CARD_W, height);
    g.globalAlpha = 1;
  }
  const wide = CARD_W - PAD * 2 - SCORE_W;
  g.textAlign = 'left';
  g.fillStyle = p.onHeadSoft;
  g.font = FONT(p, 500, 19);
  g.fillText(fit(g, m.kicker, wide), PAD, HEAD.kicker);
  g.fillStyle = p.onHead;
  g.font = FONT(p, 600, 32);
  lines.forEach((l, i) => g.fillText(l, PAD, HEAD.kicker + HEAD.course * (i + 1) + 2));
  const sub = [m.tees, m.partial ? holesLine(m) : null].filter(Boolean).join(', ');
  let y = HEAD.kicker + lines.length * HEAD.course + HEAD.tees;
  g.fillStyle = p.onHeadSoft;
  g.font = FONT(p, 500, 19);
  g.fillText(fit(g, sub, wide), PAD, y);
  g.textAlign = 'right';
  g.fillStyle = p.onHead;
  g.font = FONT(p, 600, 76);
  g.fillText(figure(m.total.score), CARD_W - PAD, 106);
  g.font = FONT(p, 600, 23);
  g.fillStyle = p.onHeadSoft;
  g.fillText(formatToPar(m.total.toPar), CARD_W - PAD, 140);
  const run = cardLine(m);
  if (!run.length) return;
  y += HEAD.line;
  const slots = Math.max(1, m.bands.length * 9 - 1);
  const lo = Math.min(0, ...run.map((r) => r.cum));
  const hi = Math.max(0, ...run.map((r) => r.cum));
  const unit = Math.min(38, (HEAD.run - HEAD.line) / Math.max(1, hi - lo));
  const x = (at: number) => PAD + (at / slots) * (CARD_W - PAD * 2);
  // Better is up, as on the page.
  const at = (v: number) => y + (v - lo) * unit;
  hline(g, at(0), p.headRule);
  g.strokeStyle = p.onHead;
  g.lineWidth = 2.4;
  g.lineJoin = 'round';
  g.beginPath();
  run.forEach((r, i) => (i ? g.lineTo(x(r.at), at(r.cum)) : g.moveTo(x(r.at), at(r.cum))));
  g.stroke();
  for (const r of run) {
    if (!r.delta) continue;
    g.fillStyle = r.delta < 0 ? p.headGain : p.onHead;
    g.beginPath();
    g.ellipse(x(r.at), at(r.cum), 5.4, 5.4, 0, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * Draws the card into a context whose coordinate space is already scaled by CARD_SCALE; returns its height in layout units.
 * The caller sizes the canvas with `cardHeight` first.
 */
export function drawRoundCard(g: CanvasRenderingContext2D, m: CardModel, o: CardOptions, p: CardPalette): number {
  g.textBaseline = 'alphabetic';
  const lines = courseLines(g, m, p);
  const H = cardHeight(m, o, lines.length);
  g.fillStyle = p.paper;
  g.fillRect(0, 0, CARD_W, H);
  let y = headHeight(m, lines.length);
  drawHead(g, p, m, lines, y);
  if (m.bands.length) y += TOP_GAP;
  m.bands.forEach((b, i) => {
    drawBand(g, p, m, o, b, y);
    y += bandHeight(m, o) + (i < m.bands.length - 1 ? BAND_GAP : 0);
  });
  // Strokes gained is the strip at the foot: the total, then the four legs.
  if (o.sg && m.sg) {
    if (m.bands.length) hline(g, y + 20, p.rule, EDGE, CARD_W - EDGE);
    const tone = (v: number | null) => (v == null || Math.abs(v) < 0.05 ? p.ink : v > 0 ? p.gain : p.loss);
    g.textAlign = 'left';
    g.fillStyle = p.ink;
    g.font = FONT(p, 600, 18);
    g.fillText('Strokes gained', PAD, y + 59);
    g.fillStyle = tone(m.sg.total);
    g.font = FONT(p, 600, 30);
    g.fillText(formatSigned(m.sg.total), PAD, y + 95);
    m.sg.legs.forEach((l, i) => {
      const x = 243 + i * 101;
      g.textAlign = 'center';
      g.fillStyle = p.soft;
      g.font = FONT(p, 500, 17);
      g.fillText(l.short, x, y + 59);
      g.fillStyle = tone(l.value);
      g.font = FONT(p, 600, 22);
      g.fillText(formatSigned(l.value), x, y + 93);
    });
    y += SG_H;
  }
  // The foot: where the card came from, GolfHelm in the brand green, and the team when it is known.
  if (m.bands.length || (o.sg && m.sg)) hline(g, H - FOOT_H, p.rule, EDGE, CARD_W - EDGE);
  g.textAlign = 'left';
  g.fillStyle = p.brand;
  g.font = FONT(p, 600, 22);
  g.fillText('GolfHelm', PAD, H - 26);
  if (m.team) {
    g.textAlign = 'right';
    g.fillStyle = p.soft;
    g.font = FONT(p, 500, 18);
    g.fillText(fit(g, m.team, CARD_W - PAD * 2 - 130), CARD_W - PAD, H - 26);
  }
  return H;
}

/** Loads every weight the card draws before anything is drawn: a canvas does not wait for a font a page has not used yet. */
export async function loadCardFonts(p: CardPalette, doc: Document = document): Promise<void> {
  const fonts = doc.fonts;
  if (!fonts) return;
  try {
    await Promise.all(([400, 500, 600] as const).map((w) => fonts.load(`${w} 16px ${p.sans}`, '0123456789+−—ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz')));
    await fonts.ready;
  } catch {
    // The page's fallback type draws the card, which is better than no card.
  }
}

/** The card as a canvas, 1200px wide. */
export async function renderCardCanvas(m: CardModel, o: CardOptions, doc: Document = document): Promise<HTMLCanvasElement | null> {
  const p = readPalette(doc);
  await loadCardFonts(p, doc);
  const canvas = doc.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g) return null;
  // The course is measured first: how many lines it takes sets the height, and sizing a canvas clears it.
  const lines = courseLines(g, m, p).length;
  canvas.width = CARD_W * CARD_SCALE;
  canvas.height = Math.round(cardHeight(m, o, lines) * CARD_SCALE);
  g.scale(CARD_SCALE, CARD_SCALE);
  drawRoundCard(g, m, o, p);
  return canvas;
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}
