/**
 * Ready-written emails for the moments that come up most. Each is short, plain text and only says what is true for every
 * coach: no prices, no numbers, no "programs in your conference". They live in code, so nobody's own templates change;
 * adding one to Templates makes a copy to edit.
 */
import type { TemplateCategory } from '@/app/golf/actions/crm-templates';
import type { Words } from './compose-email';
import type { CrmSettings } from './settings';

const DEMO = 'https://helmsportslabs.com/golf/demo';
/** Fills in their address at the door, which is also how a visit finds its coach. */
const THEIR_DEMO = `${DEMO}?ref={email}`;

export type StarterId =
  | 'first-email'
  | 'no-reply'
  | 'demo-request'
  | 'price'
  | 'after-tour'
  | 'answer'
  | 'after-call'
  | 'check-back'
  | 'decision'
  | 'welcome'
  | 'customer-check-in'
  | 'referral'
  | 'new-season';

export interface Starter {
  id: StarterId;
  name: string;
  /** When to use it. */
  when: string;
  category: TemplateCategory;
  subject: string;
  /** `late` when they have waited more than a week for an answer. */
  body: (sender: CrmSettings, late: boolean) => string;
}

const signed = ({ signOff }: CrmSettings) => (signOff ? `${signOff}\nGolfHelm` : 'GolfHelm\nhelmsportslabs.com');
const book = ({ bookingUrl }: CrmSettings, otherwise: string) => (bookingUrl ? `Pick a time that suits you: ${bookingUrl}` : otherwise);
/** What the law asks of an email nobody asked for. */
const outreach = ({ postalAddress }: CrmSettings) => [postalAddress, 'If you’d rather not hear from me, reply STOP.'].filter(Boolean).join('\n');
const letter = (...parts: string[]) => parts.join('\n\n');
/** "Hi Coach," to someone whose name isn't on file. */
const GREETING = 'Hi Coach {last_name|},';

