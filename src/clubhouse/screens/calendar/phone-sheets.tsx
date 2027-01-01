'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { Modal } from '../../ui/Modal';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Swap } from '../../ui/Swap';
import { Attendance, EventDetail, Overlap, OverlapList, attentionOf, type ChInsp, type InspCtx } from './inspector';
import { Settle } from './settle';
import { NeedsAttention } from './summary';

/** Which of the panel's views this is. */
const of = (i: NonNullable<ChInsp>) => (i.kind === 'overlaps' ? `overlaps ${i.event ?? ''}` : `${i.kind} ${i.id} ${'date' in i ? i.date : ''}`);

/** The phone's two sheets: what needs attention, and the desktop's detail panel. `Calendar` holds their state and works out the title. */
export function PhoneSheets({
  ctx,
  insp,
  title,
  needs,
  onNeeds,
  onInsp,
}: {
  ctx: InspCtx;
  insp: ChInsp;
  title: string;
  needs: boolean;
  onNeeds: (open: boolean) => void;
  onInsp: (next: ChInsp) => void;
}) {
  const view = insp ? of(insp) : '';
  const sheet = useRef<HTMLDivElement>(null);
  const was = useRef(view);
  const read = useRef(0);
  // How far down the open view was read: by the time the next one is in, the page may have given that up.
  useEffect(() => {
    const body = view ? sheet.current?.closest('.ch-modal__body') : null;
    if (!body) return;
    const keep = () => void (read.current = body.scrollTop);
    keep();
    body.addEventListener('scroll', keep, { passive: true });
    return () => body.removeEventListener('scroll', keep);
  }, [view]);
  // The key that led on left with its view: the new one starts at its top, and the keyboard on its title.
  useLayoutEffect(() => {
    const led = was.current && view;
    was.current = view;
    const dialog = led ? sheet.current?.closest('dialog') : null;
    if (!dialog) return;
    // The one that leaves fades where it was read.
    const leaving = sheet.current?.querySelector<HTMLElement>('.ch-swap__item:has(> [inert])');
    if (leaving && read.current) leaving.style.marginTop = `${-read.current}px`;
    dialog.querySelector('.ch-modal__body')?.scrollTo?.(0, 0);
    if (!document.activeElement || document.activeElement === document.body || sheet.current?.contains(document.activeElement)) dialog.querySelector<HTMLElement>('.ch-modal__titles h2')?.focus({ preventScroll: true });
  }, [view]);
  return (
    <>
      {/* CAL-1: the week's Needs attention, as the desk's Summary lists it; a row closes this and opens its event. */}
      <Modal open={needs && !insp} onClose={() => onNeeds(false)} title={attentionOf(ctx).heading} head="large">
        <div className="ch-calm-sheet" data-kind="attention">
          <SectionBoundary surface="calendar.attention" label="Needs attention" code="CH-6211">
            <div className="ch-in">
              <NeedsAttention ctx={{ ...ctx, go: (i) => (onNeeds(false), ctx.go(i)) }} limit={Infinity} />
            </div>
          </SectionBoundary>
        </div>
      </Modal>
      {/* The desktop's detail panel, as a sheet (board: event detail). */}
      <Modal
        open={!!insp}
        onClose={() => onInsp(null)}
        title={title}
        head="large"
        // Option C (owner pick, 2026-12-16): the tapped card's title flies into the sheet's as it rises.
        titleFrom={insp?.kind === 'event' ? insp.id : undefined}
      >
        <div ref={sheet} className="ch-calm-sheet" data-kind={insp?.kind}>
          <SectionBoundary surface="calendar.panel" label="The detail panel" code="CH-6211">
            {/* One question leads to the next and back: they cross over, as the desktop panel does (motion row 22). */}
            <Swap swapKey={view}>
              {insp?.kind === 'event' && <EventDetail key={`${insp.id}${insp.date}`} ctx={ctx} id={insp.id} date={insp.date} />}
              {insp?.kind === 'attendance' && <Attendance key={insp.id} ctx={ctx} id={insp.id} date={insp.date} />}
              {insp?.kind === 'overlap' && <Overlap key={insp.id} ctx={ctx} id={insp.id} from={insp.from} />}
              {insp?.kind === 'overlaps' && <OverlapList ctx={ctx} event={insp.event} date={insp.date} />}
            </Swap>
          </SectionBoundary>
          <Settle on={view} of=".ch-modal__foot" frame />
        </div>
      </Modal>
    </>
  );
}
