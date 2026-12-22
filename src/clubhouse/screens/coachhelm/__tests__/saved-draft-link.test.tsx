// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../../lib/track', () => ({ chReport: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-ask-artifacts', () => ({
  askArtifactFolders: vi.fn(async () => ({ folders: [] })),
  saveAskArtifact: vi.fn(async () => ({ success: true, id: 'doc-1', folder: null, savedAt: '2026-12-01T12:00:00Z' })),
  undoAskArtifact: vi.fn(),
}));

import { SaveCard } from '../chat/parts/SaveCard';

afterEach(cleanup);

/** ALL-C34: the link used to be the old address, which loaded the whole app again on the way to the same tab. */
it('Open on a saved draft goes straight to the Team Hub’s Docs tab', async () => {
  render(<SaveCard title="Van list" body="Four seats" onClose={() => undefined} />);
  const save = await screen.findByRole('button', { name: 'Save' });
  await vi.waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(save);
  const open = await screen.findByRole('link', { name: 'Open' });
  expect(open.getAttribute('href')).toBe('/golf/dashboard/team-hub?tab=docs');
  expect(open.getAttribute('data-ctl')).toBe('CTL-P013-102');
});
