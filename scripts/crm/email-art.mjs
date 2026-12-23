/**
 * Draws the pictures the designed emails carry (src/lib/crm/email-designs.ts) into public/email/. Run it by hand after
 * a change here, look at what it drew, and commit the pictures:
 *
 *   npm run dev                                       (the leaderboard is a photo of the real screen, preview data)
 *   node scripts/crm/email-art.mjs http://localhost:3000
 *
 * Mail programs show a picture as it is: no web fonts, no SVG. So the words in one are drawn here, large enough to read
 * at phone width, and everything a coach has to know is also in the email's own text.
 */
/* global document, NodeFilter -- used inside the page */
import { readFileSync } from 'node:fs';
import { webkit } from 'playwright';

const app = process.argv[2] ?? 'http://localhost:3000';
const OUT = 'public/email';
const GREEN = '#0b3a25';
const BRASS = '#d9b66e'; // --ch-brass-glyph
const IVORY = '#f4efe2';
const FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wdth,wght@75..100,400..700&family=Nanum+Pen+Script&display=block">';

/** The brass glyph, as src/clubhouse/ui/HelmGlyph.tsx draws it. */
const ring = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const ball = [[150, 150, 58], [150, 126, 14.5], [124, 144, 13.05], [176, 144, 13.05], [137, 169, 12.325], [163, 169, 12.325]].map((c) => ring(...c)).join('');
const glyph = (size, color = BRASS) => `<svg width="${size}" height="${size}" viewBox="0 0 300 300" style="display:block"><g fill="none" stroke="${color}"><circle cx="150" cy="150" r="94" stroke-width="26"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((d) => `<line x1="150" y1="46" x2="150" y2="17" stroke-width="30" stroke-linecap="round" transform="rotate(${d} 150 150)"/>`).join('')}</g><path d="${ball}" fill="${color}" fill-rule="evenodd"/></svg>`;
const lockup = (size, ink = IVORY) => `<div style="display:flex;align-items:center;gap:${size * 0.3}px">${glyph(size)}<span style="font:600 ${size * 0.62}px/1 'Instrument Sans';letter-spacing:-.015em;color:${ink}">GolfHelm</span></div>`;

// ── The card: a front nine in pencil, and the three-putts in the coach's red pen ──
const PAR = [4, 5, 3, 4, 4, 3, 5, 4, 4];
const SCORE = [4, 5, 3, 5, 4, 4, 4, 5, 5];
const PUTTS = [2, 2, 2, 3, 2, 3, 1, 2, 3];
const sum = (a) => a.reduce((x, y) => x + y, 0);
/** No two marks by hand are the same: each leans and sits a little differently, the same way every time this runs. */
const lean = (i, by) => Math.sin(i * 12.9898 + by * 78.233) * by;
const mark = (score, par, i) =>
  score < par ? `<svg class="m" viewBox="0 0 80 80"><path d="M40 7C62 6 74 21 73 41S56 74 37 73 6 58 8 37 24 6 46 9" transform="rotate(${lean(i, 14)} 40 40)"/></svg>`
  : score > par ? `<svg class="m" viewBox="0 0 80 80"><path d="M11 12L69 9 71 69 9 71 12 8" transform="rotate(${lean(i, 3)} 40 40)"/></svg>` : '';
const red = (i) => `<svg class="m red" viewBox="0 0 80 80"><path d="M44 5C67 7 78 24 74 45S51 77 31 73 3 52 8 31 29 3 54 9" transform="rotate(${lean(i, 20)} 40 40)"/></svg>`;
const hand = (n, i, extra = '') => `<td class="w"><span style="transform:translate(${lean(i, 3)}px,${lean(i + 4, 3)}px) rotate(${lean(i, 4)}deg)">${n}</span>${extra}</td>`;
const card = `<style>
  .card{width:1010px;background:#fbf8ef;padding:26px 30px 34px;transform:rotate(-1.4deg);box-shadow:0 2px 3px rgb(0 0 0/.35),0 26px 50px rgb(0 0 0/.35);font-family:'Instrument Sans'}
  .top{display:flex;justify-content:space-between;align-items:flex-end;padding:0 4px 14px;font:600 30px/1 'Instrument Sans';font-stretch:80%;letter-spacing:.02em;color:${GREEN}}
  .top b{font:400 62px/.7 'Nanum Pen Script';color:#3a3a40;display:inline-block;padding:0 90px 0 14px;border-bottom:2px solid #b9b39f}
  table{border-collapse:collapse;width:100%;table-layout:fixed} th:first-child,td:first-child{width:158px;text-align:left;padding-left:16px;font:600 33px/1 'Instrument Sans';font-stretch:85%}
  td,th{border:2px solid #b9c4b4;height:76px;text-align:center;font:500 37px/1 'Instrument Sans';font-stretch:85%;color:${GREEN};position:relative;padding:0}
  th{background:${GREEN};color:${IVORY};border-color:${GREEN}} .par td{background:#e6ecdf} td:last-child,th:last-child{width:104px}
  .w{height:98px} .w span{display:block;font:400 74px/1 'Nanum Pen Script';color:#34343a;margin-top:-2px} .m{position:absolute;inset:0;margin:auto;width:70px;height:70px;fill:none;stroke:#34343a;stroke-width:3.2;stroke-linecap:round;opacity:.85}
  .red{width:78px;height:78px;stroke:#c8321f;stroke-width:5;opacity:.95}
</style><div class="card"><div class="top"><span>Player <b>Eli</b></span><span>Front nine</span></div><table>
  <tr><th>Hole</th>${PAR.map((_, i) => `<th>${i + 1}</th>`).join('')}<th>Out</th></tr>
  <tr class="par"><td>Par</td>${PAR.map((n) => `<td>${n}</td>`).join('')}<td>${sum(PAR)}</td></tr>
  <tr><td>Score</td>${SCORE.map((n, i) => hand(n, i, mark(n, PAR[i], i))).join('')}${hand(sum(SCORE), 11)}</tr>
  <tr><td>Putts</td>${PUTTS.map((n, i) => hand(n, i + 20, n > 2 ? red(i) : '')).join('')}${hand(sum(PUTTS), 31)}</tr>
</table></div>`;

