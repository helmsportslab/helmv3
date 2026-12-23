/**
 * Designed emails to start from. Each is a whole HTML page that a template keeps as its own copy, and its words
 * are changed piece by piece (email-words.ts), so a paragraph is one <p> and a button's words are in it once.
 *
 * Each one is built round a thing a golf coach handles: a scorecard, a leaderboard, a guest pass, a tee sheet, an index
 * card. Not round a headline in a rounded box with a pill under it, which is what every other sales email is (owner,
 * 2026-12-22: "create templates that don't look so ai slop"). The pictures are drawn by scripts/crm/email-art.mjs.
 *
 * Built for the mail programs as they are: tables, styles on each tag, and nothing that only works in a browser. They
 * say what is true for every coach: no prices, no numbers, no "programs in your conference". A picture carries
 * nothing that the words don't, because Outlook hides pictures until it's asked.
 */
import type { TemplateCategory } from '@/app/golf/actions/crm-templates';
import { BOOK_IN_EMAIL } from './booking-link';
import { DEMO_IN_EMAIL as THEIR_DEMO } from './demo-link';
import { LOGO_MARK } from './email-logo';
import { escapeHtml } from './merge-tags';
import type { CrmSettings } from './settings';

export interface EmailDesign {
  id: 'letter' | 'scorecard' | 'leaderboard' | 'guest-pass' | 'tee-sheet' | 'questions' | 'index-card';
  name: string;
  /** When to use it. */
  when: string;
  category: TemplateCategory;
  subject: string;
  html: (sender: CrmSettings) => string;
}

/** "Hi Coach," to someone whose name isn't on file. */
const GREETING = 'Hi Coach {last_name|},';

/** Clubhouse's own: its deep green, its ivory and the brass of the wheel. No pure white or black, which a dark inbox turns around hardest. */
export const COLORS = { paper: '#fffefb', ink: '#1c1b18', text: '#3a3833', quiet: '#5f5b52', line: '#d8d2c2', green: '#0b3a25', onGreen: '#f4efe2', mat: '#f4efe2' } as const;
const FONT = "font-family:'Instrument Sans','Helvetica Neue',Helvetica,Arial,sans-serif;";

const p = (words: string, style = '') => `<p style="margin:0 0 16px 0;${FONT}font-size:16px;line-height:25px;color:${COLORS.text};${style}">${words}</p>`;
const headline = (words: string) => `<h1 style="margin:0 0 18px 0;${FONT}font-size:26px;line-height:31px;font-weight:600;letter-spacing:-0.4px;color:${COLORS.green};">${words}</h1>`;
const table = (inside: string, style = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${style && ` style="${style}"`}>${inside}</table>`;

/** The table cell holds the colour and Outlook's padding, so it is a whole button there too, with pictures off as well. */
const button = (words: string, href: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 24px 0;"><tr>
            <td align="center" bgcolor="${COLORS.green}" style="background-color:${COLORS.green};border-radius:3px;mso-padding-alt:13px 22px;"><a href="${href}" style="display:inline-block;padding:13px 22px;${FONT}font-size:16px;line-height:20px;font-weight:600;color:${COLORS.onGreen};text-decoration:none;">${words}</a></td>
          </tr></table>`;

const link = (words: string, href: string) => `<a href="${escapeHtml(href)}" style="color:${COLORS.green};text-decoration:underline;">${words}</a>`;
const BOOKING = p(`Would you rather talk first? ${link('Pick a time that suits you', BOOK_IN_EMAIL)}.`);
const signed = ({ signOff }: CrmSettings) => p(signOff.trim() ? `${escapeHtml(signOff.trim())}<br>GolfHelm` : 'The GolfHelm team', 'margin-bottom:0;');

/** A picture as wide as the email. The size is the one it is drawn at, so the space is held before it loads. */
const picture = (file: string, height: number, alt: string) => `<img src="https://helmsportslabs.com/email/${file}" alt="${alt}" width="560" height="${height}" style="display:block;border:0;width:100%;max-width:560px;height:auto;${FONT}font-size:14px;line-height:20px;color:${COLORS.onGreen};">`;

/** The wheel on its green, across the top. */
const BAND = `<tr><td align="left" bgcolor="${COLORS.green}" style="background-color:${COLORS.green};padding:18px 24px;"><img src="https://helmsportslabs.com/email/golfhelm.png" alt="GolfHelm" width="180" height="40" style="display:block;border:0;${FONT}font-size:20px;font-weight:600;color:${COLORS.onGreen};"></td></tr>`;
/** For a letter, which has no band: the mark alone, as a stamp at its head. */
const STAMP = `<tr><td align="left" style="padding:28px 24px 0 24px;"><img src="${LOGO_MARK}" alt="GolfHelm" width="48" height="48" style="display:block;border:0;"></td></tr>`;
const full = (inside: string, color: string) => `<tr><td align="left" bgcolor="${color}" style="background-color:${color};">${inside}</td></tr>`;

function page(sender: CrmSettings, title: string, preview: string, top: string, parts: string[]): string {
  const small = `margin:0;${FONT}font-size:13px;line-height:20px;color:${COLORS.quiet};`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${title}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLORS.paper};-webkit-text-size-adjust:100%;" bgcolor="${COLORS.paper}">
  <div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${COLORS.paper};">${preview}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.paper}" style="background-color:${COLORS.paper};">
    <tr><td align="center" style="padding:0;">
      <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
        ${top}
        <tr><td align="left" style="padding:26px 24px 28px 24px;">
          ${parts.filter(Boolean).join('\n          ')}
        </td></tr>
        <tr><td align="left" style="padding:0 24px 32px 24px;">
          ${table(`<tr><td align="left" style="border-top:1px solid ${COLORS.line};padding:14px 0 0 0;">${sender.postalAddress.trim() ? `<p style="${small}">${escapeHtml(sender.postalAddress.trim())}</p>` : ''}<p style="${small}"><a href="{unsubscribe_url}" style="color:${COLORS.quiet};text-decoration:underline;">Unsubscribe</a></p></td></tr>`)}
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
}

