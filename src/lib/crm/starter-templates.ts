/**
 * Ready-written emails for the moments that come up most. Each is short, plain text and only says what is true for every
 * coach: no prices, no numbers, no "programs in your conference". They live in code, so nobody's own templates change;
 * adding one to Templates makes a copy to edit.
 */
import type { TemplateCategory } from '@/app/golf/actions/crm-templates';
import { BOOK_IN_EMAIL } from './booking-link';
import type { Words } from './compose-email';
import { DEMO_IN_EMAIL as THEIR_DEMO, DEMO_LINK as DEMO } from './demo-link';
import type { CrmSettings } from './settings';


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
  | 'new-season'
  | 'one-question'
  | 'winter-break'
  | 'assistant-coach'
  | 'another-app'
  | 'new-job'
  | 'met-in-person'
  | 'players-side'
  | 'last-one'
  | 'what-changed'
  | 'demo-invite'
  | 'before-call'
  | 'missed-call'
  | 'to-pass-on'
  | 'quiet-players'
  | 'season-ready'
  | 'well-played';

export interface Starter {
  id: StarterId;
  name: string;
  /** When to use it. */
  when: string;
  category: TemplateCategory;
  /** They came to us, so it is an answer and not outreach, whatever its shelf. */
  asked?: boolean;
  subject: string;
  /** `late` when they have waited more than a week for an answer. */
  body: (sender: CrmSettings, late: boolean) => string;
}

