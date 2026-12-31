// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionProposal } from '@/lib/coachhelm/v3/chat/action-types';
import { CAP_ROSTER, CAP_ROSTER_40, CAP_TASKS, type CapTask } from '../../../../../preview/fixtures-chat-capabilities';
import { BODY_TOOLS, CARD_PHASES, CARD_TOOLS, CardBody, cardCopy, isOutOfDate, type CardDensity, type CardPerson, type CardPhase } from '..';
import { undoParts } from '../kit';
import { AppLinkRow, CoachNoteChip, NotTracked, WorkedOut, computedSummary } from '../answers';
import { HandoffBody } from '../drafts';
import { clockRange, dayWords, namesIn } from '../facts';
import { WORK_KINDS } from '../work-words';
import { expectLabelInName } from '../../../../../__tests__/label-in-name';

afterEach(cleanup);

/** Every stored plan the gallery has: each task's typical one and its cases (long, one recipient, forty, something missing). */
const CASES: Array<{ id: string; cap: CapTask; proposal: ActionProposal; roster: CardPerson[] }> = CAP_TASKS.flatMap((cap) => [
  { id: cap.tool, cap, proposal: cap.proposal, roster: CAP_ROSTER },
  ...Object.entries(cap.variants ?? {}).map(([name, v]) => ({ id: `${cap.tool} (${name})`, cap, proposal: v.proposal, roster: v.roster ?? CAP_ROSTER })),
]);

const receiptFor = (cap: CapTask, phase: CardPhase) => (phase === 'saved' ? cap.saved : phase === 'partial' ? (cap.partial ?? cap.saved) : phase === 'failed' || phase === 'unclear' ? cap.failed : phase === 'held' || phase === 'undoing' || phase === 'committing' ? { ...cap.saved, status: 'held' as const } : null);
const draw = (c: (typeof CASES)[number], phase: CardPhase = 'proposed', density: CardDensity = 'full', roster = c.roster) => render(<CardBody tool={c.cap.tool} proposal={c.proposal} receipt={receiptFor(c.cap, phase)} phase={phase} density={density} roster={roster} onAsk={() => undefined} />);

const SOURCE = join(process.cwd(), 'src/lib/coachhelm/v3/chat');
/** The task tools' names, read from the files that define them, so this lane needs no server module to know the list. */
function registeredTasks(): string[] {
  const names = (file: string, pattern: RegExp) => [...readFileSync(join(SOURCE, file), 'utf8').matchAll(pattern)].map((m) => (m[1] ?? m[2])!);
  return [...new Set([...names('create-tools.ts', /^\s+name: '([a-z_]+)',$/gm), ...names('tasks.ts', /^\s+name: '([a-z_]+)',$/gm), ...names('practice-draft.ts', /^\s+name: '(publish_[a-z_]+)',$/gm), ...['event-tasks.ts', 'event-edit-tasks.ts', 'development-tasks.ts', 'qualifier-tasks.ts', 'task-tasks.ts', 'qualifier-flow-tasks.ts', 'lineup-tasks.ts', 'message-tasks.ts', 'edit-tasks.ts', 'player-tasks.ts', 'tournament-tasks.ts', 'tournament-edit-tasks.ts'].flatMap((f) => names(`tasks/${f}`, /^\s+name: '([a-z_]+)',$|^const NAME = '([a-z_]+)';$/gm))])];
}

describe('the catalogue covers the registry', () => {
  it('has words and a body for every task tool the engine defines, and for nothing else', () => {
    const tasks = registeredTasks().sort();
    // 38 since 11 Dec 2026 (actions): update_qualifier, confirm_qualifier_selection, publish_lineup, close_poll,
    // unpublish_practice_plan and update_recruit_stage were added on purpose, each with a row, a body and a fixture.
    // 40 since the same day (owner, 11 Dec 2026: a player's Ask may act): the player's rsvp_event and
    // acknowledge_announcement (`tasks/player-tasks.ts`), each with a row, a body and a fixture.
    // 43 since 21 Dec 2026: create_tournament, update_tournament and cancel_tournament (`tasks/tournament-tasks.ts`,
    // `tournament-edit-tasks.ts`), each with a row, a body and a fixture.
    expect(tasks.length).toBe(43);
    expect([...CARD_TOOLS].sort()).toEqual(tasks);
    expect([...BODY_TOOLS].sort()).toEqual(tasks);
    expect(CAP_TASKS.map((t) => t.tool).sort()).toEqual(tasks);
  });

  it('says of every task how things stand once its card is set aside, in the words Undo uses', () => {
    for (const t of CAP_TASKS) {
      const copy = cardCopy(t.tool, t.proposal);
      expect(copy.undone, t.tool).toBe(`Undone. ${copy.asItWas}`);
      expect(copy.asItWas, t.tool).toMatch(/^[A-Z].*\.$/);
    }
    expect(cardCopy('archive_season', { action: 'Archive the season', summary: 'Fall 2026', facts: [], affects: [], notifications: [], missing: [], idempotency_key: 'k' }).asItWas).toBe('Nothing was saved, and nobody was told.');
  });

  it('gives a tool it has not met the plan’s own words and every fact', () => {
    const proposal: ActionProposal = { action: 'Archive the season', summary: 'Fall 2026', facts: [{ label: 'Rounds', value: '212' }], affects: [], notifications: ['Nobody is told.'], missing: [], idempotency_key: 'k' };
    render(<CardBody tool="archive_season" proposal={proposal} receipt={null} phase="proposed" density="full" />);
    expect(cardCopy('archive_season', proposal).reach).toBe('private');
    // A fact the body has no words of its own for waits behind the one Details key.
    expect(screen.queryByText('Rounds')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByText('Rounds')).toBeTruthy();
    expect(screen.getByText('212')).toBeTruthy();
  });
});

