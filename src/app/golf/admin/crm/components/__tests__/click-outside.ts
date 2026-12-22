import { fireEvent, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

/** A click on the dimmed page behind the front dialog. Radix starts listening a tick after it opens, and closes a tick after the click. */
export async function expectClosesOnClickOutside(onClose: () => void) {
  const behind = [...document.querySelectorAll('[role="dialog"]')].at(-1)!.previousElementSibling!;
  await new Promise((resolve) => setTimeout(resolve, 0));
  fireEvent.pointerDown(behind, { button: 0, pointerType: 'mouse' });
  fireEvent.click(behind);
  await waitFor(() => expect(onClose).toHaveBeenCalled());
}