const signed = ({ signOff }: CrmSettings) => (signOff ? `${signOff}\nGolfHelm` : 'GolfHelm\nhelmsportslabs.com');
const BOOK = `Pick a time that suits you: ${BOOK_IN_EMAIL}`;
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
    asked: true,
    subject: 'Your GolfHelm demo',
    body: (s, late) =>
      letter(
        GREETING,
        `Thanks for asking to see GolfHelm${late ? ', and I’m sorry it took me this long to answer' : ''}. I’d like to show it to you myself.`,
        BOOK,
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
        BOOK,
        signed(s),
      ),
  },
  {
    id: 'after-tour',
    name: 'They toured the demo',
    when: 'They looked around and said nothing',
    category: 'follow_up',
    asked: true,
    subject: 'What did you think of the demo?',
    body: (s, late) =>
      letter(
        GREETING,
        `Thank you for taking a look around the GolfHelm demo${late ? ' a while back' : ''}. What did you think?`,
        'Was there something you hoped to find and didn’t, or a part you’d like to see with your own team in mind? I’m glad to walk you through it.',
        BOOK,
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
        `If a look at it together would help, pick a time that suits you: ${BOOK_IN_EMAIL}`,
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
  {
    id: 'one-question',
    name: 'One question',
    when: 'A first email they can answer in a line',
    category: 'cold_outreach',
    subject: 'A question about golf at {school|your school}',
    body: (s) =>
      letter(
        GREETING,
        'How do your players’ rounds get from the scorecard to you?',
        'I ask because we make GolfHelm, an app for college golf teams. Players enter their rounds, and you see strokes gained for each of them and what to work on next.',
        `If you’d like to see it, here is a live team to walk around in:\n${THEIR_DEMO}`,
        'Even if it isn’t for you, I’d like to hear how you do it.',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'winter-break',
    name: 'Winter break',
    when: 'A first email while their players are home',
    category: 'cold_outreach',
    subject: 'Before spring golf at {school|your school}',
    body: (s) =>
      letter(
        GREETING,
        'With your players home for the break, you may have a quieter week than usual, so I’ll keep this short.',
        'We make GolfHelm, an app for college golf teams. Players can enter a round from wherever they are, and you see strokes gained for each of them before they are back on campus. Practices, travel and messages are in the same place.',
        `You can look around a live team here. It asks your name and school, and no password:\n${THEIR_DEMO}`,
        'If you’d like your team in it before the first spring event, reply here and I’ll help you set it up.',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'assistant-coach',
    name: 'To an assistant coach',
    when: 'A first email to whoever does the stats and the schedule',
    category: 'cold_outreach',
    subject: 'Stats and scheduling at {school|your school}',
    body: (s) =>
      letter(
        GREETING,
        'If the stats and the schedule land on your desk, GolfHelm was made to take some of that work off it.',
        'Players enter their own rounds, and strokes gained is worked out for you. Practices, travel and messages are in the same app, so nobody has to ask when the van leaves.',
        `Here is a live team to look around in:\n${THEIR_DEMO}`,
        'If somebody else looks after this, would you point me to them?',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'another-app',
    name: 'They use another app',
    when: 'Names their app when the CRM is sure which one it is',
    category: 'cold_outreach',
    subject: 'Is {competitor|your stats app} doing everything you need?',
    body: (s) =>
      letter(
        GREETING,
        'Is {competitor|the app your team uses for stats} doing everything you need it to? If it is, stay with it.',
        'If there is a gap, I’d like to hear what it is. GolfHelm puts rounds and strokes gained beside your practices, travel and messages, so your players open one app and not several.',
        `The easiest way to compare is to walk around a live team:\n${THEIR_DEMO}`,
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'new-job',
    name: 'New in the job',
    when: 'A coach who has just taken over a program',
    category: 'cold_outreach',
    subject: 'Your first season at {school|your new school}',
    body: (s) =>
      letter(
        GREETING,
        'Congratulations on the job at {school|your new school}.',
        'A first season is when you decide how rounds, practices and travel are kept. GolfHelm keeps them in one app: your players enter their rounds, and you see strokes gained for each of them, which is a quick way to get to know a team you didn’t recruit.',
        `You can see what that looks like with a live team:\n${THEIR_DEMO}`,
        'What was the program using before you came?',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'met-in-person',
    name: 'Good to meet you',
    when: 'After a tournament, a clinic or a convention',
    category: 'intro',
    subject: 'Good to meet you',
    body: (s) =>
      letter(
        GREETING,
        'It was good to meet you. We make GolfHelm, the stats and team app for college golf, and this is the easiest way to see it:',
        THEIR_DEMO,
        `If you’d like me to show you around instead, pick a time that suits you: ${BOOK_IN_EMAIL}`,
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'players-side',
    name: 'What your players would see',
    when: 'A second email, from the players’ side',
    category: 'follow_up',
    subject: 'What your players would see',
    body: (s) =>
      letter(
        GREETING,
        'When I wrote to you about GolfHelm, I told you what a coach sees. Here is the other half.',
        'Your players enter a round on their phone and see where they gained and lost shots. The next practice, the next trip and your messages are in the same place.',
        `You can look at a player’s page in the demo:\n${THEIR_DEMO}`,
        'Would yours use it? You know them, and I don’t.',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'last-one',
    name: 'The last one',
    when: 'You wrote more than once and heard nothing',
    category: 'follow_up',
    subject: 'My last email about GolfHelm',
    body: (s) =>
      letter(
        GREETING,
        'I’ve written to you about GolfHelm more than once, and I don’t want to fill your inbox, so this is the last one.',
        `If you get curious later, the demo stays open:\n${THEIR_DEMO}`,
        'And if another time of year is better, tell me when, and I’ll write to you then.',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'what-changed',
    name: 'It has changed since',
    when: 'They saw it a long time ago',
    category: 're_engage',
    subject: 'GolfHelm has changed since you saw it',
    body: (s) =>
      letter(
        GREETING,
        'It has been a while since you looked at GolfHelm, and it has changed a lot since then.',
        `The demo is the version teams use today:\n${THEIR_DEMO}`,
        'What was missing for you last time? If it’s there now, I’ll show you where.',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'demo-invite',
    name: 'Come and look around',
    when: 'They know the name and haven’t seen it',
    category: 'demo_invite',
    subject: 'Have a look around GolfHelm',
    body: (s) =>
      letter(
        GREETING,
        'The quickest way to know if GolfHelm fits your team is to walk around in it.',
        `This opens a live team, with players, rounds and a calendar. It asks your name and school, and no password:\n${THEIR_DEMO}`,
        'Three things are worth opening: a player’s strokes gained, the calendar, and CoachHelm, which reads the team’s stats and says what to work on.',
        'Tell me what you think, good or bad.',
        signed(s),
        outreach(s),
      ),
  },
  {
    id: 'before-call',
    name: 'Before your call',
    when: 'The day before you show it to them',
    category: 'active_conversation',
    subject: 'Our GolfHelm call',
    body: (s) =>
      letter(
        GREETING,
        'I’m looking forward to showing you GolfHelm.',
        'To make it worth your time, think about two things: what takes you the longest in a week, and what you wish you knew about your players’ games. We’ll start there.',
        `Bring your assistant or a player if you like. If the time no longer suits you, pick another: ${BOOK_IN_EMAIL}`,
        signed(s),
      ),
  },
  {
    id: 'missed-call',
    name: 'You missed each other',
    when: 'A call was booked and didn’t happen',
    category: 'active_conversation',
    subject: 'Another time for GolfHelm?',
    body: (s) =>
      letter(
        GREETING,
        'We had a time to look at GolfHelm together and missed each other. It happens.',
        BOOK,
        `Or look around on your own first, and we can talk after:\n${THEIR_DEMO}`,
        signed(s),
      ),
  },
  {
    id: 'to-pass-on',
    name: 'To pass on to their boss',
    when: 'They like it, and somebody else has to approve it',
    category: 'proposal',
    subject: 'GolfHelm in short, to pass on',
    body: (s) =>
      letter(
        GREETING,
        'Here is something short to forward to whoever has to approve this.',
        'GolfHelm is an app for college golf teams. Players enter their rounds, and the coaches see strokes gained for each player and what to work on next. Practices, travel, tasks and messages are in the same app.',
        `Anyone can look around a live team here, with no password:\n${DEMO}`,
        'If they have questions about the price, your players’ data or getting started, I’m glad to answer them directly.',
        signed(s),
      ),
  },
  {
    id: 'quiet-players',
    name: 'Players aren’t entering rounds',
    when: 'A customer whose team has gone quiet',
    category: 'post_close',
    subject: 'Getting every round in',
    body: (s) =>
      letter(
        GREETING,
        'GolfHelm tells you the most when every round goes in. If some of your players have stopped, these help:',
        '1. Ask for the round before they leave the course, while they still remember it.\n2. Start with your next qualifier, when everyone has a reason to.\n3. Show each player one thing from their own stats at practice, so they see what it’s for.',
        'If something in the app is in their way, tell me what it is and I’ll look into it.',
        signed(s),
      ),
  },
  {
    id: 'season-ready',
    name: 'Ready for the season',
    when: 'A customer, in the weeks before a season starts',
    category: 'post_close',
    subject: 'Getting GolfHelm ready for the season',
    body: (s) =>
      letter(
        GREETING,
        'Your season is close. Three things in GolfHelm save you time once it starts:',
        '1. Check the roster: add who has joined, and take off who has left.\n2. Put your events and travel on the calendar.\n3. Set up your first qualifier.',
        `If you’d like a hand with any of it, reply here or pick a time: ${BOOK_IN_EMAIL}`,
        signed(s),
      ),
  },
  {
    id: 'well-played',
    name: 'Well played',
    when: 'Their team had a good result, and you want to say so',
    category: 'check_in',
    subject: 'Well played',
    body: (s) => letter(GREETING, 'Congratulations on the result, to you and your players.', 'There’s nothing to answer here. Enjoy it.', signed(s)),
  },
];

export const starterById = (id: string): Starter | undefined => STARTERS.find((s) => s.id === id);

/** The email itself, with the sender's own details already in it. */
export function starterWords(starter: Starter, sender: CrmSettings, { late = false }: { late?: boolean } = {}): Words {
  return { subject: starter.subject, body: starter.body(sender, late), format: 'text' };
}
