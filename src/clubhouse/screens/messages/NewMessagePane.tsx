'use client';

import { Megaphone, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { chTrail } from '../../lib/track';
import { haptic } from '../../lib/haptics';
import { Avatar } from '../../ui/Avatar';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { tokenBeat, usePopIn } from './details-v2';
import { useChReducedMotion } from '../../lib/reduced-motion';
import type { ChMessagesApi } from './MessagesView';
import { personOf } from './person-of';
import { lastWrote } from './model';
import { FORMER_MEMBER } from '../../lib/person-fallback';
import { Input } from '../../ui/Input';

/**
 * Desktop New message, in the thread column (MSG-NEW-02): a glass bar, the To card, everyone on the team. A name makes a green token, then the
 * conversation opens (MSG-NEW-03). A group and an announcement keep today's dialog, reached from here.
 */
export function NewMessagePane({ api, onCancel, onDialog }: { api: ChMessagesApi; onCancel: () => void; onDialog: (mode: 'group' | 'announce') => void }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  const reduced = useChReducedMotion();
  const pop = usePopIn();
  const coach = api.viewer.role === 'coach';
  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const term = q.trim().toLowerCase();
  // Everyone, coaches first and then players by name: a person you already talk to opens that chat (messages-36: with a
  // chat open with every teammate the list said "No one to message yet."). As you type, the ones that no
  // longer match dim to .35 instead of leaving (MSG-702), so the list never re-lays out under the finger.
  const matches = (name: string) => !term || name.toLowerCase().includes(term);
  // App Store 1.2: someone the viewer blocked is not offered for a new conversation.
  const people = api.directory.filter((p) => !api.safety?.isBlocked(p.userId));
  const pick = (id: string) => {
    if (picked) return;
    haptic('select');
    setPicked(id);
    setQ('');
    window.setTimeout(() => {
      chTrail('messages start direct');
      void api.startDirect(id).then((ok) => {
        if (ok) onCancel();
        else setPicked(null);
      });
    }, tokenBeat(reduced));
  };
  return (
    <section className="ch-msv-newpane ch-msd-newpane" aria-labelledby="ch-msv-new-title">
      <header className="ch-msv-newpane__bar">
        <b id="ch-msv-new-title">New message</b>
        <button data-ctl="CTL-P007-010" type="button" onClick={onCancel}>
          Cancel
        </button>
      </header>
      <div className="ch-msv-newpane__in">
        <div className="ch-msv-tocard ch-msd-to">
          <span aria-hidden="true">To:</span>
          {picked && (
            <button data-ctl="CTL-P007-011" type="button" className="ch-msp-tok ch-msd-tok" ref={(el) => void pop(el, 0.8, { once: true, fade: true })} aria-label={`Remove ${personOf(api, picked)?.name ?? 'person'}`} onClick={() => setPicked(null)}>
              <Avatar name={personOf(api, picked)?.name ?? FORMER_MEMBER} id={personOf(api, picked)?.playerId ?? picked} size={22} />
              {personOf(api, picked)?.name ?? FORMER_MEMBER}
              <Icon icon={X} size={12} />
            </button>
          )}
          <Input kind="search" ref={input} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" disabled={!!picked} />
        </div>
        {coach && !term && !picked && (
          <div className="ch-msw-starts">
            <button data-ctl="CTL-P007-013" type="button" className="ch-msw-start" aria-labelledby="ch-msw-group" aria-describedby="ch-msw-group-d" onClick={() => onDialog('group')}>
              <span className="ch-msw-seat is-sm" aria-hidden="true">
                <Icon icon={Users} size={16} />
              </span>
              <span className="ch-msw-row__b">
                <b id="ch-msw-group">New group</b>
                <span id="ch-msw-group-d">Players and coaches you choose</span>
              </span>
            </button>
            <button data-ctl="CTL-P007-014" type="button" className="ch-msw-start" aria-labelledby="ch-msw-announce" aria-describedby="ch-msw-announce-d" onClick={() => onDialog('announce')}>
              <span className="ch-msw-seat is-sm" aria-hidden="true">
                <Icon icon={Megaphone} size={16} />
              </span>
              <span className="ch-msw-row__b">
                <b id="ch-msw-announce">Announcement</b>
                <span id="ch-msw-announce-d">Everyone on {api.teamName ?? 'the team'}, with acknowledgement</span>
              </span>
            </button>
          </div>
        )}
        {api.directoryError ? (
          <InlineNotice code="CH-7205" title="Your team list didn’t load" body="Try again." onRetry={api.retryDirectory} />
        ) : (
          <section className="ch-msp-panel ch-msv-suggest" aria-label="People">
            <header className="ch-msv-members__h">
              <b>{api.teamName ?? 'Your team'}</b>
            </header>
            <div className="ch-msw-people">
            {people.map((p) => (
              <button data-ctl="CTL-P007-012" key={p.userId} type="button" className={'ch-msv-suggest__r ch-msd-sug' + (matches(p.name) ? '' : ' is-dim')} disabled={!matches(p.name)} onClick={() => pick(p.userId)}>
                <Avatar name={p.name} id={p.playerId ?? p.userId} size="md" />
                <span className="ch-msv-member__b">
                  <b>{p.name}</b>
                  <span>{p.subtitle}</span>
                </span>
                {lastWrote(api, p.userId) && <span className="ch-msw-when ch-num">{lastWrote(api, p.userId)}</span>}
              </button>
            ))}
            </div>
            {!people.some((p) => matches(p.name)) && <p className="ch-msp-none">{term ? `No one matches “${q.trim()}”.` : 'No one to message yet.'}</p>}
          </section>
        )}
      </div>
    </section>
  );
}