/** A line of a guest pass: what it asks, and what is written on it. */
const passLine = (label: string, words: string, last = false) => `<tr>
              <td width="76" valign="top" align="left" style="padding:11px 0;${last ? '' : `border-bottom:1px solid ${COLORS.line};`}"><p style="margin:0;${FONT}font-size:14px;line-height:23px;color:${COLORS.quiet};">${label}</p></td>
              <td valign="top" align="left" style="padding:11px 0;${last ? '' : `border-bottom:1px solid ${COLORS.line};`}"><p style="margin:0;${FONT}font-size:17px;line-height:23px;font-weight:600;color:${COLORS.ink};">${words}</p></td>
            </tr>`;

/** A line of the week: the day in the margin, and what happens. */
const day = (name: string, what: string, detail: string) => `<tr>
              <td width="64" valign="top" align="left" style="border-top:1px solid ${COLORS.line};padding:13px 0;"><p style="margin:0;${FONT}font-size:16px;line-height:23px;font-weight:600;color:${COLORS.green};">${name}</p></td>
              <td valign="top" align="left" style="border-top:1px solid ${COLORS.line};padding:13px 0;"><p style="margin:0;${FONT}font-size:16px;line-height:23px;color:${COLORS.text};"><strong style="color:${COLORS.ink};">${what}</strong><br>${detail}</p></td>
            </tr>`;

const question = (asked: string, answer: string) => `<p style="margin:0 0 2px 0;${FONT}font-size:18px;line-height:25px;font-weight:600;color:${COLORS.green};">${asked}</p>
          ${p(answer, 'margin-bottom:20px;')}`;

