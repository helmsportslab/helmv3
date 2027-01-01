'use client';

import '../../../styles/rounds-frame.css';

/** Rounds' way to the shared strip of a save that failed in its pop-up (ui/SaveFailed.tsx) and the save behind it. */
export { SaveFailed } from '../../../ui/SaveFailed';
export { usePopupSave, type ChSaveFailure } from '../../../lib/use-popup-save';
