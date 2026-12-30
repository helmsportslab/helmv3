// node docs/clubhouse/rd-011-swap/generate.cjs [G1-C3-V1-A2]
// No argument: one file per option in css/. With a mix code: one ready file, light and dark.
const fs = require('fs');
const path = require('path');
global.window = globalThis;
require('./c4tok.js');
require('./mix.js');
const layers = { G: 'gradient', C: 'card', V: 'charts', A: 'accent' };
const slug = (s) => s.toLowerCase().replace(/[^a-z]+/g, '-');
const out = path.join(__dirname, 'css');
const both = (l, i) => MIX.scoped(l, i, false) + '\n' + MIX.scoped(l, i, true);
const write = (name, css) => fs.writeFileSync(path.join(out, name), css.trim() + '\n');
fs.mkdirSync(out, { recursive: true });
const code = process.argv[2];
if (code) {
  const n = code.match(/\d/g).map(Number);
  let css = "[data-ui='clubhouse'] { --lk-card: var(--ch-card-bg); }\n" + Object.keys(layers).map((l, i) => (n[i] ? `/* ${l}${n[i]} */\n${both(l, n[i])}` : '')).join('\n');
  // Scoreboard cards are dark on a light page, so controls and charts inside them take their dark values.
  if (n[1] === 4) css += '\n' + MIX.inside(n[2], n[3]).replaceAll(':root:root:root ', ":root:not([data-fw-theme='dark']):root ");
  write(`mix-${code.toLowerCase()}.css`, css);
} else {
  for (const l of Object.keys(layers))
    for (let i = 1; i <= 4; i++) write(`${l.toLowerCase()}${i}-${layers[l]}-${slug(MIX.S[l][i].n)}.css`, both(l, i));
}
