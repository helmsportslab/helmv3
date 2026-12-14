#!/usr/bin/env node
/**
 * The page's Helm mark, for the app's launch hand-off (ios/App/App/CapacitorView.swift, HelmLaunchOverlay): the overlay's
 * mark glides into the sign-in lockup's mark and, in the last 120 ms, crossfades into this image of it, drawn at the
 * lockup's rect, before the page shows its own. Rendered from the page's component (src/clubhouse/ui/HelmMark.tsx,
 * through react-dom/server) at the lockup's 28pt, so the two cannot drift apart.
 *
 *   node scripts/ios/launch-web-mark.mjs           write ios/App/App/Assets.xcassets/LaunchWebMark.imageset (1x, 2x, 3x)
 *   node scripts/ios/launch-web-mark.mjs --check   exit 1 if the imageset on disk is not what the component renders
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = join(import.meta.dirname, '..', '..');
const require = createRequire(join(root, 'package.json'));
const ts = require('typescript');
const sharp = require('sharp');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const POINTS = 28;
const set = join(root, 'ios/App/App/Assets.xcassets/LaunchWebMark.imageset');
const check = process.argv.includes('--check');

const source = readFileSync(join(root, 'src/clubhouse/ui/HelmMark.tsx'), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const temp = join(root, 'node_modules', '.cache', 'helm-launch-web-mark.mjs');
mkdirSync(join(root, 'node_modules', '.cache'), { recursive: true });
writeFileSync(temp, js);
const { HelmMark } = await import(pathToFileURL(temp).href);
rmSync(temp, { force: true });
const svg = renderToStaticMarkup(React.createElement(HelmMark, { size: POINTS }))
  .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');

const files = { 1: 'launch-web-mark.png', 2: 'launch-web-mark@2x.png', 3: 'launch-web-mark@3x.png' };
const raw = async (input) => sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
let worst = 0;
if (!check) mkdirSync(set, { recursive: true });
for (const [scale, name] of Object.entries(files)) {
  const px = POINTS * Number(scale);
  const png = await sharp(Buffer.from(svg), { density: 72 * Number(scale) }).resize(px, px).png({ compressionLevel: 9 }).toBuffer();
  if (check) {
    const file = join(set, name);
    if (!existsSync(file)) {
      console.error(`launch web mark: missing ${name}`);
      process.exit(1);
    }
    const [want, have] = await Promise.all([raw(png), raw(file)]);
    if (want.info.width !== have.info.width || want.info.height !== have.info.height) {
      console.error(`launch web mark: ${name} is ${have.info.width}x${have.info.height}, want ${px}x${px}`);
      process.exit(1);
    }
    for (let i = 0; i < want.data.length; i++) worst = Math.max(worst, Math.abs(want.data[i] - have.data[i]));
  } else {
    writeFileSync(join(set, name), png);
  }
}
if (!check) {
  const contents = {
    images: Object.entries(files).map(([scale, filename]) => ({ filename, idiom: 'universal', scale: `${scale}x` })),
    info: { author: 'xcode', version: 1 },
  };
  writeFileSync(join(set, 'Contents.json'), `${JSON.stringify(contents, null, 2)}\n`);
  console.log(`launch web mark: wrote ${POINTS}pt at 1x, 2x, 3x`);
} else if (worst > 2) {
  console.error(`launch web mark: stale (worst channel delta ${worst}); run node scripts/ios/launch-web-mark.mjs`);
  process.exit(1);
} else {
  console.log(`launch web mark: current (worst channel delta ${worst})`);
}