export const DESIGNS: readonly EmailDesign[] = [
  {
    id: 'letter',
    name: 'A plain letter',
    when: 'A first email that should read like you sat down and wrote it',
    category: 'cold_outreach',
    subject: 'Golf at {school|your school}',
    html: (s) =>
      page(s, 'A letter from GolfHelm', 'Who builds it, what it does, and where to look.', STAMP, [
        p(GREETING),
        p('I work on GolfHelm, an app for college golf teams.'),
        p('Your players enter their own rounds. You see strokes gained for each of them, so you know who should be on the putting green and who should be hitting wedges. Practices, travel and messages are in the same place.'),
        p(`I could tell you more, but it’s quicker to look. ${link('This is a whole team, open for you to click through', THEIR_DEMO)}. It asks who you are, and there’s no password.`),
        p(`If it isn’t for you, tell me why. That helps too. And if you’d rather talk: ${link('Pick a time that suits you', BOOK_IN_EMAIL)}.`),
        signed(s),
      ]),
  },
  {
    id: 'scorecard',
    name: 'The scorecard',
    when: 'A first email. The card makes the point before they read a word',
    category: 'cold_outreach',
    subject: 'Look at the putts on this card',
    html: (s) =>
      page(s, 'Look at the putts on this card', 'Where the bogeys really came from.', `${BAND}\n        ${full(picture('scorecard.png', 300, 'A front nine in pencil, with the three-putts circled in red'), COLORS.green)}`, [
        p(GREETING),
        p('Four bogeys on this card, and three of them are three-putts.'),
        p('You’d find that with a red pen. Try it for every player and every round, though. GolfHelm does it as your players enter their cards, and shows you where each of them loses shots.'),
        button('See it for a whole team', THEIR_DEMO),
        p('The card is one we made up. The demo has a full team of them, and it doesn’t ask for a password.'),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'leaderboard',
    name: 'The leaderboard',
    when: 'You want them to see the real app before they click',
    category: 'cold_outreach',
    subject: 'Nobody typed this leaderboard in',
    html: (s) =>
      page(s, 'Nobody typed this leaderboard in', 'It adds itself up as the cards come in.', `${BAND}\n        ${full(picture('leaderboard.png', 505, 'A tournament leaderboard in GolfHelm, with each player’s rounds and total').replace(`color:${COLORS.onGreen}`, `color:${COLORS.ink}`), '#e6dcc3')}`, [
        p(GREETING),
        p('This is a tournament in GolfHelm. The players entered their own cards, and the leaderboard added itself up.'),
        p('The team is made up, but the screen is real. The same cards give you strokes gained for each player, who hasn’t entered a round, and what to work on at practice.'),
        button('Look around a team', THEIR_DEMO),
        p('It asks for your name, email and school, and there’s no password.'),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'guest-pass',
    name: 'A guest pass',
    when: 'You’re inviting them to look around. It has their name and school on it',
    category: 'demo_invite',
    subject: 'A guest pass for {school|your golf program}',
    html: (s) =>
      page(s, 'A guest pass', 'Come and look around whenever it suits you.', `${full(picture('clubhouse.jpg', 280, 'The GolfHelm clubhouse, across the green'), COLORS.green)}\n        ${BAND}`, [
        headline('Guest pass'),
        table(`
            ${passLine('For', '{name|A golf coach}')}
            ${passLine('From', '{school|A college golf program}')}
            ${passLine('Tee time', 'Whenever it suits you')}
            ${passLine('Bring', 'Your name, email and school', true)}
          `, 'margin:0 0 22px 0;'),
        p(GREETING),
        p('This gets you into GolfHelm, our app for college golf teams. There’s a whole team inside, with their rounds, practices and trips. Walk around as if they were yours.'),
        button('Go in', THEIR_DEMO),
        p('Tell me what you’d change. Just reply to this email.'),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'tee-sheet',
    name: 'The week, day by day',
    when: 'They asked what it does',
    category: 'demo_invite',
    subject: 'A week with GolfHelm',
    html: (s) =>
      page(s, 'A week with GolfHelm', 'What you’d open it for, day by day.', BAND, [
        p(GREETING),
        p('The easiest way to explain GolfHelm is a week of it. This is what you’d open it for.'),
        table(`
            ${day('Mon', 'Who to work with', 'Strokes gained for each player, from the weekend’s rounds.')}
            ${day('Tue', 'Practice', 'Planned in blocks. Players see where to be, and when.')}
            ${day('Thu', 'The bus', 'When it leaves, the hotel, and what to wear.')}
            ${day('Sat', 'The round', 'Players enter their own cards, and the leaderboard adds itself up.')}
          `, `margin:4px 0 22px 0;border-bottom:1px solid ${COLORS.line};`),
        button('Try a week in the demo', THEIR_DEMO),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'questions',
    name: 'Short answers',
    when: 'They’re busy, or they think it sounds like more work',
    category: 'cold_outreach',
    subject: 'Who types in the rounds?',
    html: (s) =>
      page(s, 'Who types in the rounds?', 'Not you. And a few other short answers.', BAND, [
        p(GREETING),
        p('GolfHelm is an app for college golf teams. Here’s what I’d ask about it if I had your job.', 'margin-bottom:22px;'),
        question('Who types in the rounds?', 'Your players, on their phones. Not you.'),
        question('What do I get for it?', 'Strokes gained for each of them, and what to work on next.'),
        question('Is it only stats?', 'No. Practices, travel and messages are in it, so it’s one app and not four.'),
        question('Can I look without talking to anyone?', 'Yes. The demo is open, and there’s no password.'),
        button('Look around', THEIR_DEMO),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'index-card',
    name: 'Before the first event',
    when: 'In the weeks before the fall or spring season',
    category: 'cold_outreach',
    subject: 'Before the first event at {school|your school}',
    html: (s) =>
      page(s, 'Before the first event', 'A short list, and it all goes in one place.', `${BAND}\n        ${full(picture('index-card.png', 320, 'An index card with a list: roster, events and trips, qualifier, everyone enters a round. The first two are ticked'), COLORS.green)}`, [
        p(GREETING),
        p('Once events start, there’s no time to change how the team keeps its stats and schedule. The weeks before are when it gets done.'),
        p('Everything on that card goes in GolfHelm: your roster, your events and trips, your qualifier, and a round from every player. I’ll help you with the first one. This is what a finished team looks like:'),
        button('See one that’s ready', THEIR_DEMO),
        BOOKING,
        signed(s),
      ]),
  },
];

export const designById = (id: string): EmailDesign | undefined => DESIGNS.find((d) => d.id === id);
