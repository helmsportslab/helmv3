/**
 * CoachHelm chat: telling the team the lineup.
 *
 *   publish_lineup   `publishTournamentLineup` (golf/actions/tournaments.ts): the lineup saved on the tournament is
 *                    published as players read it, and every active player gets a bell row and a push, on the lineup or
 *                    left off it (TRN-C38), whose words come from `tournamentLineupNotice`
 *                    (lib/golf/tournament-fanout.ts), the same function the action sends.
 *
 * Before this a lineup set from Ask stayed silent: `set_lineup` saves it for coaches only. A coach who sets and publishes
 * in one turn gets two cards, which Approve all runs in order. Cards are planned side by side, so this one cannot read the
 * lineup the other card has not saved yet: it takes that card's players (`player_ids`), names them, and at commit checks the
 * saved lineup is exactly those players before publishing. If the set card was cancelled or failed, nothing is published.
 */
import 'server-only';
import { z } from 'zod';
import { publishTournamentLineup } from '@/app/golf/actions/tournaments';
import { tournamentLineupNotice } from '@/lib/golf/tournament-fanout';
import { tourTable } from '@/lib/golf/tournaments-tables';
import { keyOf } from '../action-planners';
import type { ProposalFact } from '../action-types';
import { nameList, peopleChanged, reachOf, seatLine, seenPlayers, seenTournament, tournamentDates, type SeenPlayer } from '../card-truth';
import type { ChatTool, TaskTool } from '../engine/tool';
import { coachOnly, done, failed, now, plural, rosterPlayer, settle, type StoredProposal } from './kit';

const PublishInput = z.strictObject({
  tournament_id: z.string().uuid(),
  player_ids: z.array(z.string().uuid()).min(1).max(20).optional().describe('Only with set_lineup in the same turn: every player on that card, alternates included.'),
});
type PublishInput = z.infer<typeof PublishInput>;
const PublishStored = z.object({
  tournament_id: z.string().uuid(),
  tournament: z.string(),
  first: z.boolean(),
  /** When the lineup was last published as the card read it: a publish counts as this card's only if it is later. */
  published_at: z.string().nullable(),
  ids: z.array(z.string()).min(1),
  seen_people: z.array(z.object({ id: z.string(), name: z.string(), account: z.boolean() })),
});
const tournamentHref = (id: string) => `/golf/dashboard/tournaments/${id}`;
/** Published after the card read it: a later time than the one it saw, compared as instants, or a first publish. */
export const publishedSince = (now: string | null, atPlan: string | null): boolean => now != null && (atPlan == null || Date.parse(now) > Date.parse(atPlan));
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && new Set(a).size === new Set([...a, ...b]).size;

/** The players saved on the tournament's lineup now, and when it was last published. Null when either could not be read. */
async function savedNow(sb: Parameters<typeof tourTable>[0], tournamentId: string): Promise<{ ids: string[]; published_at: string | null } | null> {
  const [entries, t] = await Promise.all([
    tourTable(sb, 'golf_tournament_entries').select('player_id').eq('tournament_id', tournamentId),
    tourTable(sb, 'golf_tournaments').select('lineup_published_at').eq('id', tournamentId).maybeSingle(),
  ]);
  if (entries.error || t.error || !t.data) return null;
  return { ids: ((entries.data ?? []) as Array<{ player_id: string }>).map((e) => e.player_id), published_at: (t.data as { lineup_published_at: string | null }).lineup_published_at };
}

