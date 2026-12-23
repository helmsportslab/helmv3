'use client';

import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CoachHelmConsentContext, type CoachHelmConsentGate } from '@/hooks/coachhelm/coachhelm-consent';
import { aiConsentPatch, type AiConsentStatus } from '@/lib/coachhelm/ai-consent';
import { createClient } from '@/lib/supabase/client';
import { haptic } from '../lib/haptics';
import { openInAppBrowser } from '../lib/in-app-browser';
import { chTrail } from '../lib/track';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/**
 * What CoachHelm sends Anthropic, by role. The chat: what its tools read (lib/coachhelm/v3/chat/registry.ts); a coach's
 * CoachHelm reads the team, a player's only that player's own data. The other model calls the same grant opens: a
 * player's round recap and review paragraph (`compose()`, which asks the player whose round it is), and the file readers
 * (a practice plan sample, a schedule photo). Change this with them, and raise `AI_CONSENT_VERSION` when a new kind of
 * data is added, so everyone is asked again. `__tests__/coachhelm-consent-covers.test.ts` reads the chat's code and fails
 * when it opens a table the coach's list has no word for.
 */
export const CONSENT_SENDS: Record<'coach' | 'player', readonly string[]> = {
  coach: [
    'Your questions and the conversation so far.',
    'Anything your team keeps in GolfHelm that a question needs, except emails, phone numbers and grades. That includes the roster, rounds, shots, scores, stats, goals, focus areas, qualifiers, tournaments, schedule, attendance, travel, practice plans, drills and tasks.',
    'Team messages, announcements, the names of your documents and recruiting notes, when a question needs them.',
    'CoachHelm’s own notes on your players, and facts you’ve asked it to remember.',
    'A practice plan or schedule photo you upload for it to read.',
  ],
  player: [
    'Your questions.',
    'Your own rounds, shots, stats, goals, schedule, event replies and CoachHelm notes.',
    'A completed round’s course and scores, your season figures and first name, to write its recap and review.',
    'A schedule photo you upload for it to read.',
  ],
};

/** When it is sent, and what Not now leaves, by role (a player's grant also covers their round recaps). */
const CONSENT_WHEN: Record<'coach' | 'player', string> = {
  coach:
    'It is sent only when you ask CoachHelm something or upload a file for it to read, and nothing is sent until you allow it. A player who says no is left out: their rounds, stats and direct messages aren’t sent. Not now keeps CoachHelm from sending anything; the rest of GolfHelm works as before. You can change this any time in Settings, under Account.',
  // Security review of #2988 (HIGH): the player is told plainly what their Not now covers. Nick's pick (22 Dec 2026): it
  // leaves their rounds, stats and direct messages out of the coach's CoachHelm (`readPlayersWhoDeclinedAi`). Events, practice,
  // lineups and qualifiers still name everyone.
  player:
    'Your own questions, uploads and round recaps are sent only if you allow it: when you ask CoachHelm something or upload a file for it to read, and when one of your rounds is opened, to write its recap. Not now keeps those from being sent: your rounds get a standard recap, and the rest of GolfHelm works as before. Not now also keeps your rounds, stats and direct messages out of your coach’s CoachHelm. It can still read the rest of the team’s data, like events, practice and qualifiers. You can change your choice any time in Settings, under Account.',
};

/**
 * The consent sheet (App Store 5.1.2(i)): names Anthropic, says what is sent and why, links the privacy policy, and
 * offers Not now and Allow. Nothing is sent to Anthropic before Allow. The preview draws it open.
 */
export function CoachHelmConsentSheet({ open, viewer, saving, failed, onAllow, onNotNow }: { open: boolean; viewer: 'coach' | 'player'; saving: boolean; failed: boolean; onAllow: () => void; onNotNow: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onNotNow}
      busy={saving}
      width={460}
      icon={ShieldCheck}
      className="ch-consent"
      title="Allow CoachHelm to use Anthropic?"
      footer={
        <>
          <Button data-ctl="CTL-P001-084" variant="ghost" disabled={saving} onClick={onNotNow}>
            Not now
          </Button>
          <Button data-ctl="CTL-P001-085" variant="primary" busy={saving} onClick={onAllow}>
            Allow
          </Button>
        </>
      }
    >
      {/* The intro lives in the body, not the Modal's head (`description`): at the largest text size the head cannot
          scroll its whole height, and the intro was cut mid-line (WebKit check, reading scale 2.353). Only the title stays
          in the head; everything long scrolls here. */}
      <p className="ch-consent__intro">
        CoachHelm’s answers are written by Claude, an AI model made by Anthropic. To answer you, CoachHelm sends Anthropic:
      </p>
      <ul className="ch-consent__list">
        {CONSENT_SENDS[viewer].map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="ch-consent__note">It may pass through Vercel, which hosts GolfHelm, on its way to Anthropic.</p>
      <p className="ch-consent__note">{CONSENT_WHEN[viewer]}</p>
      <p className="ch-consent__note">
        <a data-ctl="CTL-P001-086" className="ch-consent__link" href="/privacy#ai" target="_blank" rel="noreferrer" onClick={openInAppBrowser}>
          Read the privacy policy
        </a>
      </p>
      {failed && (
        <p className="ch-consent__error" role="alert">
          Your choice wasn’t saved. Try again.
        </p>
      )}
    </Modal>
  );
}

