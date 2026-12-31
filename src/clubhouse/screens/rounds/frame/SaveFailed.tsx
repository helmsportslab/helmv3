'use client';

import { CircleAlert } from 'lucide-react';
import { Icon } from '../../../ui/Icon';
import type { ChSaveFailure } from '../../calendar/save-failed';
import '../../../styles/rounds-frame.css';

export { usePopupSave, type ChSaveFailure } from '../../calendar/save-failed';

/**
 * A save that failed while its pop-up is open: the first thing in the pop-up's footer, on a row of its own above the
 * buttons. The pop-up's main button tries again, so the strip has none. The saving itself is Calendar's `usePopupSave`.
 */
export function SaveFailed({ failure }: { failure: ChSaveFailure | null | undefined }) {
  if (!failure) return null;
  return (
    <div className="ch-rf-fail" role="alert" data-ch-code={failure.code}>
      <Icon icon={CircleAlert} size={18} />
      <div>
        <p className="ch-rf-fail__t">{failure.title}</p>
        <p className="ch-rf-fail__b">{failure.body}</p>
      </div>
    </div>
  );
}
