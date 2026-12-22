import { MERGE_TOKENS, tagsIn, type MergeToken } from '@/lib/crm/merge-tags';
import type { TemplateCategory, TemplateFormat } from '@/app/golf/actions/crm-templates';

/** What a template is for, in the order you'd use them. */
export const PURPOSES: ReadonlyArray<{ id: TemplateCategory; label: string }> = [
  { id: 'cold_outreach', label: 'First email' },
  { id: 'intro', label: 'Introduction' },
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
/** The shelf, by the moment you are in. Each purpose is in one of them. */
export const MOMENTS: ReadonlyArray<{ id: string; label: string; purposes: readonly TemplateCategory[] }> = [
  { id: 'first', label: 'First email', purposes: ['cold_outreach', 'intro'] },
  { id: 'follow', label: 'No answer yet', purposes: ['follow_up', 'check_in', 're_engage'] },
  { id: 'demo', label: 'The demo', purposes: ['demo_invite'] },
  { id: 'talking', label: 'You’re talking', purposes: ['active_conversation', 'proposal', 'close'] },
  { id: 'customer', label: 'Customers', purposes: ['post_close'] },
  { id: 'other', label: 'Anything else', purposes: ['general'] },
];
export const purposeWords = (id: string) => PURPOSES.find((p) => p.id === id)?.label ?? id;

/** For someone you're already talking to, so it isn't outreach. */
const CONVERSATION: ReadonlySet<TemplateCategory> = new Set(['active_conversation', 'proposal', 'check_in', 'close', 'post_close']);
export const isConversation = (category: TemplateCategory) => CONVERSATION.has(category);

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
export const tokensIn = (text: string): MergeToken[] => {
  const used = new Set(tagsIn(text).map((t) => t.token));
  return MERGE_TOKENS.filter((token) => used.has(token));
};

/** `text` with `insert` in place of the selection, and where the cursor goes after it. */
export function insertAt(text: string, insert: string, start: number, end = start): { text: string; cursor: number } {
  return { text: text.slice(0, start) + insert + text.slice(end), cursor: start + insert.length };
}