export const STARTERS: readonly Starter[] = [
  {
    id: 'first-email',
    name: 'First email',
    when: 'Someone you have never written to',
    category: 'cold_outreach',
    subject: 'Golf stats at {school|your school}',
    body: (s) =>
      letter(
        GREETING,
        `${s.signOff ? `I’m ${s.signOff} at GolfHelm. We make` : 'We make GolfHelm,'} an app for college golf teams. Your players enter their rounds, and you see strokes gained for each of them and what to work on next, beside your practices, travel and messages.`,
        `You can look around a live team here. It asks your name and school, and no password:\n${THEIR_DEMO}`,
        'How do you keep track of your players’ rounds now?',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'no-reply',
    name: 'No reply yet',
    when: 'You wrote, and nothing came back',
    category: 'follow_up',
    subject: 'GolfHelm for {school|your team}',
    body: (s) =>
      letter(
        GREETING,
        'I wrote to you about GolfHelm, the stats and team app we make for college golf. I know how full a season gets, so here is the short version.',
        `Two minutes in the demo shows you what you and your players would see:\n${THEIR_DEMO}`,
        'If it isn’t for you, tell me and I’ll stop writing.',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'demo-request',
    name: 'They asked for a demo',
    when: 'Answers a request from the website',
    category: 'demo_invite',
    subject: 'Your GolfHelm demo',
    body: (s, late) =>
      letter(
        GREETING,
        `Thanks for asking to see GolfHelm${late ? ', and I’m sorry it took me this long to answer' : ''}. I’d like to show it to you myself.`,
        book(s, 'What day and time would suit you?'),
        `If you want to look around first, this opens a live team:\n${THEIR_DEMO}`,
        'It would help me to know what you use for stats and scheduling now, so I show you the parts that matter.',
        signed(s),
      ),
  },
  {
    id: 'price',
    name: 'They asked about price',
    when: 'Answers “how much is it?”',
    category: 'active_conversation',
    subject: 'What GolfHelm costs',
    body: (s, late) =>
      letter(
        GREETING,
        `Thanks for asking${late ? ', and I’m sorry it took me this long to answer' : ''}. We work with programs at every level and every budget, so the price depends on yours.`,
        'How many players do you have, and what do you use for stats and scheduling now? With that I can tell you what it would cost.',
        book(s, 'If it’s easier to talk, tell me a time and I’ll call.'),
        signed(s),
      ),
  },
  {
    id: 'after-tour',
    name: 'They toured the demo',
    when: 'They looked around and said nothing',
    category: 'follow_up',
    subject: 'What did you think of the demo?',
    body: (s, late) =>
      letter(
        GREETING,
        `Thank you for taking a look around the GolfHelm demo${late ? ' a while back' : ''}. What did you think?`,
        'Was there something you hoped to find and didn’t, or a part you’d like to see with your own team in mind? I’m glad to walk you through it.',
        book(s, 'Tell me a day and time that suit you.'),
        signed(s),
      ),
  },
  {
    id: 'answer',
    name: 'Short answer',
    when: 'They wrote back. Your answer goes in the middle',
    category: 'active_conversation',
    subject: 'GolfHelm',
    body: (s, late) => letter(GREETING, `Thanks for writing back${late ? ', and I’m sorry it took me this long to answer' : ''}.`, signed(s)),
  },
  {
    id: 'after-call',
    name: 'After a call',
    when: 'The same day you showed it to them',
    category: 'active_conversation',
    subject: 'Good to talk today',
    body: (s) =>
      letter(
        GREETING,
        'Thanks for looking at GolfHelm with me.',
        `The demo stays open if you want to go back in, or show it to your staff and players:\n${DEMO}`,
        'Two things would help me with the next step: who else needs to see it, and when you’d want your players to start.',
        signed(s),
      ),
  },
  {
    id: 'check-back',
    name: 'Check back in',
    when: 'You were talking, and it went quiet',
    category: 'active_conversation',
    subject: 'GolfHelm for {school|your team}',
    body: (s) =>
      letter(
        GREETING,
        'Is GolfHelm still something you’d like for your team?',
        `If a look at it together would help: ${s.bookingUrl || 'tell me a day and time that suit you.'}`,
        'If now isn’t the moment, tell me when to ask again and I’ll leave you to your season until then.',
        signed(s),
      ),
  },
  {
    id: 'decision',
    name: 'Waiting on a decision',
    when: 'They have a price, and it’s their turn',
    category: 'close',
    subject: 'GolfHelm: yes, no or not yet?',
    body: (s) =>
      letter(
        GREETING,
        'Where are you with GolfHelm?',
        'If it’s a yes, tell me when your players should start and I’ll get the team ready. If something is in the way, tell me that instead, and I’ll see what I can do. If it’s a no, that’s a fine answer too, and I’ll stop asking.',
        signed(s),
      ),
  },
  {
    id: 'welcome',
    name: 'Welcome',
    when: 'The day they become a customer',
    category: 'post_close',
    subject: 'Welcome to GolfHelm',
    body: (s) =>
      letter(
        GREETING,
        'Welcome to GolfHelm. Three things get your team going:',
        '1. Invite your players. In Settings, under Team, there is a link to send them.\n2. Ask each of them to enter one round, so their stats have something to work with.\n3. Put your next practice on the calendar.',
        'If anything is confusing, reply here and I’ll sort it out with you.',
        signed(s),
      ),
  },
  {
    id: 'customer-check-in',
    name: 'How is it going?',
    when: 'A customer you haven’t spoken to in a while',
    category: 'post_close',
    subject: 'How is GolfHelm working for you?',
    body: (s) =>
      letter(
        GREETING,
        'How is GolfHelm working for your team? I’d like the bad as well as the good: what do your players skip, and what do you still do somewhere else?',
        'A line or two is plenty.',
        signed(s),
      ),
  },
  {
    id: 'referral',
    name: 'Ask for an introduction',
    when: 'A customer who is happy with it',
    category: 'post_close',
    subject: 'Do you know a coach who’d use this?',
    body: (s) =>
      letter(
        GREETING,
        'Is there another coach you think GolfHelm would help? A word from you means more than any email from me.',
        'A name is enough. I’ll only say you sent me if you’re happy with that.',
        signed(s),
      ),
  },
  {
    id: 'new-season',
    name: 'New season',
    when: 'It was a no, or it went quiet months ago',
    category: 're_engage',
    subject: 'GolfHelm, one more time',
    body: (s) =>
      letter(
        GREETING,
        'It has been a while since we were in touch about GolfHelm, so I wanted to ask once more.',
        `If keeping rounds, practices and travel in one place would help this season, the demo shows you how it works now:\n${THEIR_DEMO}`,
        'If not, tell me and I won’t ask again.',
        signed(s),
        outreach(s),
      ),
  },
];

export const starterById = (id: string): Starter | undefined => STARTERS.find((s) => s.id === id);

/** The email itself, with the sender's own details already in it. */
export function starterWords(starter: Starter, sender: CrmSettings, { late = false }: { late?: boolean } = {}): Words {
  return { subject: starter.subject, body: starter.body(sender, late), format: 'text' };
}
