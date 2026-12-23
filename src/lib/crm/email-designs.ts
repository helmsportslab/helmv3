/**
 * Designed emails to start from. Each is a whole HTML page that a template keeps as its own copy, and its words
 * are changed piece by piece (email-words.ts), so a paragraph is one <p> and a button's words are in it once.
 *
 * Built for the mail programs as they are: tables, styles on each tag, and nothing that only works in a browser. They
 * say what is true for every coach: no prices, no numbers, no "programs in your conference".
 */
import type { TemplateCategory } from '@/app/golf/actions/crm-templates';
import { BOOK_IN_EMAIL } from './booking-link';
import { DEMO_IN_EMAIL as THEIR_DEMO } from './demo-link';
import { escapeHtml } from './merge-tags';
import type { CrmSettings } from './settings';

export interface EmailDesign {
  id: 'letter' | 'announcement' | 'demo-invite' | 'player-card' | 'both-sides' | 'three-steps' | 'season';
  name: string;
  /** When to use it. */
  when: string;
  category: TemplateCategory;
  subject: string;
  html: (sender: CrmSettings) => string;
}

/** The one compose-email.ts puts in Helm's letter. */
const LOGO = 'https://helmsportslabs.com/helm-golf-logo-transparent.png';
/** "Hi Coach," to someone whose name isn't on file. */
const GREETING = 'Hi Coach {last_name|},';

/** No pure white or black, which a dark inbox turns around hardest. The green carries white at 5:1; #16A34A only does at 3.3:1. */
export const COLORS = { page: '#f5f5f4', card: '#fffefb', ink: '#1c1917', text: '#44403c', quiet: '#57534e', line: '#e7e5e4', green: '#15803d', onGreen: '#ffffff', wash: '#f0f7f2', deep: '#14532d', onDeep: '#f0f7f2', sand: '#b45309' } as const;
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

const p = (words: string, style = '') => `<p style="margin:0 0 16px 0;${FONT}font-size:16px;line-height:26px;color:${COLORS.text};${style}">${words}</p>`;
const headline = (words: string) => `<h1 style="margin:0 0 16px 0;${FONT}font-size:28px;line-height:34px;font-weight:700;color:${COLORS.ink};">${words}</h1>`;
const point = (title: string, words: string) => p(`<strong style="color:${COLORS.ink};">${title}</strong><br>${words}`);

