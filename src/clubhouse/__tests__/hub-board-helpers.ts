import { screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import type { UserEvent } from '@testing-library/user-event';

/**
 * Team Hub's workspaces (RD-003): the tab well is gone, so a test reaches Tasks, Announcements, Travel, Documents,
 * Recent rounds and This week by pressing their tile, and Home by closing the workspace. One place says how, so a test
 * reads as the person's path ("open Tasks") and not as the board's markup.
 */
const TILE: Record<string, string | null> = {
  Home: null,
  Announcements: 'ann',
  Announcement: 'ann',
  Travel: 'travel',
  Documents: 'docs',
  Docs: 'docs',
  Tasks: 'tasks',
  Rounds: 'rounds',
  Week: 'week',
};

/** The tile id a word names: "Announcements 1", "Tasks 3" and "Tasks" all name the same tile. */
export function tileOf(name: string): string | null {
  const key = name.replace(/\s*\d+$/, '').replace(/^\^/, '').trim();
  const id = TILE[key];
  if (id === undefined) throw new Error(`no workspace named "${name}"`);
  return id;
}

/** The workspace that is open, if one is: its dialog on a desk, its section on a phone. */
export const workspace = () => document.querySelector<HTMLElement>('[data-slips-ws], dialog.ch-sl-ws[open]');

export async function closeWorkspace(user: UserEvent) {
  if (!workspace()) return;
  const close = screen.queryByRole('button', { name: 'Close' }) ?? screen.getByRole('button', { name: /^(Back to )?Team Hub/ });
  await user.click(close);
  // Close is the browser's Back (the workspace is an entry in history), which lands a tick later.
  await waitFor(() => expect(workspace()).toBeNull());
}

/** Opens a workspace by its tile (closing the one open first), or closes it for "Home". */
export async function openWorkspace(user: UserEvent, name: string) {
  const id = tileOf(name);
  await closeWorkspace(user);
  if (!id) return;
  const tile = document.querySelector<HTMLElement>(`[data-slips-tab="${id}"] .ch-sl-open`);
  if (!tile) throw new Error(`no "${name}" tile on the board`);
  await user.click(tile);
}

/** The title of the open workspace (its own heading, not the cards' under it). */
export const workspaceTitleOf = () => workspace()?.querySelector<HTMLElement>('.ch-sl-ws__head h2, h1.ch-sl-ws__title') ?? null;