// ── An index card on the same green: the list before a season, two of it done ──
const TODO = ['Roster', 'Events and trips', 'Qualifier', 'Everyone enters a round'];
const tick = (i) => `<svg viewBox="0 0 80 80" style="position:absolute;left:-6px;top:-26px;width:84px;height:84px;fill:none;stroke:#c8321f;stroke-width:6;stroke-linecap:round;stroke-linejoin:round"><path d="M14 44C22 50 27 57 31 66 40 42 54 22 74 8" transform="rotate(${lean(i, 6)} 40 40)"/></svg>`;
const index = `<style>
  .ix{width:880px;background:#fdfcf7;transform:rotate(1.2deg);box-shadow:0 2px 3px rgb(0 0 0/.35),0 26px 50px rgb(0 0 0/.35);font:400 70px/1 'Nanum Pen Script';color:#2b3a67;padding:0 0 34px}
  .ix p{margin:0;height:88px;display:flex;align-items:flex-end;padding:0 0 4px 58px;border-bottom:2px solid #b4cbdc;box-sizing:border-box} .ix p:first-child{height:112px;border-bottom:3px solid #d9705f;font-size:80px}
  .bx{position:relative;width:42px;height:42px;margin:0 34px 14px 0;flex:none} .bx::before{content:'';position:absolute;inset:0;border:4px solid #2b3a67;border-radius:5px 3px 6px 4px;transform:rotate(-2deg)} .ix i{font-style:normal;display:block}
</style><div class="ix"><p>Before the first event</p>${TODO.map((t, i) => `<p><span class="bx">${i < 2 ? tick(i) : ''}</span><i style="transform:rotate(${lean(i, 0.7)}deg)">${t}</i></p>`).join('')}</div>`;

const picture = (file) => `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`;
const browser = await webkit.launch();

/** Draws one picture at the size it is saved in. An email shows it at half that, so it is sharp on a phone. */
async function draw(name, width, height, html, { background = GREEN, jpeg = false } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`${FONTS}<body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;background:${background};display:flex;align-items:center;justify-content:center">${html}</body>`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${OUT}/${name}.${jpeg ? 'jpg' : 'png'}`, ...(jpeg && { type: 'jpeg', quality: 86 }) });
  await page.close();
  console.log(name);
}

/** The real tournament board, with the preview's made-up team. */
async function board() {
  const page = await browser.newPage({ viewport: { width: 402, height: 1400 }, deviceScaleFactor: 3 });
  await page.goto(`${app}/clubhouse-preview/team-rounds`, { waitUntil: 'networkidle' });
  const box = page.locator('section, article, div').filter({ has: page.getByText('Fall Finale', { exact: true }) }).filter({ hasText: 'Team low' }).last();
  await box.scrollIntoViewIfNeeded();
  await page.addStyleTag({ content: 'nextjs-portal{display:none}' });
  // The preview's course is a real one, and it isn't ours to put in an advert.
  await box.evaluate((el) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) walk.currentNode.data = walk.currentNode.data.replace('Finley Golf Club', 'Lakeside');
  });
  await page.waitForTimeout(600);
  const shot = await box.screenshot();
  await page.close();
  return `data:image/png;base64,${shot.toString('base64')}`;
}

await Promise.all([
  draw('golfhelm', 360, 80, `<div style="width:360px">${lockup(72)}</div>`),
  draw('golfhelm-mark', 112, 112, glyph(84)),
  draw('scorecard', 1120, 600, card),
  draw('index-card', 1120, 640, index),
  draw('clubhouse', 1120, 560, `<div style="position:relative;width:1120px;height:560px;background:url(${picture('public/clubhouse/auth/course-arrival-wide.jpg')}) 22% 68%/1500px"></div>`, { jpeg: true }),
  board().then((src) => draw('leaderboard', 1120, 1010, `<img src="${src}" style="width:900px;border-radius:40px;box-shadow:0 30px 60px rgb(60 45 10/.28)">`, { background: '#e6dcc3' })),
]);
await browser.close();
