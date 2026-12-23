'use client';

import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { PlayerDrill } from '../../data/player-drill';
import { openInAppBrowser } from '../../lib/in-app-browser';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { DrillFacts, hasFacts } from './DrillFacts';
import { DrillDiagram } from './PrintDiagram';

/** What the coach wrote about a drill: the set-up drawn, the facts, the video. */
function DrillBody({ drill, more }: { drill: PlayerDrill; more: NonNullable<PlayerDrill['more']> }) {
  const facts = { ...more, goal: drill.goal };
  return (
    <div className="ch-prc-dsheet" data-ch="player-drill">
      <DrillDiagram kind={more.diagram} />
      {hasFacts(facts) && <DrillFacts drill={facts} />}
      {more.mediaUrl && (
        <a data-ctl="CTL-P017-269" className="ch-btn ch-btn--secondary ch-prc-dsheet__video" href={more.mediaUrl} target="_blank" rel="noopener noreferrer" onClick={openInAppBrowser}>
          <span>Watch the video</span>
          <Icon icon={ArrowUpRight} size={16} />
        </a>
      )}
    </div>
  );
}

/** The whole drill beside the player's stops on a computer (PRAC-C31): its name, then what the sheet holds. */
export function DrillCard({ drill }: { drill: PlayerDrill }) {
  return (
    <div className="ch-prc-dpane__drill">
      <div className="ch-prc-dpane__h">
        <h3>{drill.name}</h3>
        {drill.more?.line && <p>{drill.more.line}</p>}
        {!drill.more && drill.goal && <p>{drill.goal}</p>}
      </div>
      {drill.more && <DrillBody drill={drill} more={drill.more} />}
    </div>
  );
}

/**
 * PRAC-C4: the drill a player is about to do, as their coach published it (RULES R12: the plan's own copy, never the bank as it is
 * today): the set-up drawn and written, the goal, the levels, what to bring, the scoring and the video.
 */
function DrillSheet({ drill, open, onClose }: { drill: PlayerDrill; open: boolean; onClose: () => void }) {
  const more = drill.more;
  if (!more) return null;
  return (
    <Modal open={open} onClose={onClose} title={drill.name} description={more.line || undefined} width={460}>
      <DrillBody drill={drill} more={more} />
    </Modal>
  );
}

/** A stop's drill on the plan page: its name and goal, and a way into the rest when the coach wrote more. */
export function StopDrill({ drill }: { drill: PlayerDrill }) {
  const [open, setOpen] = useState(false);
  const words = (
    <>
      <b>{drill.name}</b>
      {drill.goal && <span>{drill.goal}</span>}
    </>
  );
  if (!drill.more) return <div className="drl">{words}</div>;
  return (
    <>
      <button data-ctl="CTL-P017-270" type="button" className="drl is-more" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="drl__w">{words}</span>
        <Icon icon={ChevronRight} size={16} />
      </button>
      <DrillSheet drill={drill} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The same sheet from the home card's stop on now, where the drill's name is already large. */
export function SeeDrill({ drill }: { drill: PlayerDrill }) {
  const [open, setOpen] = useState(false);
  if (!drill.more) return null;
  return (
    <>
      <Button data-ctl="CTL-P017-271" size="sm" className="ch-prc-plynow__drill" onClick={() => setOpen(true)}>
        See the drill
      </Button>
      <DrillSheet drill={drill} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