describe('every body draws every state, from the real plan and receipt types', () => {
  it.each(CASES.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    for (const density of ['full', 'compact'] as const) {
      for (const phase of CARD_PHASES) {
        const { container, unmount } = draw(c, phase, density);
        const body = container.querySelector(`[data-ch-card-body="${c.cap.tool}"]`);
        expect(body, `${c.id} ${phase} ${density}`).toBeTruthy();
        // Read first: what will happen and who is affected. The group is named by that sentence.
        expect(body!.getAttribute('aria-label')!.length).toBeGreaterThan(8);
        // The shell owns every button that decides anything. A body has only disclosures.
        // (A delivery worded differently by channel has a switch between them; a person's own words, a select.)
        for (const b of within(body as HTMLElement).queryAllByRole('button')) expect(b.textContent + (b.getAttribute('aria-label') ?? '')).toMatch(/Show|Hide|Details|Set it|Push|In the app|Email|Message/);
        expect(body!.querySelector('a')).toBeNull();
        unmount();
      }
    }
  });
});

describe('a card that sends nothing', () => {
  const quiet = CASES.filter((c) => cardCopy(c.cap.tool, c.proposal).reach !== 'sends');

  it('says who sees it while that is still to come, and once it is saved', () => {
    expect(quiet.map((c) => c.cap.tool)).toEqual(expect.arrayContaining(['rsvp_event', 'acknowledge_announcement', 'create_drill', 'close_poll', 'add_round_note']));
    for (const c of quiet) {
      for (const phase of ['proposed', 'saved'] as const) {
        const { container, unmount } = draw(c, phase);
        expect(container.querySelector('.ch-akc-told')?.textContent?.length ?? 0, `${c.id} ${phase}`).toBeGreaterThan(5);
        unmount();
      }
    }
  });

  it('says nothing about who sees it when it was undone, set aside or refused, and draws no empty foot', () => {
    for (const c of quiet) {
      for (const phase of ['undone', 'cancelled', 'superseded', 'failed', 'expired'] as const) {
        const { container, unmount } = draw(c, phase);
        expect(container.querySelector('.ch-akc-told'), `${c.id} ${phase}`).toBeNull();
        if (c.proposal.visible_note) expect(container.querySelector('.ch-akc-foot > p')?.textContent ?? '', `${c.id} ${phase}`).not.toContain(c.proposal.visible_note);
        const foot = container.querySelector('.ch-akc-foot');
        if (foot) expect(foot.children.length, `${c.id} ${phase}: an empty foot`).toBeGreaterThan(0);
        // Still named for a screen reader, by what the card was about.
        expect(container.querySelector('[data-ch-card-body]')!.getAttribute('aria-label')!.length, `${c.id} ${phase}`).toBeGreaterThan(8);
        unmount();
      }
    }
  });

  it('a line about what cannot be taken back reads on its own', () => {
    for (const c of CASES) {
      const { container, unmount } = draw(c);
      expect(container.querySelector('.ch-akc-final')?.textContent ?? '', c.id).not.toMatch(/^(None|No|Not|Never)\b/);
      unmount();
    }
    const ack = CASES.find((c) => c.id === 'acknowledge_announcement')!;
    const { container } = draw(ack);
    expect(container.querySelector('.ch-akc-final')!.textContent).toBe('Once saved, an acknowledgement cannot be taken back in the app.');
    // What the player says by pressing, and no more: Home's own key is "Got it".
    expect(container.querySelector('.ch-akc-subject')!.textContent).toBe('You have read it.');
  });
});

