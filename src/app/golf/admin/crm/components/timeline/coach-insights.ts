/**
 * The few things worth knowing before you write to a coach, worked out from their history. Each is a fact with its
 * date, never a score. Pure, so the rules can be tested without a screen.
 */
import type { TimelineItem } from '../../types/foundations';
import type { Coach } from '../../crm-config';
import { daysAgo } from '../coaches/coach-words';
import { buildHistory, isTheirs, whatItLedTo } from './build-history';

const DAY = 86_400_000;
/** After this many in a row without an answer, another email is not what will change it. */
const UNANSWERED = 3;
const COLLEAGUE_WITHIN = 14 * DAY;

export interface Insight {
  id: string;
  text: string;
  /** Something to act on. */
  act?: boolean;
}

const subjectWords = (i: TimelineItem) => (typeof i.metadata.subject === 'string' && i.metadata.subject ? `“${i.metadata.subject}”` : 'an email with no subject');
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function coachInsights({ items, coach, colleagues = [], now = Date.now() }: {
  items: readonly TimelineItem[];
  coach: Pick<Coach, 'id' | 'phone' | 'status'>;
  /** The others at their school. */
  colleagues?: ReadonlyArray<Pick<Coach, 'id' | 'name' | 'last_contacted_at'>>;
  now?: number;
}): Insight[] {
  const past = [...items].filter((i) => Date.parse(i.occurred_at) <= now).sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
  const ours = past.filter((i) => i.source === 'contact_log' && i.type !== 'note');
  const emails = ours.filter((i) => i.type === 'email');
  const theirs = past.filter(isTheirs);
  const [lastDid] = theirs;
  const customer = coach.status === 'won';
  const found: Insight[] = [];

  const since = lastDid ? ours.filter((i) => Date.parse(i.occurred_at) > Date.parse(lastDid.occurred_at)) : ours;
  if (lastDid && since.length === 0 && !customer) {
    found.push({ id: 'unanswered', act: true, text: `They ${{ reply: 'wrote', demo_request: 'asked for a demo' }[lastDid.source as string] ?? 'toured the demo'} ${lower(daysAgo(lastDid.occurred_at, now))}, and nothing was sent since.` });
  } else if (!customer && since.length >= UNANSWERED && since.every((i) => i.type === 'email')) {
    found.push({ id: 'silent', act: true, text: `${since.length} emails ${lastDid ? 'since they last did anything' : 'and no answer'}. ${coach.phone ? 'A call may work better.' : 'Someone else at the school may work better.'}` });
  }

  const led = whatItLedTo(past);
  const worked = emails.find((i) => led.has(i.id));
  if (worked) found.push({ id: 'worked', text: `${led.get(worked.id)!.after} ${subjectWords(worked)}.` });

  const tracked = buildHistory(past).filter((e) => e.outcome?.tracked && !e.outcome.bounced);
  const read = tracked.filter((e) => e.outcome!.opens > 0);
  if (!worked && read.length > 0) {
    const clicked = read.find((e) => e.outcome!.clicked);
    found.push({ id: 'read', text: `They opened ${read.length} of the ${tracked.length} email${tracked.length === 1 ? '' : 's'} that can tell${clicked ? `, and clicked a link in ${subjectWords(clicked.item)}` : ''}.` });
  }

  const colleague = colleagues
    .filter((c) => c.id !== coach.id && c.last_contacted_at && now - Date.parse(c.last_contacted_at) < COLLEAGUE_WITHIN)
    .sort((a, b) => Date.parse(b.last_contacted_at!) - Date.parse(a.last_contacted_at!))[0];
  if (colleague) found.push({ id: 'colleague', text: `${colleague.name}, at the same school, was contacted ${lower(daysAgo(colleague.last_contacted_at, now))}.` });
  return found.slice(0, 3);
}