/**
 * Save the choice to the person's own account (`user_metadata`, lib/coachhelm/ai-consent.ts). False when it did not save. The signed pass
 * is then renewed, because a page reads the choice from it: a renewal that fails loses nothing, the pass renews itself within the hour.
 */
export async function saveChoice(status: AiConsentStatus): Promise<boolean> {
  try {
    const { auth } = createClient();
    const { error } = await auth.updateUser({ data: aiConsentPatch(status) });
    if (!error) void auth.refreshSession().catch(() => undefined);
    return !error;
  } catch {
    return false;
  }
}

/**
 * The consent gate for every CoachHelm chat in the shell (Ask, quick chat, the practice helper, the player's Ask): they
 * all send through `useCoachHelmChat`, which asks `ensure()` first. The sheet opens only when someone who has not allowed
 * it sends something, never on its own. `initial` is the stored choice as the dashboard layout read it.
 */
export function CoachHelmConsentProvider({ initial, viewer, children, save = saveChoice }: { initial: AiConsentStatus | null; viewer: 'coach' | 'player'; children: ReactNode; save?: (status: AiConsentStatus) => Promise<boolean> }) {
  const [status, setStatusState] = useState<AiConsentStatus | null>(initial);
  const current = useRef<AiConsentStatus | null>(initial);
  const setStatus = useCallback((next: AiConsentStatus | null) => {
    current.current = next;
    setStatusState(next);
  }, []);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [failed, setFailed] = useState(false);
  // Every send waiting on the sheet's answer (two surfaces can ask at once): all get the same answer.
  const waiting = useRef<Array<(ok: boolean) => void>>([]);
  const answer = useCallback((ok: boolean) => {
    const resolvers = waiting.current;
    waiting.current = [];
    for (const resolve of resolvers) resolve(ok);
  }, []);
  // A shell that goes away (sign out) leaves no send waiting forever.
  useEffect(() => () => answer(false), [answer]);

  const ensure = useCallback((): Promise<boolean> => {
    if (current.current === 'granted') return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      waiting.current.push(resolve);
      setFailed(false);
      setOpen((was) => {
        if (!was) chTrail('coachhelm consent shown');
        return true;
      });
    });
  }, []);

  const allow = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setFailed(false);
    const ok = await save('granted');
    savingRef.current = false;
    setSaving(false);
    if (!ok) {
      // Not a grant until it is stored: the server would refuse the send anyway.
      haptic('error');
      setFailed(true);
      return;
    }
    chTrail('coachhelm consent allow');
    haptic('success');
    setStatus('granted');
    setOpen(false);
    answer(true);
  }, [answer, save, setStatus]);

  const notNow = useCallback(() => {
    if (savingRef.current) return;
    chTrail('coachhelm consent not now');
    setOpen(false);
    answer(false);
    // Kept as the person's answer. A save that fails changes nothing: there was no grant to take back.
    if (current.current !== 'declined') {
      setStatus('declined');
      void save('declined');
    }
  }, [answer, save, setStatus]);

  const gate = useMemo<CoachHelmConsentGate>(
    () => ({
      status,
      ensure,
      viewer,
      forget: () => {
        if (current.current === 'granted') setStatus(null);
      },
      review: () => {
        setFailed(false);
        setOpen(true);
      },
      withdraw: async () => {
        const ok = await save('declined');
        if (ok) {
          chTrail('coachhelm consent withdrawn');
          setStatus('declined');
        }
        return ok;
      },
    }),
    [ensure, save, setStatus, status, viewer],
  );

  return (
    <CoachHelmConsentContext.Provider value={gate}>
      {children}
      <CoachHelmConsentSheet open={open} viewer={viewer} saving={saving} failed={failed} onAllow={() => void allow()} onNotNow={notNow} />
    </CoachHelmConsentContext.Provider>
  );
}