describe('a card that sends to players always shows who and the words', () => {
  const sending = CASES.filter((c) => cardCopy(c.cap.tool, c.proposal).reach === 'sends');

  it('is every task whose plan says somebody is told', () => {
    expect(sending.map((c) => c.cap.tool)).toEqual(expect.arrayContaining(['create_event', 'create_recurring_practice', 'create_qualifier', 'create_goal', 'create_focus_area', 'create_task', 'create_team_announcement', 'publish_practice_plan', 'send_message', 'send_event_reminder']));
  });

  it.each(sending.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const { container } = draw(c);
    const body = container.querySelector<HTMLElement>('[data-ch-card-body][data-reach="sends"]')!;
    // A calendar event and a published plan lead with a panel that says who before anything is opened; the notice itself, word for
    // word, is one tap away behind Details.
    const panel = body.querySelector('.ch-akc-pubA, .ch-akc-panel');
    if (panel) {
      expect(panel.textContent, `${c.id}: the panel says who`).toMatch(/Who|player|coach/);
      fireEvent.click(within(body).getByRole('button', { name: /^Details/ }));
    }
    expect(body, `${c.id}: the body knows it sends`).toBeTruthy();
    // Who is told is one quiet line under the foot's rule (owner, 11 Nov): never a chip, never a bold sentence at the top.
    const told = body.querySelector('.ch-akc-foot > .ch-akc-told')!.textContent!;
    expect(told.length, `${c.id}: the told line`).toBeGreaterThan(8);
    expect(body.querySelector('.ch-badge'), `${c.id}: no chip`).toBeNull();
    expect(body.firstElementChild === panel || body.firstElementChild!.classList.contains('ch-akc-who'), `${c.id}: who it is for comes first`).toBe(true);
    // Who: people by name, or the plain statement that the plan does not name them. Never neither.
    const who = body.querySelector('.ch-akc-who')!;
    const named = c.proposal.affects.filter((a) => a.kind === 'player').map((a) => a.label);
    const coins = who.querySelector('.ch-akc-people__line');
    const gap = /does not list who|not named in the plan/.test(who.textContent!);
    expect(!!coins || gap || named.some((n) => told.includes(n)), `${c.id}: recipients`).toBe(true);
    // The words: set as a quote, or the plain statement that the plan does not carry them. Never a made-up preview, never a box.
    const words = container.querySelector('.ch-akc-notice, .ch-akc-bubble');
    const none = told.includes('The exact wording is not shown here.');
    expect(!!words !== none, `${c.id}: words, or the statement that there are none, and not both`).toBe(true);
    expect(container.querySelector('.ch-akc-nowords'), `${c.id}: no grey box`).toBeNull();
  });

  it('prints a sent message whole, however long, and says how much is under the fold', () => {
    const long = CASES.find((c) => c.id === 'create_team_announcement (long)')!;
    const { container } = draw(long);
    const message = long.proposal.facts.find((f) => f.label === 'Message')!.value;
    expect(container.querySelector('.ch-akc-notice .ch-akc-clamp__t')!.textContent).toBe(message);
    const key = screen.getByRole('button', { name: new RegExp(`Show the whole message · ${message.length.toLocaleString('en-US')} characters`) });
    expect(key.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(key);
    expect(screen.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('keeps every one of forty recipients one tap away, by name', () => {
    const forty = CASES.find((c) => c.id === 'send_event_reminder (forty)')!;
    draw(forty);
    expect(screen.queryByText('Quinn Marlowe')).toBeNull();
    const key = screen.getByRole('button', { name: /Show all 40/ });
    // SWP-02 (WCAG 2.5.3): the key is named by the names it shows, so Voice Control reaches it by them; no aria-label.
    expect(key.hasAttribute('aria-label')).toBe(false);
    expectLabelInName(key, key.querySelector('.ch-akc-people__names')!.textContent!);
    fireEvent.click(key);
    expect(screen.getByRole('button', { name: /Hide the list$/ })).toBe(key);
    for (const p of CAP_ROSTER_40) expect(screen.getByText(p.name)).toBeTruthy();
  });

  it('names one recipient in full, with no count and no key', () => {
    draw(CASES.find((c) => c.id === 'send_event_reminder (one)')!);
    expect(screen.getAllByText(/Theo Marchetti/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull();
  });

  it('shows the reminder exactly as it arrives, and who will not get it', () => {
    const c = CASES.find((x) => x.id === 'send_event_reminder')!;
    const { container } = draw(c);
    const notice = container.querySelector('.ch-akc-notice')!;
    expect(notice.textContent).toBe('Reminder: Short-game practiceThu, Nov 12, 3:00 PM at Short-game area, Ridgeline GC');
    expect(screen.getByText(/Owen Park \(no account yet\)/)).toBeTruthy();
  });

  it('says so in the state: sending, sent, not sent', () => {
    const c = CASES.find((x) => x.id === 'create_task')!;
    expect(draw(c, 'proposed').container.querySelector('.ch-akc-told')!.textContent).toBe('4 players get a notice in the app.');
    cleanup();
    expect(draw(c, 'saved').container.querySelector('.ch-akc-told')!.textContent).toBe('4 players got a notice in the app.');
    cleanup();
    for (const phase of ['undone', 'cancelled', 'superseded', 'failed', 'expired'] as const) {
      const { container, unmount } = draw(c, phase);
      expect(container.querySelector('.ch-akc-told[data-withdrawn]')!.textContent).toBe('Not sent. 4 players would have got a notice in the app.');
      expect(container.querySelector('.ch-badge')).toBeNull();
      unmount();
    }
  });
});

describe('nothing reaches a card that the plan did not put there', () => {
  it('draws only the people the plan names, whatever roster it is handed', () => {
    const three = CASES.find((c) => c.id === 'create_team_announcement (one)')!;
    const { container } = draw(three, 'proposed', 'full', CAP_ROSTER_40);
    const namedInPlan = three.proposal.affects.map((a) => a.label);
    for (const p of CAP_ROSTER_40.filter((x) => !namedInPlan.includes(x.name))) expect(container.textContent).not.toContain(p.name);
  });

  it('puts in a player-facing preview only the words the player gets', () => {
    for (const c of CASES) {
      const { container, unmount } = draw(c);
      for (const notice of container.querySelectorAll('.ch-akc-notice, .ch-akc-bubble')) {
        // Coach-only facts never sit inside the frame that shows what a player receives.
        for (const f of c.proposal.facts.filter((x) => /Will not get it|Replaces|Urgency|Acknowledgement|How|Status|Not marked|Changes a mark/.test(x.label))) expect(notice.textContent, `${c.id}: ${f.label}`).not.toContain(f.value);
      }
      unmount();
    }
  });

  it('never frames a coach-only thing as something a player receives', () => {
    for (const c of CASES.filter((x) => cardCopy(x.cap.tool, x.proposal).reach === 'private')) {
      const { container, unmount } = draw(c);
      expect(container.querySelector('.ch-akc-notice, .ch-akc-bubble'), c.id).toBeNull();
      expect(container.querySelector('.ch-akc-reach[data-reach="sends"]'), c.id).toBeNull();
      unmount();
    }
    for (const tool of ['set_availability_note', 'create_recruit', 'add_blocked_time']) expect(cardCopy(tool, CAP_TASKS.find((t) => t.tool === tool)!.proposal).reach).toBe('private');
  });

  it('says a private note is the coach’s alone, and a removed one has no key', () => {
    // C5: "Saved a note: ..." and Undo, which removes it.
    const removed: string[] = [];
    render(<CoachNoteChip note={{ op: 'saved', note_id: 'n1', text: 'Qualifying is 54 holes.' }} onRemove={(id) => removed.push(id)} />);
    expect(screen.getByRole('status').querySelector('.ch-akc-noted__line')?.textContent).toBe('Saved a note: Qualifying is 54 holes.');
    expect(screen.getByText('Only you can see your notes. Players never do.')).toBeTruthy();
    const undo = screen.getByRole('button', { name: 'Undo: remove the note “Qualifying is 54 holes.”' });
    expect(undo.textContent).toBe('Undo');
    undo.click();
    expect(removed).toEqual(['n1']);
    cleanup();
    render(<CoachNoteChip note={{ op: 'removed', note_id: 'n1', text: 'Qualifying is 54 holes.' }} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('what a coach must be told, card by card', () => {
  const of = (id: string) => CASES.find((c) => c.id === id)!;

  it('puts the lock’s warning first, offers it no Undo, and shows exactly what is locked', () => {
    const { container } = draw(of('lock_lineup'));
    expect(container.querySelector('[data-ch-card-body]')!.firstElementChild!.textContent).toBe('This happens the moment you press. There is no Undo.');
    expect(cardCopy('lock_lineup', of('lock_lineup').proposal).immediate).toBe(true);
    expect(screen.getByText(/Sandhills Invitational/)).toBeTruthy();
    for (const name of ['Sofia Alvarez', 'Eli Brandt', 'Jonah Okafor', 'Ava Lindqvist', 'Priya Natarajan', 'Owen Park']) expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByText(/A locked lineup cannot be unlocked\./)).toBeTruthy();
    expect(screen.queryByText(/The plan does not show the lineup/)).toBeNull();
  });

  it('says so plainly when an older lock card shows nothing of what it locks', () => {
    const { container } = draw(of('lock_lineup (older)'));
    expect(container.querySelector('[data-ch-card-body]')!.firstElementChild!.textContent).toBe('This locks the moment you press. There is no Undo.');
    expect(screen.getByText('The plan does not show the lineup. Open the tournament to check it first.')).toBeTruthy();
  });

  it('marks what the coach still has to give, and asks for it only while the card is open', () => {
    const c = of('create_recurring_practice (missing)');
    draw(c);
    expect(screen.getByText('Not set')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Set it' })).toBeTruthy();
    cleanup();
    draw(c, 'held');
    expect(screen.queryByRole('button', { name: 'Set it' })).toBeNull();
  });

  it('draws every date of a series in Ask, and the first four with the rest one tap away in quick chat', () => {
    const c = of('create_recurring_practice (missing)');
    expect(draw(c, 'proposed', 'full').container.querySelectorAll('.ch-akc-days .ch-akc-tile').length).toBe(26);
    cleanup();
    const { container } = draw(c, 'proposed', 'compact');
    expect(container.querySelectorAll('.ch-akc-days .ch-akc-tile').length).toBe(4);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 26' }));
    expect(container.querySelectorAll('.ch-akc-days .ch-akc-tile').length).toBe(26);
  });

  it('says a mark changes, and who is left alone', () => {
    draw(of('record_attendance'));
    expect(screen.getByText(/Jonah Okafor: Present now, Late after/)).toBeTruthy();
    expect(screen.getByText('1 player on the roster is left as they are.')).toBeTruthy();
    expect(screen.getAllByText(/Nothing is sent to players\./).length).toBeGreaterThan(0);
  });

  it('keeps the earlier note and says so', () => {
    draw(of('add_round_note'));
    expect(screen.getByText('Good patience on the back nine. The par save on 14 is the shot of the day.')).toBeTruthy();
    expect(screen.getByText('The earlier note stays. This goes under it.')).toBeTruthy();
  });

  it('writes the hold line from the plan: saves, sends, posts', () => {
    expect(cardCopy('create_event', of('create_event').proposal).hold(8)).toBe('Not saved yet. Saves in 8 seconds, then 6 people are told.');
    expect(cardCopy('add_blocked_time', of('add_blocked_time').proposal).hold(3)).toBe('Not saved yet. Saves in 3 seconds.');
    expect(cardCopy('send_event_reminder', of('send_event_reminder').proposal).hold(1)).toBe('Not sent yet. Sends in 1 second to 5 people.');
    expect(cardCopy('create_event', of('create_event (quiet)').proposal).reach).toBe('visible');
    expect(cardCopy('create_focus_area', of('create_focus_area').proposal).badge).toBe('Proposed');
  });
});

describe('a plan the server built is drawn as the plan says, and an older card says what it lacks', () => {
  const of = (id: string) => CASES.find((c) => c.id === id)!;

  it('names every recipient from the plan, anyone it will not reach, and the notification word for word', () => {
    const c = of('create_event');
    const { container } = draw(c);
    // Before anything is opened: when, where, who, and that they are told.
    expect([...container.querySelectorAll('.ch-akc-panel dt')].map((d) => d.textContent)).toEqual(['When', 'Where', 'Who', 'Tells them']);
    const key = screen.getByRole('button', { name: 'Details · 1 assumed' });
    expect(key.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/After the 8 seconds:/)).toBeNull();
    expect(screen.queryByText(/The email is the same invitation/)).toBeNull();
    expect(container.querySelector('.ch-akc-rows')).toBeNull();
    fireEvent.click(key);
    expect(key.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.ch-akc-told')!.textContent).toBe('6 players get a push, a notice in the app and an email.');
    expect(container.querySelector('.ch-akc-notice')!.textContent).toBe('You’re invited: Short-game practiceThu, Nov 12, 3:00 PM at Short-game area, Ridgeline GC. Tap to reply.');
    expect(container.querySelector('.ch-akc-nowords')).toBeNull();
    // The same notice as the bell row words it.
    fireEvent.click(screen.getByRole('radio', { name: 'In the app' }));
    expect(container.querySelector('.ch-akc-notice')!.textContent).toContain('New event: Short-game practice');
    // Under the rule: who is told, then only what cannot be taken back. The rest waits behind Details, which says what was assumed.
    expect([...container.querySelectorAll('.ch-akc-foot > p')].map((x) => x.textContent)).toEqual(['6 players get a push, a notice in the app and an email.', 'An invitation that has gone out stays sent.']);
    // "Replies: Asked for" is said in the event's own quiet line.
    expect(container.querySelector('.ch-akc-thing > .ch-akc-meta')!.textContent).toBe('Practice · Replies asked');
    const more = container.querySelector('.ch-akc-more')!.textContent!;
    expect(more).toContain('After the 8 seconds: Change or cancel it on the Calendar.');
    expect(more).not.toContain('stays sent');
    expect(more).toContain('The email is the same invitation');
    expect(more).toContain('Length2.5 hoursAssumed. The usual practice.');
    expect(container.querySelector('.ch-akc-more .ch-akc-rows')!.textContent).not.toContain('Replies');
    fireEvent.click(key);
    expect(container.querySelector('.ch-akc-more')).toBeNull();
  });

  it('keeps under the rule only who is told and what cannot be taken back, on every card that waits', () => {
    for (const c of CASES) {
      for (const density of ['full', 'compact'] as const) {
        const { container, unmount } = draw(c, 'proposed', density);
        const foot = container.querySelector('.ch-akc-foot')!;
        expect([...foot.children].map((x) => x.className), `${c.id} ${density}`).toEqual(['ch-akc-told', ...(foot.querySelector('.ch-akc-final') ? ['ch-akc-final'] : []), ...(foot.querySelector('.ch-akc-keys') ? ['ch-akc-keys'] : [])]);
        // A fact shown as a row before the coach asks for details is one still to give.
        for (const row of container.querySelectorAll('.ch-akc-row')) expect(row.hasAttribute('data-missing'), `${c.id}: ${row.textContent}`).toBe(true);
        // What a coach must see is never behind the key: who it will not reach, and that there is no Undo.
        for (const n of c.proposal.not_reached ?? []) expect(container.textContent, c.id).toContain(`Will not get it: ${n.name}`);
        if (c.proposal.undo?.window === false) expect(container.textContent, c.id).toContain('There is no Undo.');
        unmount();
      }
    }
  });

  it('reads the plan’s afterwards line as what is final, kept in view, and the way back, behind Details', () => {
    expect(undoParts('Change or cancel it on the Calendar. An invitation that has gone out stays sent.')).toEqual({ back: 'Change or cancel it on the Calendar.', final: 'An invitation that has gone out stays sent.' });
    expect(undoParts('Delete the message in the thread. People who have read it have read it.')).toEqual({ back: 'Delete the message in the thread.', final: 'People who have read it have read it.' });
    expect(undoParts('It stays in every player’s Announcements. It cannot be recalled from the chat.')).toEqual({ back: '', final: 'It stays in every player’s Announcements. It cannot be recalled from the chat.' });
    expect(undoParts('Each practice is its own event on the Calendar: change or cancel them there.')).toEqual({ back: 'Each practice is its own event on the Calendar: change or cancel them there.', final: '' });
    expect(undoParts('Mark it completed from the chat or on Jonah’s page.')).toEqual({ back: 'Mark it completed from the chat or on Jonah’s page.', final: '' });
    expect(undoParts('A locked lineup cannot be unlocked.')).toEqual({ back: '', final: 'A locked lineup cannot be unlocked.' });
    expect(undoParts('It is not reopened from the chat; the CoachHelm board shows it as handled.').back).toBe('');
    // A sentence it cannot place stays in view: a new line from the engine is never hidden by a guess.
    expect(undoParts('Players keep the copy they downloaded.')).toEqual({ back: '', final: 'Players keep the copy they downloaded.' });
    expect(undoParts(undefined)).toEqual({ back: '', final: '' });
    // Every sentence of every plan the gallery has lands on one side, none is lost.
    for (const c of CASES) {
      const after = c.proposal.undo?.after;
      if (!after) continue;
      const { back, final } = undoParts(after);
      expect((back + final).replace(/\s/g, '').length, c.id).toBe(after.replace(/\s/g, '').length);
    }
  });

  it('shows the focus card as the sheet has it: one quiet line under the rule', () => {
    const { container } = draw(of('create_focus_area'));
    expect(container.querySelectorAll('.ch-akc-foot > p').length).toBe(1);
    // Where it stands waits behind Details with how it is changed afterwards.
    expect(screen.queryByText(/accepts before the window starts/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    const more = container.querySelector('.ch-akc-more')!.textContent!;
    expect(more).toContain('StatusProposed: Jonah Okafor accepts before the window starts');
    expect(more).toContain('After the 8 seconds: Mark it completed from the chat or on Jonah’s page.');
  });

  it('keeps the honest line on the older card of the same task', () => {
    const { container } = draw(of('create_event (older)'));
    expect(container.querySelector('.ch-akc-notice')).toBeNull();
    expect(screen.getByText('The exact wording is not shown here.')).toBeTruthy();
    expect(screen.queryByText(/After the 8 seconds:/)).toBeNull();
    expect(container.querySelector('.ch-akc-final')).toBeNull();
  });

  it('shows each person their own words when a plan gives them', () => {
    const { container } = draw(of('publish_practice_plan'));
    fireEvent.click(screen.getByRole('button', { name: /^Details/ }));
    expect(container.querySelector('.ch-akc-told')!.textContent).toBe('8 players and 2 coaches get a push and a notice in the app.');
    expect(container.querySelector('.ch-akc-notice')!.textContent).toContain('You start at Station 1, putting green.');
    fireEvent.change(screen.getByLabelText('Whose words'), { target: { value: 'p-jonah-okafor' } });
    expect(container.querySelector('.ch-akc-notice')!.textContent).toContain('You start at Station 2, bunkers.');
    expect(screen.getByText('Thursday short game is published. Thu, Nov 12 · 3:00 to 5:30 PM. Open the plan in the app.')).toBeTruthy();
  });

  it('shows how a thing stands now and after, for a task that changes something that exists', () => {
    const { container } = draw(of('update_event'));
    const diff = container.querySelector('.ch-akc-diff')!;
    expect(diff.querySelector('.is-now')!.textContent).toContain('Thu, Nov 12, 3:00 PM');
    expect(diff.querySelector('.is-after')!.textContent).toContain('Fri, Nov 13, 3:30 PM');
    expect(screen.getByText(/Only this date changes\./)).toBeTruthy();
    expect(container.textContent).toContain('Will not get it: Owen Park (no account yet)');
  });

  it('draws where a player stands on a goal, a round by its course, a thread by its people, a lineup by what it replaces', () => {
    expect(draw(of('create_goal')).container.querySelector('.ch-akc-goal__now')!.textContent).toBe('-0.1');
    cleanup();
    const round = draw(of('add_round_note')).container.querySelector('.ch-akc-thing')!;
    expect(round.querySelector('.ch-akc-thing__t')!.textContent).toBe('Ridgeline GC');
    expect(round.querySelector('.ch-akc-meta')!.textContent).toBe('Sun, Nov 8 · 74');
    cleanup();
    expect(draw(of('send_message')).container.textContent).not.toContain('does not list who');
    cleanup();
    const lineup = draw(of('set_lineup')).container.textContent!;
    expect(lineup).toContain('Sandhills Invitational');
    expect(lineup).toContain('In: Priya Natarajan.');
    expect(lineup).toContain('Out: Owen Park.');
    expect(lineup).toContain('Won the qualifier’s last round by two.');
  });

  it('names who a send missed, from the receipt', () => {
    draw(of('send_event_reminder'), 'partial');
    expect(screen.getByText(/Sam Whitfield \(notifications turned off\)/)).toBeTruthy();
  });

  it('takes its reach from the plan before the catalogue', () => {
    expect(cardCopy('record_attendance', of('record_attendance').proposal).mark).toBe('Coaches only');
    expect(cardCopy('create_trip', of('create_trip').proposal).reach).toBe('visible');
    expect(cardCopy('cancel_event', of('cancel_event').proposal).dismiss).toBe('Keep the event');
    expect(isOutOfDate(of('update_event').cap.failed)).toBe(true);
  });
});

describe('edit mode: only what the plan declares, each in the app’s own control', () => {
  const of = (id: string) => CASES.find((c) => c.id === id)!;
  const edit = (c: (typeof CASES)[number], extra: Partial<Parameters<typeof CardBody>[0]> = {}, proposal = c.proposal) => {
    const onEdit = vi.fn();
    const onEditOpen = vi.fn();
    const view = render(<CardBody tool={c.cap.tool} proposal={proposal} receipt={null} phase="proposed" density="full" roster={c.roster} onEdit={onEdit} onEditOpen={onEditOpen} {...extra} />);
    return { ...view, onEdit, onEditOpen };
  };

  it('offers Edit only where the plan declares fields, only while the card waits, and only when the shell can send it', () => {
    edit(of('create_task'));
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    // The key alone: no sentence beside it, in view or behind Details. Its form shows what can be changed.
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.queryByText(/You can change/)).toBeNull();
    cleanup();
    edit(of('lock_lineup'));
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    cleanup();
    edit(of('create_task'), { phase: 'held' });
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    cleanup();
    draw(of('create_task'));
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('sends only the fields that changed, and tells the shell the form is open', () => {
    const { onEdit, onEditOpen } = edit(of('create_task'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEditOpen).toHaveBeenLastCalledWith(true);
    const send = screen.getByRole('button', { name: 'Update the card' });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByDisplayValue('Post your Ridgeline practice round hole by hole'), { target: { value: 'Post your Ridgeline round tonight' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sam Whitfield' }));
    fireEvent.click(screen.getByRole('button', { name: 'Update the card' }));
    expect(onEdit).toHaveBeenCalledWith({ title: 'Post your Ridgeline round tonight', assign_to_player_ids: ['p-eli-brandt', 'p-jonah-okafor', 'p-priya-natarajan', 'p-theo-marchetti', 'p-sam-whitfield'] });
  });

  it('will not send a required field emptied, and says which', () => {
    const { onEdit } = edit(of('create_task'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByDisplayValue('Post your Ridgeline practice round hole by hole'), { target: { value: '  ' } });
    expect(screen.getByText('Task cannot be empty.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update the card' }));
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('with every player unticked it says to choose one, and sends nothing', () => {
    const c = of('create_task');
    const fields = c.proposal.editable!.map((f) => (f.type === 'people' ? { ...f, min_items: 1 } : f));
    const { onEdit } = edit(c, {}, { ...c.proposal, editable: fields } as typeof c.proposal);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    for (const box of screen.getAllByRole('checkbox').filter((b) => (b as HTMLInputElement).checked)) fireEvent.click(box);
    expect(screen.getByText('Assigned to: choose at least one player.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update the card' }));
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('on a team with no players yet, the words can still be changed', () => {
    const c = of('create_task');
    const fields = c.proposal.editable!.map((f) => (f.type === 'people' ? { ...f, value: [], options: [], min_items: 1 } : f));
    const { onEdit } = edit(c, {}, { ...c.proposal, editable: fields } as typeof c.proposal);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByDisplayValue('Post your Ridgeline practice round hole by hole'), { target: { value: 'New words' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update the card' }));
    expect(onEdit).toHaveBeenCalledWith({ title: 'New words' });
  });

  it('holds still while the server re-plans, keeps what was typed when it refuses, and closes when the new card arrives', () => {
    const c = of('send_message');
    const { rerender } = edit(c);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByDisplayValue(/Navy polos Friday/), { target: { value: 'White polos both days.' } });
    const again = (extra: object, proposal = c.proposal) => rerender(<CardBody tool={c.cap.tool} proposal={proposal} receipt={null} phase="proposed" density="full" roster={c.roster} onEdit={() => undefined} {...extra} />);
    again({ editing: true });
    expect(screen.getByRole('button', { name: 'Updating the card…' }).getAttribute('aria-busy')).toBe('true');
    expect((screen.getByDisplayValue('White polos both days.') as HTMLTextAreaElement).disabled).toBe(true);
    // Refused: the same card comes back, and so do the coach's words.
    again({ editError: 'Message: Too long.' }, { ...c.proposal });
    expect(screen.getByRole('alert').textContent).toBe('Message: Too long. The card has not changed.');
    expect(screen.getByDisplayValue('White polos both days.')).toBeTruthy();
    // Accepted: the re-planned card is a new version, so the form is gone and Edit is offered again.
    again({}, { ...c.proposal, revision: 1 } as typeof c.proposal);
    expect(screen.queryByRole('form')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  describe('the coach’s place in the card', () => {
    const scrolled = vi.fn();
    const real = Element.prototype.scrollIntoView;
    beforeEach(() => {
      scrolled.mockClear();
      Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
        scrolled(this, arg);
      };
    });
    afterEach(() => {
      Element.prototype.scrollIntoView = real;
    });
    const key = () => screen.getByRole('button', { name: 'Edit' });
    const open = (c: (typeof CASES)[number]) => {
      const drawn = edit(c);
      key().focus();
      fireEvent.click(key());
      return drawn;
    };

    it('the form comes into view and takes the focus the Edit key gave up, itself and not a field (no keyboard over it)', () => {
      open(of('create_task'));
      const form = screen.getByRole('form', { name: 'Change this card' });
      expect(document.activeElement).toBe(form);
      expect(scrolled).toHaveBeenCalledWith(form, expect.objectContaining({ block: 'nearest' }));
    });

    it('closed by its own key, Edit has the focus back', () => {
      open(of('create_task'));
      const close = screen.getByRole('button', { name: 'Close' });
      close.focus();
      fireEvent.click(close);
      expect(screen.queryByRole('form')).toBeNull();
      expect(document.activeElement).toBe(key());
    });

    it('closed by the server’s re-planned card, Edit has the focus back; not when the coach has moved on', () => {
      const c = of('send_message');
      const planAgain = (rerender: ReturnType<typeof edit>['rerender']) => rerender(<CardBody tool={c.cap.tool} proposal={{ ...c.proposal, revision: 1 } as typeof c.proposal} receipt={null} phase="proposed" density="full" roster={c.roster} onEdit={() => undefined} />);
      planAgain(open(c).rerender);
      expect(document.activeElement).toBe(key());
      cleanup();
      const box = document.body.appendChild(document.createElement('textarea'));
      const second = open(c);
      box.focus();
      planAgain(second.rerender);
      expect(document.activeElement).toBe(box);
      box.remove();
    });

    it('a card that was never edited does not take the focus', () => {
      edit(of('create_task'));
      expect(document.activeElement).toBe(document.body);
      expect(scrolled).not.toHaveBeenCalled();
    });
  });

  it('gives each kind of field the app’s own control', () => {
    edit(of('create_event'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('switch', { name: 'Ask for replies' })).toBeTruthy();
    expect(screen.getAllByRole('checkbox').length).toBe(8);
    expect(document.querySelector('.ch-akc-edit input.ch-input')).toBeTruthy();
    cleanup();
    edit(of('create_team_announcement'));
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(document.querySelector('.ch-akc-edit textarea.ch-textarea')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Urgent' })).toBeTruthy();
    expect(screen.getByText(/of 2,000 characters/)).toBeTruthy();
  });
});

describe('copy: a coach’s words, never notation', () => {
  it('prints no sample as n=4 or N-4, no bare bracketed count, no ISO day and no tool name, in any card or form', () => {
    const bad = /\bn\s?=\s?\d|\bN-\d|^\(\d+\)$|\b\d{4}-\d{2}-\d{2}\b|\b(get|create|set|send|add|draft|record|publish|update|cancel|mark|dismiss|save|lock)_[a-z_]+\b/;
    for (const c of CASES) {
      for (const phase of ['proposed', 'saved'] as const) {
        const { container, unmount } = draw(c, phase);
        for (const el of container.querySelectorAll('p, b, span, small, dt, dd, li, figcaption, h4, legend, label')) {
          const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
          if (own) expect(own, `${c.id}: “${own}”`).not.toMatch(bad);
        }
        unmount();
      }
    }
  });
});

describe('the small forms', () => {
  it('draws a poll draft as a poll, with what it will not do', () => {
    render(<HandoffBody handoff={{ kind: 'poll', players: [], title: 'Poll for Travel squad', thread: 'Travel squad', draft: '', poll: { question: 'Which time?', options: ['7:10 AM', '12:40 PM'] } }} density="full" />);
    expect(screen.getByText('Nothing is posted until you press Send in Messages.')).toBeTruthy();
    expect(screen.getByText('Which time?')).toBeTruthy();
    expect(screen.getByText(/Names show on votes/)).toBeTruthy();
  });

  it('draws a link, a calculation and “not tracked” without a tool name or code', () => {
    const { container } = render(
      <>
        <AppLinkRow link={{ label: 'Open Roster requests', href: '/golf/dashboard/roster?tab=requests' }} />
        <WorkedOut computed={{ method: 'Averaged each player’s putts per round, then ranked them.', players: 14, reads: 14, rounds: 212 }} />
        <NotTracked part={{ what: 'club used off the tee', nearest: ['Fairways hit'] }} />
      </>,
    );
    expect(screen.getByRole('link', { name: 'Open Roster requests' }).getAttribute('href')).toBe('/golf/dashboard/roster?tab=requests');
    expect(computedSummary(14, 4)).toBe('14 reads · 1 calculation · 4s');
    expect(container.textContent).not.toMatch(/get_|code_execution|query_team_data|summarise_data/);
  });

  it('never shows a tool name on the work line', () => {
    for (const kind of WORK_KINDS) for (const w of kind.words) expect(w).not.toMatch(/[a-z]_[a-z]/);
  });

  it('reads the planners’ own strings', () => {
    expect(namesIn('Eli Brandt, Jonah Okafor and Priya Natarajan')).toEqual(['Eli Brandt', 'Jonah Okafor', 'Priya Natarajan']);
    expect(namesIn('Owen Park (no account yet)')).toEqual(['Owen Park']);
    expect(clockRange('15:00', '17:30')).toBe('3 to 5:30 PM');
    expect(clockRange('11:00', '13:00')).toBe('11 AM to 1 PM');
    expect(dayWords('2026-11-12')).toMatch(/Thu.*12.*Nov|Thu.*Nov.*12/);
    expect(dayWords('Fri, Nov 14')).toBe('Fri, Nov 14');
  });
});

describe('the tournament cards', () => {
  const caseOf = (id: string) => CASES.find((c) => c.id === id)!;

  it('puts what to check first right under who it is for, once, and never behind Details', () => {
    for (const id of ['create_tournament (bare)', 'update_tournament (clash)']) {
      const c = caseOf(id);
      const check = c.proposal.facts.find((f) => f.label === 'Check first')!.value;
      const { container, unmount } = draw(c);
      expect(container.querySelector('.ch-akc-who + .ch-akc-warn')?.textContent, id).toBe(check);
      expect(container.textContent!.split(check).length - 1, id).toBe(1);
      unmount();
    }
  });

  it('says every round’s start, and a one-day event’s day once', () => {
    const { container } = draw(caseOf('create_tournament'));
    expect([...container.querySelectorAll('.ch-akc-rounds li')].map((li) => li.textContent)).toEqual(['Round 1: Sat, Nov 14, 8:00 AM shotgun', 'Round 2: Sun, Nov 15, 8:00 AM shotgun', 'Round 3: Mon, Nov 16, no time yet']);
    expect(container.querySelector('.ch-akc-lineup ol')!.children).toHaveLength(5);
    cleanup();
    const one = draw(caseOf('create_tournament (bare)')).container;
    expect(one.querySelector('.ch-akc-rounds')).toBeNull();
    expect(one.querySelector('.ch-akc-thing')!.textContent!.split('Nov 21').length - 1).toBe(1);
  });

  it('says under its title only what the title leaves out, and what a cancellation does', () => {
    const change = draw(caseOf('update_tournament')).container;
    expect(change.querySelector('.ch-akc-subject')!.textContent).toBe('Sat, Nov 14 to Mon 16, 2026');
    cleanup();
    const cancel = draw(caseOf('cancel_tournament')).container;
    expect(cancel.querySelector('.ch-akc-subject')).toBeNull();
    expect(cancel.textContent).toContain('Nothing is deleted');
  });
});
