'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Ellipsis, Flag, Printer, Share } from 'lucide-react';
import { updateRoundType } from '@/app/golf/actions/round-type';
import type { ChReviewTypeEdit } from '../../data/round-review-shape';
import { useAction } from '../../lib/use-action';
import { invalidatePrefetchTabs } from '../../shell/use-prefetch-tabs';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { Modal } from '../../ui/Modal';
import { roundTypeFailure, savedLine, type ChRoundTypeChoice } from './entry/round-type';
import { RoundTypeSheet } from './entry/RoundTypeSheet';

/**
 * CH-11522: change what a submitted round counts toward, from its review (the Fairway round page's "Change round type",
 * `RoundTypeEditor`; coach report 2026-08-19, players who tapped Practice for a qualifier round). The owning player
 * and a coach of the player's team may; a coach is also offered the team's qualifiers the player isn't in yet, and
 * the save enters them. The sheet is Continue's (`RoundTypeSheet`); Save calls `updateRoundType` and the page reads
 * the round again. Scores never move.
 */
function ChangeRoundType({ roundId, edit, open, onClose }: { roundId: string; edit: ChReviewTypeEdit; open: boolean; onClose: () => void }) {
  const router = useRouter();
  // The list of qualifiers can fail while the rest of the page loads. The sheet says so; each opening asks again, once.
  const asked = useRef(false);
  const failed = edit.options.readFailed;
  useEffect(() => {
    if (!open) asked.current = false;
    if (!open || !failed || asked.current) return;
    asked.current = true;
    router.refresh();
  }, [open, failed, router]);
  const change = useAction(
    'rounds.review.changeType',
    async (choice: ChRoundTypeChoice) => {
      const res = await updateRoundType({ roundId, roundType: choice.type, qualifierId: choice.qualifierId, qualifierRoundNumber: choice.roundNumber });
      if (res.success) {
        onClose();
        // Stats and the qualifier pages held from before count the round under its old type (A21).
        invalidatePrefetchTabs();
        router.refresh();
      }
      return res;
    },
    (choice: ChRoundTypeChoice) => ({
      done: savedLine(
        choice,
        edit.options.qualifiers.find((q) => q.id === choice.qualifierId),
      ),
      failed: 'Couldn’t change the round type',
      hint: 'The round and its scores are unchanged. Try again.',
      code: 'CH-11020',
    }),
    (result, c) => (result.success ? c : { ...c, hint: roundTypeFailure(result.error, edit.viewer) ?? c.hint }),
  );
  return <RoundTypeSheet open={open} current={edit.current} options={edit.options} pending={change.pending} viewer={edit.viewer} live={false} onClose={onClose} onSave={(choice) => void change.run(choice)} />;
}

/** What a round's keys do. A key whose action is null is left out. */
export interface RoundActionsProps {
  roundId: string;
  phone: boolean;
  /** False when there is no whole card to keep: the keys stay in place, off. */
  keeps: boolean;
  /** The sheet's title and the line under it on iPhone. */
  title: string;
  line: string;
  onShare: (() => void) | null;
  onPrint: (() => void) | null;
  /** Null when the round can't be changed by this person; the "More" key goes with it. */
  typeEdit: ChReviewTypeEdit | null;
}

/** The masthead's keys: Print and Share card with their words on a desk, and "More", a menu there and a sheet on iPhone. */
export function RoundActions({ phone, keeps, onShare, onPrint, typeEdit, onMore, onChangeType }: Pick<RoundActionsProps, 'phone' | 'keeps' | 'onShare' | 'onPrint' | 'typeEdit'> & { onMore: () => void; onChangeType: () => void }) {
  if (phone)
    return (
      <>
        <IconButton data-ctl="CTL-P011-064" variant="secondary" icon={Share} label="Share card" disabled={!keeps} onClick={onShare ?? undefined} />
        {typeEdit && <IconButton data-ctl="CTL-P011-243" variant="secondary" icon={Ellipsis} label="More" onClick={onMore} />}
      </>
    );
  return (
    <>
      {onPrint && (
        <Button data-ctl="CTL-P011-065" leftIcon={Printer} disabled={!keeps} onClick={onPrint}>
          Print
        </Button>
      )}
      <Button data-ctl="CTL-P011-244" leftIcon={Share} disabled={!keeps} onClick={onShare ?? undefined}>
        Share card
      </Button>
      {typeEdit && (
        <Menu
          label="Round"
          width={240}
          trigger={(menu) => <IconButton data-ctl="CTL-P011-245" variant="secondary" icon={Ellipsis} label="More" menu={menu} />}
          items={[
            ...(onPrint && keeps ? [{ label: 'Print', icon: Printer, onSelect: onPrint }] : []),
            ...(onShare && keeps ? [{ label: 'Share card', icon: Share, onSelect: onShare }] : []),
            { label: 'Change round type', icon: Flag, onSelect: onChangeType },
          ]}
        />
      )}
    </>
  );
}

/** The sheets behind "More". They stand outside the masthead, so its green doesn't reach them. */
export function RoundMenuSheets({ roundId, title, line, onShare, typeEdit, more, typing, onMore, onTyping }: Pick<RoundActionsProps, 'roundId' | 'title' | 'line' | 'onShare'> & { typeEdit: ChReviewTypeEdit; more: boolean; typing: boolean; onMore: (open: boolean) => void; onTyping: (open: boolean) => void }) {
  const [next, setNext] = useState<'share' | 'type' | null>(null);
  // One sheet at a time: the next opens once this one has been told to close.
  useEffect(() => {
    if (more || !next) return;
    setNext(null);
    if (next === 'share') onShare?.();
    else onTyping(true);
  }, [more, next, onShare, onTyping]);
  const choose = (to: 'share' | 'type') => () => {
    setNext(to);
    onMore(false);
  };
  return (
    <>
      <Modal open={more} head="large" onClose={() => onMore(false)} title={title} description={line} className="ch-rv-more">
        <ul className="ch-rv-more__l">
          {onShare && (
            <li>
              <button data-ctl="CTL-P011-246" type="button" data-ch-press="" onClick={choose('share')}>
                <Icon icon={Share} size={20} />
                <span>Share card</span>
              </button>
            </li>
          )}
          <li data-ch-code="CH-11522">
            <button data-ctl="CTL-P011-038" type="button" data-ch-press="" onClick={choose('type')}>
              <Icon icon={Flag} size={20} />
              <span>Change round type</span>
            </button>
          </li>
        </ul>
      </Modal>
      <ChangeRoundType roundId={roundId} edit={typeEdit} open={typing} onClose={() => onTyping(false)} />
    </>
  );
}
