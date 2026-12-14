'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Field } from '../ui/Field';
import { FormSheet } from '../ui/FormSheet';
import { useToast } from '../ui/Toast';
import { haptic } from '../lib/haptics';
import { pageForPath } from '../lib/signal-page';
import { routeForPath } from '../lib/signal-route';
import { readSignalPlatform } from '../lib/signal';
import { SUGGESTION_COUNT_FROM, SUGGESTION_MAX, type SuggestionResult } from '../lib/suggestion';
import { sendSuggestion } from '../data/suggestion';
import type { ChRole } from './nav';
import { CH_SUGGEST_EVENT } from './suggestion-open';
import { backToAccount } from './ReportProblem';
import { Textarea } from '../ui/Input';

type Phase = 'idle' | 'sending' | 'failed' | 'offline' | 'limited';

function offline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

const FAILED = {
  failed: 'Your suggestion didn’t send. Your words are kept here, so you can try again.',
  offline: 'You’re offline. Reconnect, then try again. Your words are kept here.',
  limited: 'You’ve sent a few in the last hour. Try again later. Your words are kept here.',
} as const;

/**
 * Send a suggestion (CH-1913, CH-1006): one sheet for the whole shell, mounted once by ClubhouseFrame and opened by
 * `openSendSuggestion()` from the desk's account menu, the phone's account sheet and the command palette. One field,
 * What would make Clubhouse better?, and a line saying it goes to the Helm team with your name and team.
 *
 * Send stays off while the field is empty. Sending holds the sheet; sent, it closes with a toast; refused, unanswered or
 * offline, it stays open with the words kept, says why, and Send becomes Try again. Cancel with words in the field asks
 * first (FormSheet's discard question). Who sent it is the server's to read (data/suggestion.ts): this sends only the
 * words and where the person was.
 */
export function SendSuggestionHost({ role, pathname, search }: { role: ChRole; pathname: string; search: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  // Where the person was when they opened it: a send names that screen, even if a late navigation moves the shell.
  const place = useRef({ role, pathname, search });
  const live = useRef({ role, pathname, search });
  live.current = { role, pathname, search };

  useEffect(() => {
    const onOpen = () => {
      place.current = live.current;
      setPhase((p) => (p === 'sending' ? p : 'idle'));
      setOpen(true);
    };
    window.addEventListener(CH_SUGGEST_EVENT, onOpen);
    return () => window.removeEventListener(CH_SUGGEST_EVENT, onOpen);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setText('');
    setPhase('idle');
  }, []);

  const send = async () => {
    if (phase === 'sending' || !text.trim()) return;
    if (offline()) {
      haptic('warning');
      setPhase('offline');
      return;
    }
    setPhase('sending');
    const { role: r, pathname: p, search: s } = place.current;
    let result: SuggestionResult;
    try {
      result = await sendSuggestion({ text, page: pageForPath(p, s, r), route: routeForPath(p, s), platform: readSignalPlatform() });
    } catch {
      // The request itself failed (the network, a new deploy): the same as a refusal.
      result = { ok: false, reason: 'unavailable' };
    }
    if (result.ok) {
      haptic('success');
      close();
      toast({ title: 'Thanks, the team will read it', code: 'CH-1913' });
      return;
    }
    haptic('error');
    setPhase(result.reason === 'rate-limited' ? 'limited' : offline() ? 'offline' : 'failed');
  };

  const sending = phase === 'sending';
  const failed = phase === 'failed' || phase === 'offline' || phase === 'limited';
  const empty = !text.trim();
  const nearLimit = text.length >= SUGGESTION_COUNT_FROM;
  return (
    <FormSheet
      open={open}
      onClose={close}
      code={failed ? 'CH-1006' : 'CH-1913'}
      title="Send a suggestion"
      actionLabel={sending ? 'Sending…' : failed ? 'Try again' : 'Send'}
      actionDisabled={empty}
      busy={sending}
      dirty={!empty}
      onAction={() => void send()}
      fallbackFocus={backToAccount}
    >
      <div className="ch-suggest">
        <Field
          label="What would make Clubhouse better?"
          help="It goes to the Helm team with your name and team, so they can follow up."
          error={failed ? FAILED[phase] : null}
          count={nearLimit ? text.length : undefined}
          max={nearLimit ? SUGGESTION_MAX : undefined}
        >
          {(control) => (
            <Textarea
              kind="notes"
              {...control}
              className="ch-textarea ch-suggest__text"
              rows={5}
              maxLength={SUGGESTION_MAX}
              placeholder="A screen you wish existed, a step that takes too long, something you’d change"
              value={text}
              readOnly={sending}
              onChange={(e) => {
                setText(e.target.value);
                if (failed) setPhase('idle');
              }}
            />
          )}
        </Field>
      </div>
    </FormSheet>
  );
}
