#!/usr/bin/env node
/**
 * The launch mark in two layers (owner, 2026-12-13: launch motion "Turn and hand-off"). The ship wheel turns while
 * the boat stays level, so LaunchMark (the ship wheel from public/Helm-Logo-New-Main.png) is split radially about the
 * wheel's centre:
 *   - LaunchWheel: the ring and its 8 spokes (every pixel at or beyond WHEEL_FROM of the centre);
 *   - LaunchBoat: the white disc and the boat (every pixel inside BOAT_TO).
 * The cut sits inside the solid green ring (3x: the ring runs from r 105 to 133), and the two layers overlap by a few
 * pixels there, so the pair never shows a seam while the wheel turns, and recombined it is LaunchMark exactly (this
 * script checks that pixel for pixel, at 1x, 2x and 3x, and exits 1 if not).
 *
 * Both layers keep LaunchMark's canvas (120x122pt), so the launch overlay (ios/App/App/CapacitorView.swift) lays them
 * out exactly as LaunchScreen.storyboard lays out LaunchMark. The wheel turns about the centre this script measures,
 * written to config/native-canvas/launch-layers.json (the Swift reads the same numbers; a test pins them).
 *
 *   node scripts/ios/launch-layers.mjs           write the imagesets and the JSON
 *   node scripts/ios/launch-layers.mjs --check   only check that what is on disk matches
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const root = join(import.meta.dirname, '..', '..');
const at = (p) => join(root, p);
const check = process.argv.includes('--check');

const ASSETS = 'ios/App/App/Assets.xcassets';
const MARK = `${ASSETS}/LaunchMark.imageset`;
const FILES = { 1: 'launch-mark.png', 2: 'launch-mark@2x.png', 3: 'launch-mark@3x.png' };
const LAYERS = { wheel: 'LaunchWheel', boat: 'LaunchBoat' };
const JSON_OUT = 'config/native-canvas/launch-layers.json';
// In points, from the wheel's centre. The ring is 35..44.33pt; the cut is in its middle with a 2pt overlap.
const WHEEL_FROM = 38.67;
const BOAT_TO = 40.67;

const raw = async (file) => {
  const { data, info } = await sharp(at(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
};

/** The wheel's centre: the middle of the white disc, from the ring's inner edge in four directions (3x pixels). */
function centreOf({ data, w }) {
  const kind = (x, y) => {
    const i = (Math.round(y) * w + Math.round(x)) * 4;
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 20) return 'clear';
    if (r > 200 && g > 200 && b > 200) return 'white';
    return g > r + 40 ? 'green' : 'other';
  };
  let cx = w / 2;
  let cy = w / 2;
  for (let pass = 0; pass < 4; pass++) {
    const edge = {};
    for (const [n, dx, dy] of [['l', -1, 0], ['r', 1, 0], ['u', 0, -1], ['d', 0, 1]]) {
      let seenGreen = false;
      for (let r = 175; r > 0; r -= 0.25) {
        const k = kind(cx + dx * r, cy + dy * r);
        if (k === 'green') seenGreen = true;
        if (seenGreen && k === 'white') {
          edge[n] = r;
          break;
        }
      }
    }
    cx += (edge.r - edge.l) / 2;
    cy += (edge.d - edge.u) / 2;
  }
  return { x: cx, y: cy };
}

/** Splits one scale into [wheel, boat] RGBA buffers. */
function split({ data, w, h }, centre, scale) {
  const wheel = Buffer.alloc(data.length);
  const boat = Buffer.alloc(data.length);
  const from = WHEEL_FROM * scale;
  const to = BOAT_TO * scale;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x + 0.5 - centre.x, y + 0.5 - centre.y);
      const i = (y * w + x) * 4;
      if (d >= from) data.copy(wheel, i, i, i + 4);
      if (d < to) data.copy(boat, i, i, i + 4);
    }
  }
  return [wheel, boat];
}

