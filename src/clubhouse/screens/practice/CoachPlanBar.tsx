'use client';

import { ChevronDown, Pencil, Printer } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { copyPlanBody } from '@/app/golf/actions/practice-plans';
import { postPracticePlanToChat } from '@/app/golf/actions/coachhelm-practice-plans';
import { discardPracticePlanEdits, takeDownPracticePlan } from '@/app/golf/actions/practice-publish';
import { Avatar } from '../../ui/Avatar';
import { Badge, type BadgeTone } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Menu } from '../../ui/Menu';
import { Modal } from '../../ui/Modal';
import { Switch } from '../../ui/Switch';
import { useToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { useChPhone } from '../../lib/use-phone';
import { RainSwitch } from './RainSwitch';
import { SaveTemplateSheet } from './SaveTemplateSheet';
import { useOpenKey } from './use-open-key';
import { ScheduledLine } from './ScheduledPublish';

export interface ChPlanStatus {
  planId: string;
  /** The plan's team, for Save as template. Without it the key isn't drawn. */
  teamId?: string;
  title: string;
  version: number;
  status: 'draft' | 'published';
  edited: boolean;
  /** The plan has a rain layout and the practice isn't over: which one is on (PRAC-C12). */
  rain?: 'main' | 'rain';
  /** `waiting`: who is on the team and hasn't opened it. */
  seen: { names: string[]; waiting?: string[]; of: number } | null;
  /** RULES R19: "Published by Coach Lin, Tue, Dec 1, 4:12 PM" (or "Published Tue, …" when the publisher can't be read). */
  publishedLine?: string | null;
  /** A scheduled publish (RULES F6): when, and the team's zone to say it in. */
  schedule?: { at: string; zone: string } | null;
  /** The coach called the practice off: players can't open its plan, whatever its own state (PRAC-C10). */
  cancelled?: boolean;
}

function SeenNames({ title, names }: { title: string; names: readonly string[] }) {
  return (
    <section className="ch-prw-seen">
      <h3>
        {title} <span className="ch-num">{names.length}</span>
      </h3>
      <ul className="ch-prc-seenlist">
        {names.map((n) => (
          <li key={n}>
            <Avatar name={n} size="xs" />
            <span>{n}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The coach's line on the plan page (N-00 4.11, 4.15): what state the plan is in, said in words, with who has seen it, then Edit, Print and, once
 * published, Share with Take down. `after` is what the page draws under the status (Run, in its window).
 */
export function CoachPlanBar({ status, after = null, beside = null }: { status: ChPlanStatus; after?: ReactNode; beside?: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const phone = useChPhone();
  const [seenOpen, setSeenOpen] = useState(false);
  const [downOpen, setDownOpen] = useState(false);
  const [tell, setTell] = useState(true);
  const [busy, setBusy] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const templateKey = useOpenKey(templateOpen);
  const base = `/golf/dashboard/practice/plan/${status.planId}`;
  // A called-off practice's plan is with nobody, so nothing here publishes, shares or counts who saw it.
  const cancelled = !!status.cancelled;
  const published = status.status === 'published' && !cancelled;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${base}`);
      toast({ title: 'Link copied. Only your team can open it.' });
    } catch {
      // Clipboard refused (permission, insecure context): a browser limit, not a failure to report. The toast says so.
      toast({ tone: 'error', title: 'Couldn’t copy the link' });
    }
  };
  const toChat = async () => {
    const r = await postPracticePlanToChat({ planId: status.planId }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.plan', action: 'practice.postToChat', severity: 'high' });
      return { success: false as const, error: 'Couldn’t post to team chat.' };
    });
    if (!r.success) {
      haptic('error');
      return toast({ tone: 'error', title: r.error ?? 'Couldn’t post to team chat.' });
    }
    haptic('success');
    toast({ title: 'Posted in team chat' });
  };
  const takeDown = async () => {
    setBusy(true);
    const r = await takeDownPracticePlan({ planId: status.planId, expectedVersion: status.version, notify: tell, title: status.title }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.plan', action: 'practice.takeDown', severity: 'high' });
      return { success: false as const, error: 'Couldn’t take the plan down. Players can still see it.' };
    });
    setBusy(false);
    setDownOpen(false);
    if (!r.success) {
      haptic('error');
      return toast({ tone: 'error', title: r.error ?? 'Couldn’t take the plan down. Players can still see it.' });
    }
    // A confirmed destructive write: its one haptic is the warning as it lands (Article XX), so the key plays none.
    haptic('warning');
    router.refresh();
  };
  // RULES R13: edits after publishing are a draft on top of the live plan, and Discard edits sets the draft back to it.
  const discard = async () => {
    setBusy(true);
    const r = await discardPracticePlanEdits({ planId: status.planId, expectedVersion: status.version }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.plan', action: 'practice.discardEdits', severity: 'high' });
      return { success: false as const, error: 'Couldn’t discard your edits. The plan is as it was.' };
    });
    setBusy(false);
    setDiscardOpen(false);
    if (!r.success) {
      haptic('error');
      return toast({ tone: 'error', title: r.error ?? 'Couldn’t discard your edits. The plan is as it was.' });
    }
    haptic('warning');
    // A drill changed in the library since the publish: the draft is set back but nothing is republished, and the note says so.
    toast({ title: r.note ?? 'Edits discarded. The plan is what players have.' });
    router.refresh();
  };
  // Four states that must never be mistaken for each other: who can see the plan, and whether what they see is what the coach has now.
  const state: { key: 'draft' | 'edited' | 'live' | 'cancelled'; word: string; tone: BadgeTone; line: string } = cancelled
    ? { key: 'cancelled', word: 'Practice cancelled', tone: 'neutral', line: 'Players can’t open this plan. You can use it for another practice.' }
    : !published
    ? { key: 'draft', word: 'Draft', tone: 'neutral', line: 'Only coaches can see this. Players get it when you publish.' }
    : status.edited
      ? { key: 'edited', word: 'Edits not published', tone: 'warning', line: 'Players still have the plan as you last published it.' }
      : { key: 'live', word: 'Published', tone: 'positive', line: 'Players have this plan.' };
  // Who published it, and when (R19): under the word, on every published state. A draft has no such line.
  const by = published ? (status.publishedLine ?? null) : null;
  // Seen by belongs to the status, so it reads on the status line: "Published · Seen by 6 of 9".
  const said = (
    <div className="ch-prc-planbar__s">
      <div className="ch-prc-planbar__w">
        <Badge tone={state.tone} dot>
          {state.word}
        </Badge>
        {status.seen && !cancelled && (
          <Button data-ctl="CTL-P017-002" variant="ghost" size="sm" className="ch-num" onClick={() => setSeenOpen(true)}>
            Seen by {status.seen.names.length} of {status.seen.of}
          </Button>
        )}
      </div>
      {/* A published plan's line is who sent it; the sentence that repeats "Published" is still read aloud. */}
      <p className={state.key === 'live' ? 'ch-sr-only' : undefined}>{state.line}</p>
      {status.rain && !cancelled && (status.edited && published ? <p>Publish or discard your edits to use the {status.rain === 'rain' ? 'dry' : 'rain'} plan.</p> : status.rain === 'rain' && <p data-ch="rain-on">The rain plan is on.</p>)}
      {status.schedule && <ScheduledLine planId={status.planId} at={status.schedule.at} zone={status.schedule.zone} />}
      {by && (
        <p className="ch-prc-planbar__by ch-num" data-ch="published-by">
          {by}
        </p>
      )}
      {published && beside}
    </div>
  );
  // One primary action a state (R9 and R11 live in the builder's review, so the plan page never publishes on its own): a draft and
  // unpublished edits go to Review and publish; a published plan with nothing pending has no primary, only Edit and Share.
  const review = `${base}/edit?step=review`;
  const keys = (
    <div className="ch-prc-planbar__a">
      {cancelled && (
        <Button data-ctl="CTL-P017-266" variant="primary" href={`/golf/dashboard/practice?new=1&copy=${status.planId}`}>
          Use for another practice
        </Button>
      )}
      {(state.key === 'draft' || state.key === 'edited') && (
        <Button data-ctl="CTL-P017-144" variant="primary" href={review}>
          {state.key === 'edited' ? 'Publish edits' : 'Review and publish'}
        </Button>
      )}
      {!cancelled && (
        <Button data-ctl="CTL-P017-003" variant="secondary" leftIcon={Pencil} href={`${base}/edit`}>
          Edit
        </Button>
      )}
      {status.rain && !cancelled && <RainSwitch rain={{ planId: status.planId, version: status.version, active: status.rain, published, edited: status.edited }} />}
      {state.key === 'edited' && (
        <Button data-ctl="CTL-P017-103" variant="ghost" className="ch-prc-danger" onClick={() => setDiscardOpen(true)}>
          Discard edits
        </Button>
      )}
      {/* Print is its own key: here on a Mac, in the top bar on a phone. A draft has nobody to share with, so it has no Share. */}
      {!phone && (
        <Button data-ctl="CTL-P017-004" leftIcon={Printer} href={`/golf/dashboard/practice/print/${status.planId}`}>
          Print
        </Button>
      )}
      {status.teamId && (
        <Button data-ctl="CTL-P017-268" variant="ghost" onClick={() => setTemplateOpen(true)}>
          Save as template
        </Button>
      )}
      {published && (
        <Menu
          label="Share"
          trigger={(p) => (
            <Button data-ctl="CTL-P017-005" variant="secondary" rightIcon={ChevronDown} menu={p}>
              Share
            </Button>
          )}
          items={[
            { label: 'Send to team chat', onSelect: () => void toChat() },
            { label: 'Copy link', onSelect: () => void copyLink() },
            { label: 'Take down', danger: true, onSelect: () => setDownOpen(true) },
          ]}
        />
      )}
    </div>
  );
  // On a Mac the keys end the status line and Run follows. On a phone Run comes first, under the status, and the keys after it:
  // during practice the coach needs Now before Edit and Share.
  return (
    <>
      <section className="ch-prc-planbar" data-state={state.key} aria-label="Plan status">
        {said}
        {!phone && keys}
      </section>
      {after}
      {phone && keys}
      {status.teamId && (
        <SaveTemplateSheet
          key={`template:${templateKey}`}
          open={templateOpen}
          onClose={() => setTemplateOpen(false)}
          teamId={status.teamId}
          name={status.title}
          plan={async () => {
            const read = await copyPlanBody({ planId: status.planId });
            return read.success ? read.body : null;
          }}
        />
      )}
      <Modal open={seenOpen} onClose={() => setSeenOpen(false)} title="Seen by" width={420} detent={0.62}>
        {/* Who hasn't opened it leads, because that is who the coach follows up with. */}
        {!!status.seen?.waiting?.length && <SeenNames title="Not yet" names={status.seen.waiting} />}
        {!!status.seen?.names.length && <SeenNames title={status.seen.waiting?.length ? 'Seen' : 'Everyone has seen it'} names={status.seen.names} />}
      </Modal>
      <Modal
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Discard your edits?"
        description="The plan goes back to what players have. Nobody is told."
        width={420}
        footer={
          <>
            <Button data-ctl="CTL-P017-104" variant="ghost" onClick={() => setDiscardOpen(false)}>
              Keep editing
            </Button>
            <Button data-ctl="CTL-P017-105" variant="danger" busy={busy} onClick={() => void discard()}>
              Discard edits
            </Button>
          </>
        }
      />
      <Modal
        open={downOpen}
        onClose={() => setDownOpen(false)}
        title="Take this plan down?"
        description="Players can’t open it any more. It stays here as a draft."
        width={420}
        footer={
          <>
            <Button data-ctl="CTL-P017-006" variant="ghost" onClick={() => setDownOpen(false)}>
              Keep it up
            </Button>
            <Button data-ctl="CTL-P017-007" variant="danger" busy={busy} onClick={() => void takeDown()}>
              Take down
            </Button>
          </>
        }
      >
        <Switch label="Tell players" checked={tell} onChange={setTell} />
      </Modal>
    </>
  );
}
