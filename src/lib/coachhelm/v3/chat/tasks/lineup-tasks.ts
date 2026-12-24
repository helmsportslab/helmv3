/**
 * CoachHelm chat: telling the team the lineup.
 *
 *   publish_lineup   `publishTournamentLineup` (golf/actions/tournaments.ts): the lineup saved on the tournament is
 *                    published as players read it. The first time every active player gets a bell row and a push, on the
 *                    lineup or left off it (TRN-C38); after that only the players whose place changed. Who is told comes
 *                    from `lineupAudience` (lib/golf/lineup-audience.ts) and the words from `tournamentLineupNotice`
 *                    (lib/golf/tournament-fanout.ts), the same functions the action uses.
 *
 * Before this a lineup set from Ask stayed silent: `set_lineup` saves it for coaches only. A coach who sets and publishes
 * in one turn gets two cards, which Approve all runs in order. Cards are planned side by side, so this one cannot read the
 * lineup the other card has not saved yet: it takes that card's seats (`entries`), names the players, and at commit checks
 * the saved lineup is exactly those seats before publishing. If the set card was cancelled or failed, nothing is published.
 */
import 'server-only';
import { z } from 'zod';
import { publishTournamentLineup } from '@/app/golf/actions/tournaments';
import { lineupAudience, type LineupPublished, type LineupSeat } from '@/lib/golf/lineup-audience';
import { tournamentLineupNotice } from '@/lib/golf/tournament-fanout';
import { tourTable } from '@/lib/golf/tournaments-tables';
import { keyOf } from '../action-planners';
import type { ProposalFact } from '../action-types';
import { nameList, peopleChanged, reachOf, seatLine, seatsKey, seenPlayers, seenTournament, tournamentDates, type SeatRole, type SeenPlayer } from '../card-truth';
import type { ChatTool, TaskTool } from '../engine/tool';
import { coachOnly, done, failed, now, plural, rosterPlayer, settle, type StoredProposal } from './kit';

const Seat = z.object({ player_id: z.string().uuid(), role: z.enum(['lineup', 'alternate', 'individual']), slot: z.number().int().min(1).max(9).nullable() });
const PublishInput = z.strictObject({
  tournament_id: z.string().uuid(),
  entries: z.array(Seat).min(1).max(20).optional().describe('Only with set_lineup in the same turn: that card’s entries, alternates included.'),
});
type PublishInput = z.infer<typeof PublishInput>;
const PublishStored = z.object({
  tournament_id: z.string().uuid(),
  tournament: z.string(),
  first: z.boolean(),
  /** When the lineup was last published as the card read it: a publish counts as this card's only if it is later. */
  published_at: z.string().nullable(),
  seats: z.array(Seat).min(1),
  /** The players this publish tells: everyone on the roster the first time, then those whose place changed. */
  seen_people: z.array(z.object({ id: z.string(), name: z.string(), account: z.boolean() })),
});
const tournamentHref = (id: string) => `/golf/dashboard/tournaments/${id}`;
/** Published after the card read it: a later time than the one it saw, compared as instants, or a first publish. */
export const publishedSince = (now: string | null, atPlan: string | null): boolean => now != null && (atPlan == null || Date.parse(now) > Date.parse(atPlan));
type SavedLineup = LineupPublished & { seats: Array<LineupSeat & { role: SeatRole }> };

/** The seats saved on the tournament now, and what players last saw. Null when either could not be read. */
async function savedNow(sb: Parameters<typeof tourTable>[0], tournamentId: string): Promise<SavedLineup | null> {
  const [entries, t] = await Promise.all([
    tourTable(sb, 'golf_tournament_entries').select('player_id, role, slot').eq('tournament_id', tournamentId),
    tourTable(sb, 'golf_tournaments').select('lineup_published_at, lineup_published_entries').eq('id', tournamentId).maybeSingle(),
  ]);
  if (entries.error || t.error || !t.data) return null;
  const { lineup_published_at, lineup_published_entries } = t.data as LineupPublished;
  return { seats: ((entries.data ?? []) as SavedLineup['seats']).map((e) => ({ player_id: e.player_id, role: e.role, slot: e.slot ?? null })), lineup_published_at, lineup_published_entries };
}

