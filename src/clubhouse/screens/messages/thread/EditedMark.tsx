'use client';

import { useState } from 'react';
import type { ChMessagesApi } from '../api/types';
import { Modal } from '../../../ui/Modal';
import { Button } from '../../../ui/Button';
import { Skeleton } from '../../../ui/States';
import { InlineNotice } from '../../../ui/Notices';
import { clock, dayLabel } from '../model-time';

type Edits = Array<{ text: string; at: string }>;

/** "Edited" on a message (item 38): pressing it shows what the message said before each edit, newest first. */
export function EditedMark({ api, messageId }: { api: ChMessagesApi; messageId: string }) {
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<Edits | null | 'failed'>(null);
  const read = async () => {
    setEdits(null);
    const res = await api.editHistory?.(messageId);
    setEdits(res ?? 'failed');
  };
  const show = () => {
    setOpen(true);
    void read();
  };
  if (!api.editHistory) return <span className="ch-msv-edited">Edited</span>;
  return (
    <>
      <button data-ctl="CTL-P007-168" type="button" className="ch-msv-edited" onClick={show}>
        Edited
      </button>
      <Modal
        head="large"
        open={open}
        onClose={() => setOpen(false)}
        title="Earlier versions"
        footer={
          <Button data-ctl="CTL-P007-169" variant="ghost" onClick={() => setOpen(false)}>
            Close
          </Button>
        }
      >
        {edits === 'failed' ? (
          <InlineNotice code="CH-7221" title="Earlier versions didn’t load" body="Try again." onRetry={() => void read()} />
        ) : !edits ? (
          <div aria-busy="true">
            <Skeleton height={36} />
          </div>
        ) : !edits.length ? (
          <p className="ch-msp-none">No earlier version of this message was kept.</p>
        ) : (
          <ul className="ch-msv-versions">
            {edits.map((e) => (
              <li key={e.at}>
                <p>{e.text}</p>
                <span className="ch-field__help ch-num">
                  Until {dayLabel(e.at, api.now, api.timeZone)} {clock(e.at, api.timeZone, api.clock)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  );
}
