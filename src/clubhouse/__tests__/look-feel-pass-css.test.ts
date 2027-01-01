import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { code, hits, ratchet, ROOT, slack, walk, type Hit } from './_scan';

/**
 * The look-and-feel pass (2026-10-22, mot-04 to mot-07): the rules only a stylesheet can hold. Which sizes and widths
 * a page uses is the design's to choose (docs/design/DESIGN_GUIDE.md); that text scales, reads and comes from a role is not. Placeholder text reads
 * on one token in both themes, the weights stay on the scale's rungs, and the phone player's name wraps rather than
 * losing its surname to an ellipsis.
 */
const dir = join(process.cwd(), 'src/clubhouse/styles');
const read = (f: string) => readFileSync(join(dir, f), 'utf8');
const tokens = read('tokens.css');

describe('placeholder text', () => {
  it('is one token on the tertiary ink step, in the light and the dark theme (audit spec S1.7)', () => {
    // One ink for placeholders and tertiary words (#55524b by day, #c4bdad at night), defined once on the ink step
    // so it follows the theme; contrast-tokens.test.ts holds it at 4.5:1 on a field.
    expect(tokens.match(/--ch-text-placeholder:\s*([^;]+);/g)).toEqual(['--ch-text-placeholder: var(--ch-ink-500);']);
    expect(tokens).toMatch(/--ch-ink-500:\s*#514e47;/);
    expect(tokens).toMatch(/--ch-ink-500:\s*#c4bdad;/);
  });

  it('never sits on a faint ink: every placeholder reads at the placeholder token or darker', () => {
    const readable = ['--ch-text-placeholder', '--ch-text-tertiary', '--ch-ink-500'];
    const faint: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.css'))) {
      for (const b of read(f).split('}').filter((x) => /::placeholder[^{]*\{/.test(x))) {
        const color = /(?:^|[\s;{])color:\s*([^;]+);/.exec(b)?.[1];
        if (color && !readable.some((t) => color === `var(${t})`)) faint.push(`${f}: ${color}`);
      }
    }
    expect(faint).toEqual([]);
  });
});

describe('a coach’s own question in Ask', () => {
  it('keeps the lines it was typed on, in every look and in quick chat: a list of names stays a list', () => {
    expect(/\n\.ch-th-user \{[^}]*\}/.exec(read('coachhelm-thread.css'))?.[0]).toContain('white-space: pre-line;');
    // Nothing later takes the lines away again.
    for (const f of ['coachhelm-ask-v2.css', 'coachhelm-ask-a.css', 'quick-chat.css']) {
      expect(read(f).split('}').filter((b) => /\.ch-th-user\b[^{]*\{[^}]*white-space/.test(b))).toEqual([]);
    }
  });
});

describe('a decided card in Ask (option A)', () => {
  it('has no empty strip between its facts and the band that says what happened: a foot with nothing left in it goes', () => {
    const css = read('coachhelm-ask-a.css');
    const decided = ".ch-ask.ch-ask-a .ch-akc:not([data-phase='proposed']) .ch-akc-foot.is-panelled";
    // Everything the foot held is hidden once the card is decided, but for Details when it was left open.
    expect(css).toContain(`${decided} .ch-akc-keys,\n${decided} .ch-akc-after {\n  display: none;`);
    expect(css).toContain(`${decided}:not(:has(.ch-akc-more)) {\n  display: none;`);
  });
});

describe('weights', () => {
  it('stay on 400, 500, 600 and 700 outside the sign-in pages', () => {
    const off: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.css') && x !== 'auth.css')) {
      for (const m of read(f).matchAll(/font(?:-weight)?:\s*(\d{3})\b/g)) {
        if (!['100', '200', '300', '400', '500', '600', '700', '800', '900'].includes(m[1] ?? '')) off.push(`${f}: ${m[0]}`);
      }
    }
    expect(off).toEqual([]);
  });
});

describe('the smallest text', () => {
  // Any size from the guide's floor up is the design's to choose (docs/design/DESIGN_GUIDE.md, Text size).
  const FLOOR = 11;
  // Nothing is under the floor: the redesign lifted the phone Qualifier board's dot to 11. Add nothing here.
  const KNOWN_UNDER: string[] = [];

  it('no text is set under 11 points, in any stylesheet or type role', () => {
    const size = String.raw`(?:calc\(\s*([\d.]+)(?:px)?\s*\*\s*var\(--ch-type-k(?:-read)?\)\s*\)|([\d.]+)px)`;
    const decl = new RegExp(String.raw`(?:^|[;{\s])(font-size|font|--ch-type-[a-z0-9-]+):\s*(?:(?:italic|normal|bold|\d{3})\s+)*` + size, 'gm');
    let seen = 0;
    const under: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.css'))) {
      for (const m of read(f).matchAll(decl)) {
        const n = parseFloat(m[2] ?? m[3] ?? '');
        seen += 1;
        // 0 hides text on purpose.
        if (n > 0 && n < FLOOR) under.push(`${f}: ${m[1]}: ${n}`);
      }
    }
    expect(seen).toBeGreaterThan(100);
    expect(under).toEqual(KNOWN_UNDER);
  });
});

describe('the phone player name', () => {
  it('wraps to two balanced lines instead of an ellipsis', () => {
    const stats = read('stats.css');
    const at = stats.indexOf('  .ch-spm-head h1 {');
    const body = stats.slice(at, stats.indexOf('}', at));
    expect(body).toMatch(/-webkit-line-clamp:\s*2/);
    expect(body).toMatch(/text-wrap:\s*balance/);
    expect(body).not.toMatch(/white-space:\s*nowrap/);
    expect(body).not.toMatch(/text-overflow:\s*ellipsis/);
  });
});

/**
 * B1: type roles. Every size step has a role (`--ch-type-<n>`, `-strong`, `--ch-track-<n>`) in tokens.css; a rule is
 * moved onto them screen by screen, with before and after screenshots. Until then the raw `font:` shorthands and the
 * off-role tracking are counted per file and may only fall: a file brought onto the roles leaves the list.
 */
describe('type roles (B1)', () => {
  const css = walk(join(ROOT, 'styles'), /\.css$/);
  // `--ch-tab-font` is itself a role (tokens.css: the 14 medium step), shared by every underline tab row.
  const role = /^font:\s*var\(--ch-(?:type-(?!k\))[a-z0-9-]+|tab-font)\);$/;
  const trackOk = /^letter-spacing:\s*(var\(--ch-track-[a-z0-9-]+\)|0|normal|0\.01em|-0\.01em|-0\.02em|-0\.03em|-0\.038em);$/;

  it('every step has a regular role, a strong one and a tracking', () => {
    for (const n of [11, 12, 13, 14, 15, 16, 17, 20, 22, 28, 34]) {
      expect(tokens).toMatch(new RegExp(`--ch-type-${n}: 400 calc\\(${n} \\* var\\(--ch-type-k\\)\\)/calc\\(\\d+ \\* var\\(--ch-type-k\\)\\)`));
      expect(tokens).toMatch(new RegExp(`--ch-type-${n}-strong: 600 calc\\(${n} \\*`));
      expect(tokens).toMatch(new RegExp(`--ch-track-${n}: -?[\\d.]+(em)?;`));
    }
  });

  it('raw font shorthands only fall, file by file', () => {
    const found = hits(/(?:^|[\s;{])font:\s*[^;]+;/, css).filter((h) => !role.test(/font:\s*[^;]+;/.exec(h.text)![0]));
    const { over, stale } = ratchet(found, RAW_FONT);
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
    expect(slack(found, RAW_FONT)).toEqual([]);
  });

  it('letter-spacing is a role value, or a counted holdout that only falls', () => {
    const found = hits(/letter-spacing:\s*[^;]+;/, css).filter((h) => !trackOk.test(/letter-spacing:\s*[^;]+;/.exec(h.text)![0]));
    const { over, stale } = ratchet(found, OFF_TRACK);
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
    expect(slack(found, OFF_TRACK)).toEqual([]);
  });

  /**
   * The shorthand count can't be dodged by spelling a size or a weight as a longhand: a raw `font-size` or `font-weight`
   * (anything but inherit, initial, unset or a token) is counted per file too, and may only fall.
   */
  it('raw font-size and font-weight longhands only fall, file by file', () => {
    const found: Hit[] = [];
    for (const f of css) {
      for (const m of code(f).matchAll(/(?:^|[\s;{])(font-(?:size|weight):\s*(?![\s]|inherit|initial|unset|var\()[^;}]+);/g)) {
        found.push({ file: relative(ROOT, f), line: 0, text: m[1]! });
      }
    }
    const { over, stale } = ratchet(found, RAW_LONGHAND);
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
    expect(slack(found, RAW_LONGHAND)).toEqual([]);
  });

  /**
   * Row 27: a line height comes from the step role (its own leading) or, for a single line, from `--ch-lead-tight`
   * (1.1). The rest (a few fixed-row px leadings and legacy ratios) are counted per file and may only fall.
   */
  it('a line height is a role’s or --ch-lead-tight, or a counted holdout that only falls', () => {
    const found: Hit[] = [];
    for (const f of css) {
      for (const m of code(f).matchAll(/(?:^|[\s;{])line-height:\s*([^;}]+);/g)) {
        if (!/^(?:inherit|initial|unset|normal|var\(--ch-[a-z0-9-]+\))$/.test(m[1]!.trim())) found.push({ file: relative(ROOT, f), line: 0, text: m[0].trim() });
      }
    }
    const { over, stale } = ratchet(found, RAW_LEAD);
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
    expect(slack(found, RAW_LEAD)).toEqual([]);
  });

  /** Row 28: a rule set on a step whose tracking is not 0 carries that step's tracking, so the step reads the same everywhere. */
  it('a rule on a tracked step role sets a letter-spacing', () => {
    const bare: string[] = [];
    for (const f of css) {
      for (const [, sel, body] of code(f).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
        const step = /font: var\(--ch-type-(\d+)(?:-medium|-strong)?\);/.exec(body!)?.[1];
        if (step && !['12', '13', '14'].includes(step) && !/letter-spacing:/.test(body!) && !/\.ch-sidebar|\.ch-brand__fold/.test(sel!)) {
          bare.push(`${relative(ROOT, f)} ${sel!.trim()}`);
        }
      }
    }
    expect(bare).toEqual([]);
  });

  it('the bar title is the headline role, pushed or at a tab’s root, and the shell’s stand-in matches it', () => {
    const shell = read('shell.css');
    const rule = (sel: string) => shell.slice(shell.indexOf(sel), shell.indexOf('}', shell.indexOf(sel)));
    expect(tokens).toMatch(/--ch-type-headline: \d{3} calc\([\d.]+ \* var\(--ch-type-k-read\)\)/);
    expect(rule('  .ch-pbar__title {')).toMatch(/font: var\(--ch-type-headline\);/);
    expect(rule('  .ch-pbar__title.is-start {')).not.toMatch(/font(-size)?:|letter-spacing:/);
    expect(rule('  .ch-topbar__ptitle {')).toMatch(/font: var\(--ch-type-headline\);/);
  });

  // Coach Home's title is the display role in fact (34/41 600): every other head follows it (Nick, 1 Jan 2027, more intentionality on each screen).
  it('a desktop head without its own rule, and the green Rounds head, wear the title coach Home wears', () => {
    const face = /font: var\(--ch-type-display-xl\);\s+letter-spacing: var\(--ch-track-34\);/;
    for (const [f, sel] of [['home.css', '.ch-h-head[data-canopy-head] h1 {'], ['shell.css', "[data-ui='clubhouse'] main [data-ch-page-title] {"], ['rounds-frame.css', "[data-ui='clubhouse'] main .ch-rf .ch-rf__t {"]] as const) {
      const src = read(f);
      expect(src.slice(src.indexOf(sel), src.indexOf('}', src.indexOf(sel))), f).toMatch(face);
    }
  });

  it('every desktop page title is the large title role (34/41 700, coach Home\'s; Nick, 30 Dec 2026: one header style)', () => {
    expect(tokens).toMatch(/--ch-type-large-title: 700 calc\(34 \* var\(--ch-type-k\)\)\/calc\(41 \* var\(--ch-type-k\)\)/);
    for (const [f, sel] of [['shell.css', '.ch-hero__title {'], ['qualifiers.css', '.ch-qf-head h1 {'], ['classes.css', '.ch-cl-h h1 {']] as const) {
      const src = read(f);
      expect(src.slice(src.indexOf(sel), src.indexOf('}', src.indexOf(sel))), f).toMatch(/font: var\(--ch-type-large-title\);/);
    }
  });
});

/**
 * Raw `font:` shorthands per stylesheet left after the second codemod pass (2026-10-24, scripts/clubhouse/type-roles.mjs):
 * sizes off the steps, 700, italics, the mono face, step-sized px on chart, badge and count text or in a fixed-height
 * box, and the sign-in pages (auth.css keeps the owner's ported type, as the first pass decided). Only falls.
 */
const RAW_FONT: Record<string, number> = {
  'styles/auth.css': 27,
  'styles/base.css': 1,
  // 43 and 4: Calendar approved design A (30 Dec 2026) sets its own steps: the masthead, the week strip's days, the player’s card, 12 and 13 for the smallest lines, and the hours sheets.
  // Calendar approved design A, stage 2 part 6 (31 Dec 2026): +5, the month's names and the iPhone List's two lines, on the grid's own capped text size.
  // Stage 2 parts 5 and 8: +4, the empty weeks' and the forms' lines beside them.
  'styles/calendar.css': 52,
  'styles/classes.css': 3,
  'styles/coachhelm-dive.css': 1,
  'styles/coachhelm.css': 1,
  'styles/hero-tones.css': 1,
  'styles/home.css': 10,
  'styles/hours.css': 4,
  'styles/hub.css': 7,
  'styles/messages.css': 1,
  'styles/onboard.css': 11,
  'styles/qualifiers.css': 16,
  'styles/recruiting.css': 7,
  'styles/roster.css': 6,
  'styles/rounds-setup.css': 4,
  'styles/rounds-track.css': 20,
  // 9: two buttons drawn as rows take the page's own font (Nick, 1 Jan 2027, "They need more widgets and detail").
  'styles/rounds.css': 9,
  'styles/settings.css': 2,
  'styles/shell.css': 8,
  'styles/stats.css': 23,
  'styles/ui.css': 4,
};

/** Raw `line-height` values per stylesheet after the leading pass (2026-10-24, row 27): fixed-row px leadings and legacy ratios. Only falls. */
const RAW_LEAD: Record<string, number> = {
  'styles/calendar.css': 5, // Calendar approved design A, stage 2 part 6 (31 Dec 2026): a block's lines follow the grid's capped text size, as an hour is a fixed height
  'styles/coachhelm-ask.css': 1,
  'styles/coachhelm-thread.css': 1,
  'styles/coachhelm.css': 1,
  'styles/controls.css': 2,
  'styles/home.css': 1,
  'styles/hub.css': 7,
  'styles/messages.css': 2,
  'styles/qualifiers.css': 4,
  'styles/recruiting.css': 2,
  'styles/roster.css': 1,
  'styles/rounds-setup.css': 1,
  'styles/rounds-track.css': 1,
  'styles/rounds.css': 1,
  'styles/shell.css': 1,
  'styles/stats.css': 2,
  'styles/ui.css': 2,
  'styles/whats-new.css': 1,
};

/** Raw `font-size` and `font-weight` longhands per stylesheet on 2026-10-24 (B1). Only falls. */
const RAW_LONGHAND: Record<string, number> = {
  'styles/auth.css': 19,
  'styles/base.css': 1,
  'styles/calendar.css': 34, // Calendar approved design A (30 Dec 2026): the Day title and the view switch on the masthead; stage 2 part 6: +12, the grids' text, capped at 135%
  'styles/classes.css': 6,
  'styles/coachhelm-ask.css': 7,
  'styles/coachhelm-brief.css': 2,
  'styles/coachhelm-dive.css': 8,
  'styles/coachhelm-profile.css': 1,
  'styles/coachhelm-standing.css': 13,
  'styles/coachhelm-thread.css': 15,
  'styles/coachhelm-track.css': 1,
  'styles/coachhelm.css': 9,
  'styles/command.css': 1,
  'styles/controls.css': 16,
  'styles/hero-tones.css': 2,
  'styles/home.css': 29,
  'styles/hub.css': 36,
  'styles/messages.css': 10,
  'styles/onboard.css': 20,
  'styles/qualifiers.css': 50,
  'styles/recruiting.css': 5,
  'styles/roster.css': 5,
  'styles/rounds-recover.css': 2,
  'styles/rounds-setup.css': 12,
  'styles/rounds-track.css': 27,
  // 17: the hole plot's names, capped so they never run together on a narrow iPhone (Nick, 1 Jan 2027, "They need more widgets and detail").
  'styles/rounds.css': 17,
  'styles/settings.css': 4,
  'styles/shell.css': 16,
  'styles/stats.css': 55,
  'styles/ui.css': 18,
};

/** Off-role `letter-spacing` left after the tracking pass (2026-10-23): positive tracking on codes, initials and badges, large figures off the steps, and the sign-in pages. Only falls. */
const OFF_TRACK: Record<string, number> = {
  'styles/auth.css': 7,
  'styles/base.css': 2,
  'styles/calendar.css': 3, // Calendar approved design A (30 Dec 2026): the phone's day heading and the forms' headings
  'styles/coachhelm-dive.css': 1,
  'styles/coachhelm.css': 1,
  'styles/hero-tones.css': 1,
  'styles/home.css': 9,
  'styles/hours.css': 1, // Calendar approved design A (30 Dec 2026): the weekly limit
  'styles/hub.css': 7,
  'styles/messages-details.css': 1,
  'styles/onboard.css': 2,
  'styles/qualifiers.css': 2,
  'styles/roster.css': 1,
  'styles/rounds-track.css': 4,
  'styles/rounds.css': 2,
  'styles/settings.css': 1,
  // 4: the Ledger's h2/h3 -0.022em override is now a zero-weight default on the role tracking (visual pass 2026-10-28).
  'styles/shell.css': 3,
  'styles/stats.css': 8,
  'styles/ui.css': 3,
};

/**
 * Row 32: one section-header style and one card-title style. The shared primitives and every screen's section head
 * (a selector naming a section, set at 20 semibold) and card title (a card's title or head, at 17 semibold) read the
 * roles, with their tracking.
 */
describe('section and card titles (row 32)', () => {
  it('the primitives are the roles', () => {
    const ui = read('ui.css');
    const rule = (sel: string) => ui.slice(ui.indexOf(`\n${sel} {`), ui.indexOf('}', ui.indexOf(`\n${sel} {`)));
    expect(rule('.ch-sec__title')).toMatch(/font: var\(--ch-type-title\);\s*letter-spacing: var\(--ch-track-title\);/);
    expect(rule('.ch-surface__title')).toMatch(/font: var\(--ch-type-headline\);\s*letter-spacing: 0;/);
  });
  it('no section head or card title hand-sets the same step', () => {
    const off: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.css'))) {
      for (const [, sel, body] of read(f).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
        const last = sel!.split(',').pop()!;
        if (/font: var\(--ch-type-20-strong\);/.test(body!) && /sec|section/.test(last)) off.push(`${f} ${sel!.trim()}`);
        if (/font: var\(--ch-type-17-strong\);/.test(body!) && /card[^ ]*(title|__t\b|__h\b|-t\b|-h\b)/.test(last)) off.push(`${f} ${sel!.trim()}`);
      }
    }
    expect(off).toEqual([]);
  });
});

/**
 * CONS-39: tabular figures come from `.ch-num` (ui.css) or a primitive (ui.css, controls.css), not a local
 * `font-variant-numeric` in every screen's stylesheet. The `font` shorthand can't carry it, so each one moves with its
 * element; until then they are counted per file and may only fall.
 */
describe('tabular figures (CONS-39)', () => {
  it('local font-variant-numeric outside the primitives only falls', () => {
    const css = walk(join(ROOT, 'styles'), /\.css$/).filter((f) => !/styles\/(ui|controls|tokens)\.css$/.test(f));
    const { over, stale } = ratchet(hits(/font-variant-numeric:/, css), LOCAL_TABULAR);
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
  });
});

/** Local `font-variant-numeric` per stylesheet on 2026-10-23. Only falls. */
const LOCAL_TABULAR: Record<string, number> = {
  'styles/auth.css': 1,
  'styles/base.css': 2,
  'styles/calendar.css': 28,
  'styles/classes.css': 22,
  'styles/coachhelm-profile.css': 5,
  'styles/coachhelm-thread.css': 9,
  'styles/coachhelm.css': 4,
  'styles/home.css': 60,
  'styles/hub.css': 31,
  'styles/messages.css': 15,
  'styles/onboard.css': 8,
  'styles/qualifiers.css': 54,
  'styles/recruiting.css': 8,
  'styles/roster.css': 26,
  'styles/rounds-recover.css': 1,
  'styles/rounds-setup.css': 15,
  'styles/rounds-track.css': 35,
  'styles/rounds.css': 61,
  'styles/settings.css': 8,
  'styles/shell.css': 5,
  'styles/stats.css': 99,
};
