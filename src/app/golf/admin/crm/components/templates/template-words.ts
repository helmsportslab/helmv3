import { MERGE_TOKENS, type MergeToken, type Recipient } from '@/lib/crm/merge-tags';
import type { TemplateCategory, TemplateFormat } from '@/app/golf/actions/crm-templates';

/** What a template is for, in the order you'd use them. */
export const PURPOSES: ReadonlyArray<{ id: TemplateCategory; label: string }> = [
  { id: 'cold_outreach', label: 'Cold outreach' },
  { id: 'intro', label: 'Intro' },
  { id: 'follow_up', label: 'Follow-up' },
  { id: 'demo_invite', label: 'Demo invite' },
  { id: 'proposal', label: 'Proposal' },
  { id: 'check_in', label: 'Check-in' },
  { id: 'active_conversation', label: 'Active conversation' },
  { id: 're_engage', label: 'Re-engage' },
  { id: 'close', label: 'Close' },
  { id: 'post_close', label: 'After they sign' },
  { id: 'general', label: 'General' },
];
export const purposeWords = (id: string) => PURPOSES.find((p) => p.id === id)?.label ?? id;

export const FORMATS: ReadonlyArray<{ id: TemplateFormat; label: string; help: string }> = [
  { id: 'text', label: 'Plain text', help: 'Looks like an email you typed yourself. Write your own greeting and sign-off.' },
  { id: 'plain', label: 'Helm letter', help: 'Your words between Helm’s greeting and signature.' },
  { id: 'html', label: 'Your own HTML', help: 'Sent exactly as written, as the whole email. Helm’s greeting and signature are left out.' },
];
export const formatWords = (id: string) => FORMATS.find((f) => f.id === id)?.label ?? id;

/** The details a template can fill in, by the name a person would use. */
export const DETAILS: ReadonlyArray<{ token: MergeToken; label: string }> = MERGE_TOKENS.map((token) => ({
  token,
  label: token === 'name' ? 'Full name' : (token.charAt(0).toUpperCase() + token.slice(1)).replace(/_/g, ' '),
}));

/** The details that `text` fills in. */
export const tokensIn = (text: string): MergeToken[] => MERGE_TOKENS.filter((token) => text.includes(`{${token}}`));

/** Someone made up, for a preview without a recipient. The test send fills in the same person. */
export const SAMPLE_COACH: Recipient = {
  id: 'preview',
  email: 'coach.sample@stateu.edu',
  name: 'Jordan Sample',
  title: 'Head Coach',
  school: 'State University',
  conference: 'Atlantic Coast',
  division: 'D1',
  program: 'mens',
  team_size: 10,
  current_software: 'spreadsheets',
};

/** `text` with `insert` in place of the selection, and where the cursor goes after it. */
export function insertAt(text: string, insert: string, start: number, end = start): { text: string; cursor: number } {
  return { text: text.slice(0, start) + insert + text.slice(end), cursor: start + insert.length };
}