/** Source-over of b on a, straight alpha, 8-bit (what the overlay's two image views do). */
function over(top, bottom) {
  const out = Buffer.alloc(top.length);
  for (let i = 0; i < top.length; i += 4) {
    const ta = top[i + 3] / 255;
    const ba = bottom[i + 3] / 255;
    const a = ta + ba * (1 - ta);
    for (let c = 0; c < 3; c++) out[i + c] = a === 0 ? 0 : Math.round((top[i + c] * ta + bottom[i + c] * ba * (1 - ta)) / a);
    out[i + 3] = Math.round(a * 255);
  }
  return out;
}

const mark3 = await raw(`${MARK}/${FILES[3]}`);
const c3 = centreOf(mark3);
const centre = { x: +(c3.x / 3).toFixed(3), y: +(c3.y / 3).toFixed(3) };
const canvas = { width: mark3.w / 3, height: mark3.h / 3 };
let failed = false;
const report = [];
for (const scale of [1, 2, 3]) {
  const m = await raw(`${MARK}/${FILES[scale]}`);
  const cs = { x: centre.x * scale, y: centre.y * scale };
  const [wheel, boat] = split(m, cs, scale);
  // The wheel is drawn over the boat (the overlay's order); recombined, it must be LaunchMark, every pixel.
  const back = over(wheel, boat);
  let worst = 0;
  for (let i = 0; i < back.length; i += 4) {
    if (m.data[i + 3] === 0 && back[i + 3] === 0) continue;
    for (let c = 0; c < 4; c++) worst = Math.max(worst, Math.abs(back[i + c] - m.data[i + c]));
  }
  report.push({ scale, worstChannelDelta: worst });
  if (worst > 0) failed = true;
  for (const [key, buf] of [['wheel', wheel], ['boat', boat]]) {
    const dir = `${ASSETS}/${LAYERS[key]}.imageset`;
    const name = `launch-${key}${scale === 1 ? '' : `@${scale}x`}.png`;
    const png = await sharp(buf, { raw: { width: m.w, height: m.h, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
    if (check) {
      // PNG bytes can differ by encoder; compare pixels.
      if (!existsSync(at(`${dir}/${name}`))) { console.log(`missing ${dir}/${name}`); failed = true; continue; }
      const disk = await raw(`${dir}/${name}`);
      if (!disk.data.equals(buf)) { console.log(`out of date: ${dir}/${name}`); failed = true; }
    } else {
      mkdirSync(at(dir), { recursive: true });
      writeFileSync(at(`${dir}/${name}`), png);
    }
  }
}
const meta = {
  note: 'Written by scripts/ios/launch-layers.mjs. Points in LaunchMark\'s canvas; the wheel turns about centre.',
  canvas,
  centre,
  anchor: { x: +(centre.x / canvas.width).toFixed(5), y: +(centre.y / canvas.height).toFixed(5) },
  wheelFrom: WHEEL_FROM,
  boatTo: BOAT_TO,
};
if (check) {
  const disk = existsSync(at(JSON_OUT)) ? JSON.parse(readFileSync(at(JSON_OUT), 'utf8')) : null;
  if (JSON.stringify(disk) !== JSON.stringify(meta)) { console.log(`out of date: ${JSON_OUT}`); failed = true; }
} else {
  for (const key of ['wheel', 'boat']) {
    const images = [1, 2, 3].map((s) => ({ filename: `launch-${key}${s === 1 ? '' : `@${s}x`}.png`, idiom: 'universal', scale: `${s}x` }));
    writeFileSync(at(`${ASSETS}/${LAYERS[key]}.imageset/Contents.json`), `${JSON.stringify({ images, info: { author: 'xcode', version: 1 } }, null, 2)}\n`);
  }
  writeFileSync(at(JSON_OUT), `${JSON.stringify(meta, null, 2)}\n`);
}
console.log(JSON.stringify({ centre, anchor: meta.anchor, recombined: report }));
if (failed) {
  console.log('launch layers: FAIL (recombined pair differs from LaunchMark, or files out of date)');
  process.exit(1);
}
console.log(check ? 'launch layers: current' : 'launch layers: written');
