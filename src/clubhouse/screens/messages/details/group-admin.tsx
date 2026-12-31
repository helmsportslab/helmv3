'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { Pencil, UserCog } from 'lucide-react';
import type { ChAddCandidates, ChMessagesApi } from '../api/types';
import { type ChConv, firstName } from '../model';
import { Modal } from '../../../ui/Modal';
import { Button } from '../../../ui/Button';
import { Field } from '../../../ui/Field';
import { Input } from '../../../ui/Input';
import { Avatar } from '../../../ui/Avatar';
import { personOf } from '../person-of';

type ChAddPerson = ChAddCandidates['people'][number];

/**
 * Rename a group and hand it over (item 37). Any coach in a group renames it; the coach who made it can hand it to
 * another coach in it, and can then leave. Never the Team Channel or a chat of two. Nothing is offered until the
 * database can do it (`api.renameGroup` is absent).
 *
 * The buttons sit under the group's name and the sheets sit with the page's other sheets: drawn inside the profile
 * header they would take its centred text and large avatar.
 */
export function useGroupAdmin(api: ChMessagesApi, conv: ChConv): { buttons: ReactNode; sheets: ReactNode } {
  const [renaming, setRenaming] = useState(false);
  const [handing, setHanding] = useState(false);
  if (!api.renameGroup || !conv.group || conv.channel || api.viewer.role !== 'coach') return { buttons: null, sheets: null };
  const coaches = (api.members ?? []).filter((m) => m.role === 'coach' && m.userId !== api.viewer.userId);
  const mayHandOver = conv.creatorId === api.viewer.userId && !!api.handOverGroup && coaches.length > 0;
  return {
    buttons: (
      <div className="ch-msd-admin">
        <Button data-ctl="CTL-P007-170" variant="ghost" size="sm" leftIcon={Pencil} onClick={() => setRenaming(true)}>
          Rename group
        </Button>
        {mayHandOver && (
          <Button data-ctl="CTL-P007-171" variant="ghost" size="sm" leftIcon={UserCog} onClick={() => setHanding(true)}>
            Hand over group
          </Button>
        )}
      </div>
    ),
    sheets: (
      <>
        <RenameGroupModal api={api} conv={conv} open={renaming} onClose={() => setRenaming(false)} />
        {mayHandOver && <HandOverGroupModal api={api} conv={conv} coaches={coaches} open={handing} onClose={() => setHanding(false)} />}
      </>
    ),
  };
}

/**
 * People who left this group by leaving the team and are on the team again (item 39). Only the coach who made the group
 * can add them, so only they are asked, and nobody is added without a tap.
 */
export function ReturnedMembers({ api, conv }: { api: ChMessagesApi; conv: ChConv }) {
  const [back, setBack] = useState<ChAddPerson[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const may = conv.group && !conv.channel && conv.creatorId === api.viewer.userId;
  const { departed, addCandidates } = api;
  useEffect(() => {
    setBack([]);
    if (!may || !departed) return;
    let live = true;
    void departed(conv.id).then(async (ids) => {
      if (!live || !ids.length) return;
      // Back means on the team and not in the group: the same list Add offers.
      const found = await addCandidates();
      if (live && found) setBack(found.people.filter((p) => ids.includes(p.userId)));
    });
    return () => {
      live = false;
    };
    // `addCandidates` reads the open group, so it changes with it; `departed` is stable.
  }, [conv.id, may]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!back.length) return null;
  return (
    <section className="ch-msp-panel ch-msd-lcard" aria-label="Back on the team">
      {back.map((p) => (
        <div key={p.userId} className="ch-pp__row ch-msd-back">
          <Avatar name={p.name} id={personOf(api, p.userId)?.playerId ?? p.userId} size="sm" />
          <span className="ch-pp__name">{p.name} left the team and is back.</span>
          <Button
            data-ctl="CTL-P007-177"
            variant="secondary"
            size="sm"
            busy={busy === p.userId}
            aria={{ label: `Add ${p.name} back` }}
            onClick={async () => {
              setBusy(p.userId);
              const ok = await api.addMember(p.userId, p.name, false);
              setBusy(null);
              if (ok) setBack((list) => list.filter((x) => x.userId !== p.userId));
            }}
          >
            Add back
          </Button>
        </div>
      ))}
    </section>
  );
}

function RenameGroupModal({ api, conv, open, onClose }: { api: ChMessagesApi; conv: ChConv; open: boolean; onClose: () => void }) {
  const [name, setName] = useState(conv.title);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setName(conv.title);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const trimmed = name.trim();
  const save = async () => {
    if (!trimmed || trimmed === conv.title) return onClose();
    setBusy(true);
    const ok = (await api.renameGroup?.(trimmed)) ?? false;
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal
      head="large"
      open={open}
      onClose={onClose}
      icon={Pencil}
      title="Rename group"
      footer={
        <>
          <Button data-ctl="CTL-P007-172" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P007-173" variant="primary" busy={busy} disabled={!trimmed} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <Field label="Group name">{(c) => <Input kind="text" {...c} className="ch-input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
    </Modal>
  );
}

function HandOverGroupModal({ api, conv, coaches, open, onClose }: { api: ChMessagesApi; conv: ChConv; coaches: NonNullable<ChMessagesApi['members']>; open: boolean; onClose: () => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setPick(null);
  }, [open]);
  const chosen = coaches.find((m) => m.userId === pick);
  const hand = async () => {
    if (!chosen) return;
    setBusy(true);
    const ok = (await api.handOverGroup?.(chosen.userId, chosen.name)) ?? false;
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Modal
      head="large"
      open={open}
      onClose={onClose}
      icon={UserCog}
      title={`Hand over ${conv.title}`}
      description={chosen ? `${firstName(chosen.name)} will add and remove people. You stay in the group and can leave.` : 'Choose a coach in this group to manage it.'}
      footer={
        <>
          <Button data-ctl="CTL-P007-174" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {chosen && (
            <Button data-ctl="CTL-P007-175" variant="primary" busy={busy} onClick={() => void hand()}>
              {busy ? 'Handing over…' : `Hand over to ${firstName(chosen.name)}`}
            </Button>
          )}
        </>
      }
    >
      <div role="group" className="ch-ms-pick" aria-label="Coaches in this group">
        {coaches.map((m) => (
          <div key={m.userId} className="ch-pp__row">
            <Avatar name={m.name} id={personOf(api, m.userId)?.playerId ?? m.userId} size="sm" />
            <span className="ch-pp__name">
              <b>{m.name}</b>
              <span>{m.subtitle}</span>
            </span>
            <Button
              data-ctl="CTL-P007-176"
              variant="secondary"
              size="sm"
              aria={{ label: `Choose ${m.name}`, pressed: pick === m.userId }}
              onClick={() => setPick(m.userId)}
            >
              {pick === m.userId ? 'Chosen' : 'Choose'}
            </Button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
