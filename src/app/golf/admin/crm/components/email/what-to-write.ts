/** Which email fits this person now. Pure, so the rules can be tested without a screen. */
import type { CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import type { WaitingItem } from '@/lib/crm/activity-model';
import type { Words } from '@/lib/crm/compose-email';
import { ownWords } from '@/lib/crm/opt-out';
import type { CrmSettings } from '@/lib/crm/settings';
import { starterById, starterWords, type Starter, type StarterId } from '@/lib/crm/starter-templates';
import type { Coach, CoachStatus } from '../../crm-config';

const DAY = 86_400_000;

const BY_STAGE: Record<CoachStatus, StarterId> = {
  new_lead: 'first-email',
  contacted: 'no-reply',
  engaged: 'check-back',
  proposal: 'decision',
  won: 'customer-check-in',
  lost: 'new-season',
  nurture: 'new-season',
};
const ASKS_PRICE = /\b(?:pric(?:e|es|ing)|costs?|how much|quote|budget)\b/i;

export interface Reader {
  coach: Pick<Coach, 'status' | 'last_contacted_at'> | null;
  waiting?: Pick<WaitingItem, 'kind' | 'text' | 'at'>;
}

/** Answers what they did first; otherwise where they stand decides. */
export function fitting({ coach, waiting }: Reader, now = Date.now()): Starter {
  const id = (): StarterId => {
    if (waiting?.kind === 'request') return 'demo-request';
    if (waiting?.kind === 'visit') return 'after-tour';
    if (waiting) return ASKS_PRICE.test(ownWords(waiting.text).own) ? 'price' : 'answer';
    // "I wrote to you about GolfHelm" is an odd thing to read eight months later.
    if (coach?.status === 'contacted' && coach.last_contacted_at && Date.parse(coach.last_contacted_at) < now - 60 * DAY) return 'new-season';
    return BY_STAGE[coach?.status ?? 'new_lead'];
  };
  return starterById(id())!;
}

/** In play, so somebody has to come back to them. */
const IN_PLAY: ReadonlySet<CoachStatus> = new Set(['new_lead', 'contacted', 'engaged', 'proposal']);

/** When to be reminded of them after writing: in a week, unless a day is already set or they aren't in play. */
export function usualDays(coach: Pick<Coach, 'status' | 'next_follow_up_at'> | null, now = Date.now()): number {
  if (!coach || !IN_PLAY.has(coach.status)) return 0;
  return coach.next_follow_up_at && Date.parse(coach.next_follow_up_at) > now ? 0 : 7;
}

/** A choice in the menu: a template's id, `ready:` and a ready-written one, or nothing for a blank email. */
const READY = 'ready:';
export const readyId = (starter: Pick<Starter, 'id'>) => `${READY}${starter.id}`;

/**
 * What the window opens on. For a first email, the template picked for those; then the usual one for the purpose, if
 * it's plain writing; then the ready-written one. An answer always starts from the one that answers.
 */
export function startWith(reader: Reader, templates: readonly CrmEmailTemplate[], first: string | null): string {
  const starter = fitting(reader);
  if (reader.waiting) return readyId(starter);
  if (starter.id === 'first-email' && first) return first;
  return templates.find((t) => t.is_default && t.category === starter.category && t.format !== 'html')?.id ?? readyId(starter);
}

export const BLANK: Words = { subject: '', body: '', format: 'text' };

export function wordsFor(choice: string, templates: readonly CrmEmailTemplate[], sender: CrmSettings, waiting?: Pick<WaitingItem, 'at'>, now = Date.now()): Words {
  const starter = choice.startsWith(READY) ? starterById(choice.slice(READY.length)) : undefined;
  if (starter) return starterWords(starter, sender, { late: !!waiting && Date.parse(waiting.at) < now - 7 * DAY });
  const template = templates.find((t) => t.id === choice);
  return template ? { subject: template.subject, body: template.body, format: template.format } : BLANK;
}