/** The table cell holds the colour and Outlook's padding, so it is a whole button there too, with pictures off as well. */
const button = (words: string, href: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;"><tr>
            <td align="center" bgcolor="${COLORS.green}" style="background-color:${COLORS.green};border-radius:8px;mso-padding-alt:14px 28px;"><a href="${href}" style="display:inline-block;padding:14px 28px;${FONT}font-size:16px;line-height:20px;font-weight:600;color:${COLORS.onGreen};text-decoration:none;border-radius:8px;">${words}</a></td>
          </tr></table>`;

const link = (words: string, href: string) => `<a href="${escapeHtml(href)}" style="color:${COLORS.green};text-decoration:underline;">${words}</a>`;
const BOOKING = p(`Would you rather talk first? ${link('Pick a time that suits you', BOOK_IN_EMAIL)}.`);
const signed = ({ signOff }: CrmSettings) => p(signOff.trim() ? `Best,<br>${escapeHtml(signOff.trim())}<br>GolfHelm` : 'Best,<br>The GolfHelm team', 'margin-bottom:0;');

/** A panel on a tint, to set something apart. */
const panel = (inside: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;"><tr>
            <td align="left" bgcolor="${COLORS.wash}" style="background-color:${COLORS.wash};border-radius:10px;padding:20px;">${inside}</td>
          </tr></table>`;

const quiet = (words: string) => `<p style="margin:0;${FONT}font-size:13px;line-height:20px;color:${COLORS.quiet};">${words}</p>`;

/** The middle is an average day. Shots gained run right in green, shots lost run left in amber. Cells, so Outlook draws them too. */
function shots(name: string, gained: number): string {
  const [left, right] = [Math.max(0, -gained), Math.max(0, gained)];
  const cell = (width: number, color = '') => (width > 0 ? `<td width="${width}%" height="12"${color && ` bgcolor="${color}"`} style="${color && `background-color:${color};`}font-size:0;line-height:12px;">&nbsp;</td>` : '');
  return `<tr>
              <td width="40%" style="padding:7px 12px 7px 0;white-space:nowrap;"><p style="margin:0;${FONT}font-size:15px;line-height:20px;color:${COLORS.ink};">${name}</p></td>
              <td width="60%" style="padding:7px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cell(50 - left)}${cell(left, COLORS.sand)}<td width="2" height="12" bgcolor="${COLORS.quiet}" style="background-color:${COLORS.quiet};font-size:0;line-height:12px;">&nbsp;</td>${cell(right, COLORS.green)}${cell(50 - right)}</tr></table></td>
            </tr>`;
}

/** One side of a pair, under a line of its colour. */
const side = (title: string, words: string, color: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;"><tr>
            <td align="left" style="border-top:3px solid ${color};padding:14px 0 0 0;">${point(title, words)}</td>
          </tr></table>`;

/** A step, with its word on a green mark. */
const step = (mark: string, title: string, words: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px 0;"><tr>
            <td width="76" valign="top" align="left" style="padding:3px 14px 0 0;"><table role="presentation" width="62" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${COLORS.green}" style="background-color:${COLORS.green};border-radius:12px;padding:3px 0;"><p style="margin:0;${FONT}font-size:13px;line-height:18px;font-weight:600;color:${COLORS.onGreen};">${mark}</p></td></tr></table></td>
            <td valign="top" align="left">${point(title, words)}</td>
          </tr></table>`;

function page(sender: CrmSettings, title: string, preview: string, parts: string[]): string {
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
<body style="margin:0;padding:0;background-color:${COLORS.page};-webkit-text-size-adjust:100%;" bgcolor="${COLORS.page}">
  <div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${COLORS.page};">${preview}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.page}" style="background-color:${COLORS.page};">
    <tr><td align="center" style="padding:24px 12px;">
      <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.card}" style="max-width:600px;background-color:${COLORS.card};border:1px solid ${COLORS.line};border-radius:12px;">
        <tr><td align="left" style="padding:28px 28px 0 28px;">
          <img src="${LOGO}" alt="GolfHelm" width="44" height="36" style="display:block;border:0;${FONT}font-size:16px;font-weight:700;color:${COLORS.green};">
        </td></tr>
        <tr><td align="left" style="padding:20px 28px 28px 28px;">
          ${parts.filter(Boolean).join('\n          ')}
        </td></tr>
      </table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
        <tr><td align="center" style="padding:16px 28px 0 28px;">
          ${sender.postalAddress.trim() ? `<p style="${small}">${escapeHtml(sender.postalAddress.trim())}</p>\n          ` : ''}<p style="${small}"><a href="{unsubscribe_url}" style="color:${COLORS.quiet};text-decoration:underline;">Unsubscribe</a></p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
}

export const DESIGNS: readonly EmailDesign[] = [
  {
    id: 'letter',
    name: 'Letter with a button',
    when: 'A first email, or any short note with one thing to do',
    category: 'cold_outreach',
    subject: 'GolfHelm for {school|your team}',
    html: (s) =>
      page(s, 'A look at GolfHelm', 'Strokes gained for every player, and what to work on next.', [
        p(GREETING),
        p('We make GolfHelm, an app for college golf teams. Your players enter their rounds, and you see strokes gained for each of them and what to work on next. Your practices, travel and messages are in the same place.'),
        p('The easiest way to get to know it is the live demo. It asks for your name, email and school, and you don’t need a password.'),
        button('Open the live demo', THEIR_DEMO),
        p('If you have a question, just reply to this email.'),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'announcement',
    name: 'Announcement',
    when: 'Something to show: a headline, up to three points and a button',
    category: 'cold_outreach',
    subject: 'Your team’s golf, in one place',
    html: (s) =>
      page(s, 'Your team’s golf, in one place', 'Rounds, strokes gained and the week ahead, side by side.', [
        headline('Your team’s golf, in one place'),
        p(GREETING),
        p('GolfHelm is an app for college golf teams. Here is what it does for you and your players.'),
        point('Rounds go in once', 'Players enter their own rounds, and you see them.'),
        point('You see what to work on next', 'Strokes gained shows where each player gains and loses shots.'),
        point('The week sits beside it', 'Practices, travel and messages are in the same app.'),
        button('See it in the live demo', THEIR_DEMO),
        p('The demo asks for your name, email and school. You don’t need a password.'),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'demo-invite',
    name: 'Invitation to the live demo',
    when: 'You want them to look around for themselves',
    category: 'demo_invite',
    subject: 'Come and look around GolfHelm',
    html: (s) =>
      page(s, 'Come and look around GolfHelm', 'The live demo is open, and you don’t need a password.', [
        headline('Come and look around'),
        p(GREETING),
        p('You’re invited to the live demo of GolfHelm, our app for college golf teams. See how rounds turn into strokes gained and what to work on next, beside practices, travel and messages.'),
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;"><tr>
            <td align="left" bgcolor="${COLORS.wash}" style="background-color:${COLORS.wash};border-left:3px solid ${COLORS.green};padding:16px 20px;">${point('How to get in', 'Give your name, email and school. There is no password to set up.').replace('margin:0 0 16px 0', 'margin:0')}</td>
          </tr></table>`,
        button('Open the live demo', THEIR_DEMO),
        p('Tell us what you think. Just reply to this email.'),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'player-card',
    name: 'A player’s stats',
    when: 'You want them to see it before they click. The picture is an example',
    category: 'cold_outreach',
    subject: 'Where does each of your players lose shots?',
    html: (s) =>
      page(s, 'Where does each of your players lose shots?', 'What a coach sees after a round goes in.', [
        headline('Where does each of your players lose shots?'),
        p(GREETING),
        p('When a player enters a round in GolfHelm, you see which part of the game gained shots and which part lost them.'),
        panel(`<p style="margin:0 0 10px 0;${FONT}font-size:16px;line-height:22px;font-weight:700;color:${COLORS.ink};">Strokes gained, by part of the game</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            ${[shots('Off the tee', 30), shots('Approach', 18), shots('Short game', -12), shots('Putting', -34)].join('\n            ')}
            </table>
            <p style="margin:10px 0 0 0;font-size:0;line-height:0;">&nbsp;</p>${quiet('An example player. Green is gained, amber is lost.')}`),
        p('This one needs time on the putting green, and you’d know it before practice.'),
        button('See a whole team', THEIR_DEMO),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'both-sides',
    name: 'For you, and for your players',
    when: 'They wonder if their players would use it',
    category: 'cold_outreach',
    subject: 'One app for you and your players',
    html: (s) =>
      page(s, 'One app for you and your players', 'What each of you opens it for.', [
        headline('One app, for you and your players'),
        p(GREETING),
        p('GolfHelm is an app for college golf teams, and it has two sides.'),
        side('For you', 'Every round your players enter, with strokes gained and what to work on next. Practices, travel and tasks are beside it.', COLORS.green),
        side('For your players', 'Their own stats after each round, the next practice, the next trip and your messages.', COLORS.sand),
        button('Look at both sides', THEIR_DEMO),
        p('The demo asks for your name, email and school. You don’t need a password.'),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'three-steps',
    name: 'How it works, step by step',
    when: 'They asked what it does, or it sounded like a lot of work',
    category: 'demo_invite',
    subject: 'How GolfHelm works',
    html: (s) =>
      page(s, 'How GolfHelm works', 'From a scorecard to the next practice.', [
        headline('From a scorecard to your next practice'),
        p(GREETING),
        p('This is how a week with GolfHelm goes.'),
        step('First', 'Your players enter a round', 'They do it on their phone. You don’t type anything in.'),
        step('Then', 'You see where the shots went', 'Strokes gained for each player, and for the team.'),
        step('Next', 'You plan practice around it', 'Put it on the calendar, and your players see it.'),
        button('Try it with a live team', THEIR_DEMO),
        BOOKING,
        signed(s),
      ]),
  },
  {
    id: 'season',
    name: 'Before the season',
    when: 'In the weeks before the fall or spring season',
    category: 'cold_outreach',
    subject: 'Before your season starts at {school|your school}',
    html: (s) =>
      page(s, 'Before your season starts', 'Get the team into one place first.', [
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px 0;"><tr>
            <td align="left" bgcolor="${COLORS.deep}" style="background-color:${COLORS.deep};border-radius:10px;padding:32px 24px;"><h1 style="margin:0 0 8px 0;${FONT}font-size:28px;line-height:34px;font-weight:700;color:${COLORS.onDeep};">Before your season starts</h1><p style="margin:0;${FONT}font-size:16px;line-height:24px;color:${COLORS.onDeep};">Rounds, practices and travel in one place, from the first event.</p></td>
          </tr></table>`,
        p(GREETING),
        p('Once events begin, nobody has time to change how the team keeps its stats and schedule. The weeks before are the time to do it.'),
        p('In GolfHelm your players enter their rounds, and you see strokes gained for each of them. Practices, travel and messages are in the same app.'),
        button('Open the live demo', THEIR_DEMO),
        p('If you like what you see, reply to this email and I’ll help you get your team in.'),
        BOOKING,
        signed(s),
      ]),
  },
];

export const designById = (id: string): EmailDesign | undefined => DESIGNS.find((d) => d.id === id);