/** Whether publishing these seats is a first post, and which of the roster hears it: the people the action tells. */
function reachNow(roster: readonly { id: string }[], saved: LineupPublished, seats: readonly LineupSeat[]): { first: boolean; ids: string[] } {
  const { first, changed } = lineupAudience(saved, seats);
  return { first, ids: roster.map((p) => p.id).filter((id) => !changed || changed.includes(id)) };
}

export const publishLineupTool: TaskTool<PublishInput, StoredProposal> = {
  kind: 'task',
  name: 'publish_lineup',
  description: 'Publish a tournament’s lineup and tell the team (bell and push), or, published before, only the players whose place changed. The card shows who is told and the words. Proposed with set_lineup in the same turn, pass every player on it, alternates included.',
  input: PublishInput,
  progress: () => 'Preparing to publish the lineup',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const t = await seenTournament(ctx.sb, who, input.tournament_id);
    const saved = await savedNow(ctx.sb, t.id);
    if (!saved) throw new Error('The tournament could not be read just now. Try again in a moment.');
    const fromCard = Boolean(input.entries);
    const seats = fromCard ? input.entries!.map((e) => ({ player_id: rosterPlayer(who, e.player_id).id, role: e.role, slot: e.role === 'lineup' ? e.slot : null })) : t.seats.map(({ player_id, role, slot }) => ({ player_id, role, slot }));
    if (!seats.length) throw new Error(`No lineup is set on ${t.name} yet, so there is nothing to publish. Set the lineup first.`);
    const { first, ids } = reachNow(who.roster, saved, seats);
    const people: SeenPlayer[] = await seenPlayers(ctx.sb, who, ids);
    // A seat held by someone no longer on the roster is not named, and counted.
    const onRoster = who.roster.filter((p) => seats.some((s) => s.player_id === p.id));
    const { recipients, not_reached } = reachOf(people, true);
    const notice = tournamentLineupNotice(t.name, first);
    const pending = fromCard && seatsKey(seats) !== seatsKey(saved.seats);
    const nobody = people.length ? 'nobody it would tell has an account yet' : 'no player’s place changed since it was last published';
    const facts: ProposalFact[] = [
      { label: 'Tournament', value: `${t.name} · ${tournamentDates(t)}` },
      pending
        ? { label: 'Lineup', value: `The lineup on the set_lineup card above (${nameList(onRoster.map((p) => p.name))}). It publishes only if that is the lineup saved when this runs; otherwise nothing is sent.` }
        : { label: 'Lineup', value: t.seats.map(seatLine).join('\n') },
      { label: 'Tells', value: recipients.length ? `${plural(recipients.length, 'player')}${people.length < who.roster.length ? ' whose place changed' : ''}, push and bell` : `Nobody: ${nobody}` },
      ...(recipients.length ? [{ label: 'What they get', value: `“${notice.title}”, “${notice.body}”` }] : []),
      ...(not_reached.length ? [{ label: 'Will not get it', value: `${nameList(not_reached.map((p) => p.name))} (${not_reached[0]!.reason})` }] : []),
      ...(seats.length > onRoster.length ? [{ label: 'Not named', value: `${plural(seats.length - onRoster.length, 'player')} on the lineup no longer on your roster` }] : []),
      ...(t.locked_at ? [] : [{ label: 'Locked', value: 'No. Lock it separately once it is final.' }]),
    ];
    return {
      action: recipients.length ? `Publish to ${plural(recipients.length, 'player')}` : 'Publish the lineup',
      summary: `Publish the lineup for ${t.name}.`,
      facts,
      affects: (people.length ? people : onRoster).map((p) => ({ kind: 'player' as const, id: p.id, label: p.name })),
      notifications: recipients.length ? [`${plural(recipients.length, 'player')} ${recipients.length === 1 ? 'gets' : 'get'} a push and a bell row once Undo closes: “${notice.title}”, “${notice.body}”.`] : [`Nobody is told: ${nobody}.`],
      missing: [],
      idempotency_key: keyOf(['publish_lineup', t.id, seatsKey(seats), saved.lineup_published_at ?? 'first']),
      recipients,
      not_reached,
      delivery: recipients.length ? { channels: ['push', 'in_app'], title: notice.title, body: notice.body, note: 'The words name the event only, never a teammate.' } : null,
      visible_to: 'recipients',
      visible_note: 'A player on the lineup sees their own spot in the tournament, and a player left off sees that they are not travelling. A change saved after this reaches nobody until it is published again.',
      undo: { window: true, after: 'The app has no unpublish. Publishing again after a change tells the players whose place changed.' },
      tool: 'publish_lineup',
      input: { tournament_id: t.id, tournament: t.name, first, published_at: saved.lineup_published_at, seats, seen_people: people, asked: input },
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
    const already = publishedSince(before.lineup_published_at, s.published_at) && seatsKey(before.seats) === seatsKey(s.seats);
    if (!already) {
      // The card is true only if the saved lineup is the one it showed, and the people it tells are as they were.
      if (seatsKey(before.seats) !== seatsKey(s.seats)) return failed(name, `The lineup saved on ${s.tournament} is not the one this card showed, so it was not published. ${nothing} Set the lineup, then ask to publish it again.`, false, 'card_out_of_date');
      const reach = reachNow(who.roster, before, s.seats);
      // A player who joined the roster since is one more than the card said.
      const joined = who.roster.filter((p) => reach.ids.includes(p.id) && !s.seen_people.some((seen) => seen.id === p.id));
      if (joined.length) return failed(name, `This card did not say that ${nameList(joined.map((p) => p.name))} would be told too. ${nothing} Ask for it again.`, false, 'card_out_of_date');
      const moved = await peopleChanged(ctx.sb, who, s.seen_people, nothing).catch(() => `Who can be told could not be checked just now. ${nothing}`);
      if (moved) return failed(name, moved, false, 'card_out_of_date');
      // What players last saw decides both the words and who hears: if it moved, neither is what the card said.
      if (reach.first !== s.first || reach.ids.length !== s.seen_people.length) return failed(name, `What players can see of the lineup for ${s.tournament} changed after this card was made, so who is told and the words are no longer the ones on it. ${nothing} Ask again.`, false, 'card_out_of_date');
    }
    const told = s.seen_people.filter((p) => p.account);
    // What the publish itself answered: the receipt says that, not what the card expected.
    let nobody = false;
    const receipt = await settle({
      action: name,
      nothing,
      where: 'the tournament on Tournaments',
      look: async () => {
        const n = await savedNow(ctx.sb, s.tournament_id);
        return n ? publishedSince(n.lineup_published_at, s.published_at) && seatsKey(n.seats) === seatsKey(s.seats) : null;
      },
      write: async () => {
        const r = await publishTournamentLineup(s.tournament_id);
        nobody = r.success && r.data?.told === 'unchanged';
        return { success: r.success, error: r.success ? undefined : r.error };
      },
      receipt: () => {
        const heard = nobody ? [] : told;
        const said = heard.length ? `, and ${plural(heard.length, 'player is', 'players are')} told` : ', and nobody is told';
        return done(name, `The lineup for ${s.tournament} is published${said}.`, [{ kind: 'lineup', count: 1, href: tournamentHref(s.tournament_id), label: s.tournament }], heard.length ? (['push', 'in_app'] as const).map((channel) => ({ channel, recipients: heard.length, status: 'queued' as const, to: heard.map((p) => p.name) })) : []);
      },
    });
    return receipt;
  },
};

/** In a fixed order. Coach surfaces only; the registry defers it. */
export function lineupTools(): ChatTool[] {
  return [publishLineupTool] as ChatTool[];
}
