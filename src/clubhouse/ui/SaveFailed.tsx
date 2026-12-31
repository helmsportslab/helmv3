'use client';

import { CircleAlert } from 'lucide-react';
import { Icon } from './Icon';
import type { ChSaveFailure } from '../lib/use-popup-save';

/**
 * A save that failed while its pop-up is open (approved design, 30 Dec 2026): the first thing in the pop-up's footer, on a
 * row of its own above the buttons. It says what didn't happen, what is safe, and to try again. The pop-up's own main
 * button tries again, so the strip has none. The saving itself is `usePopupSave`.
 */
export function SaveFailed({ failure }: { failure: ChSaveFailure | null | undefined }) {
  if (!failure) return null;
  return (
    <div className="ch-savefail" role="alert" data-ch-code={failure.code}>
      <Icon icon={CircleAlert} size={18} />
      <div>
        <p className="ch-savefail__t">{failure.title}</p>
        <p className="ch-savefail__b">{failure.body}</p>
      </div>
    </div>
  );
}
