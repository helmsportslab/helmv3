'use client';

import { Modal } from '../../ui/Modal';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Attendance, EventDetail, Overlap, OverlapList, attentionOf, type ChInsp, type InspCtx } from './inspector';
import { NeedsAttention } from './summary';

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
        <div className="ch-calm-sheet" data-kind={insp?.kind}>
          <SectionBoundary surface="calendar.panel" label="The detail panel" code="CH-6211">
            {insp?.kind === 'event' && <EventDetail key={`${insp.id}${insp.date}`} ctx={ctx} id={insp.id} date={insp.date} />}
            {insp?.kind === 'attendance' && <Attendance key={insp.id} ctx={ctx} id={insp.id} date={insp.date} />}
            {insp?.kind === 'overlap' && <Overlap key={insp.id} ctx={ctx} id={insp.id} from={insp.from} />}
            {insp?.kind === 'overlaps' && <OverlapList ctx={ctx} event={insp.event} />}
          </SectionBoundary>
        </div>
      </Modal>
    </>
  );
}