export const publishLineupTool: TaskTool<PublishInput, StoredProposal> = {
  kind: 'task',
  name: 'publish_lineup',
  description: 'Publish a tournament’s lineup and tell the team (bell and push). The card shows who is told and the words. Proposed with set_lineup in the same turn, pass every player on it, alternates included.',
  input: PublishInput,
  progress: () => 'Preparing to publish the lineup',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const t = await seenTournament(ctx.sb, who, input.tournament_id);
    const saved = await savedNow(ctx.sb, t.id);
    if (!saved) throw new Error('The tournament could not be read just now. Try again in a moment.');
    const fromCard = Boolean(input.player_ids);
    const ids = fromCard ? [...new Set(input.player_ids!.map((id) => rosterPlayer(who, id).id))] : [...new Set(t.seats.map((s) => s.player_id))];
    if (!ids.length) throw new Error(`No lineup is set on ${t.name} yet, so there is nothing to publish. Set the lineup first.`);
    // Who is told: every player on the roster with an account, as the action tells them. A player left off the lineup hears it too.
    const people: SeenPlayer[] = await seenPlayers(ctx.sb, who, who.roster.map((p) => p.id));
    // A seat held by someone no longer on the roster is not named, and counted.
    const onRoster = who.roster.filter((p) => ids.includes(p.id));
    const { recipients, not_reached } = reachOf(people, true);
    const first = saved.published_at == null;
    const notice = tournamentLineupNotice(t.name, first);
    const pending = fromCard && !sameSet(ids, saved.ids);
    const facts: ProposalFact[] = [
      { label: 'Tournament', value: `${t.name} · ${tournamentDates(t)}` },
      pending
        ? { label: 'Lineup', value: `The lineup on the set_lineup card above (${nameList(onRoster.map((p) => p.name))}). It publishes only if that is the lineup saved when this runs; otherwise nothing is sent.` }
        : { label: 'Lineup', value: t.seats.map(seatLine).join('\n') },
      { label: 'Tells', value: recipients.length ? `${plural(recipients.length, 'player')}, push and bell` : 'Nobody: nobody on your roster has an account yet' },
      { label: 'What they get', value: `“${notice.title}”, “${notice.body}”` },
      ...(not_reached.length ? [{ label: 'Will not get it', value: `${nameList(not_reached.map((p) => p.name))} (${not_reached[0]!.reason})` }] : []),
      ...(ids.length > onRoster.length ? [{ label: 'Not named', value: `${plural(ids.length - onRoster.length, 'player')} on the lineup no longer on your roster` }] : []),
      ...(t.locked_at ? [] : [{ label: 'Locked', value: 'No. Lock it separately once it is final.' }]),
    ];
    return {
      action: recipients.length ? `Publish to ${plural(recipients.length, 'player')}` : 'Publish the lineup',
      summary: `Publish the lineup for ${t.name}.`,
      facts,
      affects: people.map((p) => ({ kind: 'player' as const, id: p.id, label: p.name })),
      notifications: recipients.length ? [`${plural(recipients.length, 'player')} ${recipients.length === 1 ? 'gets' : 'get'} a push and a bell row once Undo closes: “${notice.title}”, “${notice.body}”.`] : ['Nobody is told: nobody on your roster has an account yet.'],
      missing: [],
      idempotency_key: keyOf(['publish_lineup', t.id, [...ids].sort().join(','), saved.published_at ?? 'first']),
      recipients,
      not_reached,
      delivery: recipients.length ? { channels: ['push', 'in_app'], title: notice.title, body: notice.body, note: 'The words name the event only, never a teammate.' } : null,
      visible_to: 'recipients',
      visible_note: 'A player on the lineup sees their own spot in the tournament, and a player left off sees that they are not travelling. A change saved after this reaches nobody until it is published again.',
      undo: { window: true, after: 'The app has no unpublish. Publishing again after a change tells the team it changed.' },
      tool: 'publish_lineup',
      input: { tournament_id: t.id, tournament: t.name, first, published_at: saved.published_at, ids, seen_people: people, asked: input },
      planned_at: now(),
    };
  },
  commit: async (ctx, proposal) => {
    const name = 'publish_lineup';
    const who = coachOnly(ctx);
    const parsed = PublishStored.safeParse(proposal.input);
    if (!parsed.success) return failed(name, 'This card could not be read back, so it was not run. Nothing was published and nobody was told.', false, 'card_out_of_date');
    const s = parsed.data;
    const nothing = 'Nothing was published and nobody was told.';
    const before = await savedNow(ctx.sb, s.tournament_id);
    if (!before) return failed(name, `The lineup could not be checked just now. ${nothing} Try again in a moment.`, true);
    const already = publishedSince(before.published_at, s.published_at) && sameSet(before.ids, s.ids);
    if (!already) {
      // The card is true only if the saved lineup is the one it named, and the people on it are as they were.
      if (!sameSet(before.ids, s.ids)) return failed(name, `The lineup saved on ${s.tournament} is not the one this card showed, so it was not published. ${nothing} Set the lineup, then ask to publish it again.`, false, 'card_out_of_date');
      // The words depend on whether it was ever published: someone else publishing since the card changes them.
      if ((before.published_at == null) !== s.first) return failed(name, `The lineup for ${s.tournament} was published by someone else after this card was made, so the words on it are no longer the ones players would get. ${nothing} Ask again.`, false, 'card_out_of_date');
      // Everyone on the roster is told, so a player who joined it since is one more than the card said.
      const joined = who.roster.filter((p) => !s.seen_people.some((seen) => seen.id === p.id));
      if (joined.length) return failed(name, `This card did not say that ${nameList(joined.map((p) => p.name))} would be told too, and now the whole roster is. ${nothing} Ask for it again.`, false, 'card_out_of_date');
      const moved = await peopleChanged(ctx.sb, who, s.seen_people, nothing).catch(() => `Who can be told could not be checked just now. ${nothing}`);
      if (moved) return failed(name, moved, false, 'card_out_of_date');
    }
    const told = s.seen_people.filter((p) => p.account);
    const receipt = await settle({
      action: name,
      nothing,
      where: 'the tournament on Tournaments',
      look: async () => {
        const n = await savedNow(ctx.sb, s.tournament_id);
        return n ? publishedSince(n.published_at, s.published_at) && sameSet(n.ids, s.ids) : null;
      },
      write: async () => {
        const r = await publishTournamentLineup(s.tournament_id);
        return { success: r.success, error: r.success ? undefined : r.error };
      },
      receipt: () => done(name, `The lineup for ${s.tournament} is published${told.length ? `, and ${plural(told.length, 'player is', 'players are')} told` : ''}.`, [{ kind: 'lineup', count: 1, href: tournamentHref(s.tournament_id), label: s.tournament }], told.length ? (['push', 'in_app'] as const).map((channel) => ({ channel, recipients: told.length, status: 'queued' as const, to: told.map((p) => p.name) })) : []),
    });
    return receipt;
  },
};

/** In a fixed order. Coach surfaces only; the registry defers it. */
export function lineupTools(): ChatTool[] {
  return [publishLineupTool] as ChatTool[];
}
