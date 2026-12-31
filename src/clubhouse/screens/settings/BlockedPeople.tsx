'use client';

import { useCallback, useEffect, useState } from 'react';
import { listBlockedGolfUsers, unblockGolfUser } from '@/app/golf/actions/message-safety';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { firstName } from '../../lib/names';
import { useToast } from '../../ui/Toast';
import { Button } from '../../ui/Button';
import { InlineNotice } from '../../ui/Notices';
import { SkelLine } from '../../ui/States';
import { ListSheet } from '../../ui/FormSheet';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Card, saveFailureBody } from './parts';
import { Group, NavRow } from './phone/ui';

/**
 * Settings › Account › Blocked people (App Store Guideline 1.2): who the viewer blocked in Messages, each with Unblock.
 * Loading, empty and failed states of its own. Until the database has the table the list is not drawn at all.
 */

type Person = { userId: string; name: string; blockedAt: string };
type Load = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; people: Person[]; available: boolean };

function useBlockedPeople() {
  const toast = useToast();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = useCallback(() => {
    setLoad({ state: 'loading' });
    listBlockedGolfUsers()
      .then((r) => setLoad(r.success ? { state: 'ready', people: r.people, available: r.available } : { state: 'failed' }))
      .catch((err: unknown) => {
        chReport(err, { surface: 'settings.blocked', action: 'listBlockedGolfUsers', severity: 'low' });
        setLoad({ state: 'failed' });
      });
  }, []);
  useEffect(() => refresh(), [refresh]);
  const unblock = async (p: Person) => {
    if (busy) return;
    setBusy(p.userId);
    try {
      const r = await unblockGolfUser(p.userId);
      if (!r.success) throw new Error(r.error);
      haptic('success');
      toast({ title: `${firstName(p.name)} is unblocked`, body: 'Their messages show again.' });
      setLoad((l) => (l.state === 'ready' ? { ...l, people: l.people.filter((x) => x.userId !== p.userId) } : l));
    } catch (err) {
      chReport(err, { surface: 'settings.blocked', action: 'unblockGolfUser', severity: 'low' });
      haptic('error');
      toast({ tone: 'error', title: `Couldn’t unblock ${firstName(p.name)}`, body: saveFailureBody(err instanceof Error ? err.message : undefined), code: 'CH-8031' });
    } finally {
      setBusy(null);
    }
  };
  return { load, busy, refresh, unblock };
}

function PeopleList({ b }: { b: ReturnType<typeof useBlockedPeople> }) {
  // One line, as tall as the answer most people get (nobody blocked), so the cards below keep their place.
  if (b.load.state === 'loading') return <SkelLine line={24} bar={12} width="62%" />;
  if (b.load.state === 'failed') return <InlineNotice code="CH-8218" title="The people you blocked didn’t load" body="Try again." onRetry={b.refresh} />;
  return (
    <ul className="ch-set-blocked" aria-label="Blocked people">
      {/* The last person fades out as this line comes in. */}
      <ListPresence>
      {b.load.people.map((p) => (
        <PresenceRow as="li" key={p.userId} className="ch-set-blocked__row">
          <span>{p.name}</span>
          <Button data-ctl="CTL-P008-102" size="sm" variant="secondary" busy={b.busy === p.userId} onClick={() => void b.unblock(p)}>
            {b.busy === p.userId ? 'Unblocking…' : 'Unblock'}
          </Button>
        </PresenceRow>
      ))}
      {b.load.people.length === 0 && (
        <PresenceRow as="li" key="none" className="ch-set-blocked__none" data-ch-code="CH-8305">
          You haven’t blocked anyone. To block someone, hold one of their messages and choose Block.
        </PresenceRow>
      )}
      </ListPresence>
    </ul>
  );
}

/** Desktop: a card under Privacy. */
export function BlockedPeopleCard() {
  const b = useBlockedPeople();
  if (b.load.state === 'ready' && !b.load.available) return null;
  return (
    <Card id="set-blocked" title="Blocked people" description="You don’t see their messages, and they can’t start a new conversation with you. They aren’t told.">
      <PeopleList b={b} />
    </Card>
  );
}

/** Phone: a row in Account that opens the list in a sheet. */
export function BlockedPeopleGroup() {
  const b = useBlockedPeople();
  const [open, setOpen] = useState(false);
  if (b.load.state === 'ready' && !b.load.available) return null;
  const count = b.load.state === 'ready' ? b.load.people.length : null;
  return (
    <>
      <Group note="You don’t see their messages, and they can’t start a new conversation with you.">
        <NavRow data-ctl="CTL-P008-103" label="Blocked people" value={count == null ? undefined : count === 0 ? 'None' : String(count)} onClick={() => setOpen(true)} />
      </Group>
      <ListSheet open={open} onClose={() => setOpen(false)} title="Blocked people">
        <PeopleList b={b} />
      </ListSheet>
    </>
  );
}
