'use client';

import { useState } from 'react';
import type { PlanBlock, PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { PracticeSheet } from '../PracticeSheet';
import { BlockFields } from './Sheets';
import { addBlock, BLOCK_KINDS, patchBlock, splitGroups } from './builder-model';

/** A block opened in the sheet: one being added (not in the plan yet, `at` is where it goes) or one already in it. */
export interface LegacyBlockDraft {
  block: PlanBlock;
  isNew: boolean;
  at?: number;
}

/** What Done hands back: the block as edited, and the groups to split the players into first when the coach asked for that here. */
export interface LegacyBlockDone {
  block: PlanBlock;
  split: number | null;
}

/**
 * Today's block sheet, for LegacyBuilder while clubhouse_practice_call_sheet is off (RD-001): main's BlockSheet.tsx as it was before the call
 * sheet's BlockEditor replaced its fields. Delete it with LegacyBuilder and the flag.
 *
 * The block sheet (CH-13895; owner, 1 Dec 2026: "Cancel on the block sheet still saves"). Every edit is a draft held here: Done puts it in
 * the plan, Cancel, the scrim and the swipe leave the plan as it was (asking first when something changed, FormSheet's "Discard your
 * changes?"). A new block is in the plan only after Done; its name is required, so a Team block can't be added as nothing.
 * A Stations block in a plan with no groups offers "Split into N groups" (RULES R7); the split is part of the draft too.
 */
export function LegacyBlockSheet({ draft: start, body, onCancel, onDone, onRemove }: { draft: LegacyBlockDraft; body: PlanBodyV2; onCancel: () => void; onDone: (done: LegacyBlockDone) => void; onRemove?: () => void }) {
  const [block, setBlock] = useState<PlanBlock>(start.block);
  const [split, setSplit] = useState<number | null>(null);
  // The fields draw against the plan as Done would leave it, so a split shows its groups rotating before it is kept.
  const shown = split ? splitGroups(body, split) : body;
  const drawn: PlanBlock = split && block.kind === 'stations' ? { ...block, groupIds: shown.groups.map((g) => g.id).slice(0, block.stations.length), grid: null } : block;
  const dirty = split != null || JSON.stringify(block) !== JSON.stringify(start.block);
  const kind = BLOCK_KINDS.find((k) => k.kind === block.kind)?.label.toLowerCase() ?? '';
  const title = start.isNew ? `New ${kind} block` : start.block.title || 'Block';
  return (
    <PracticeSheet
      open
      onClose={onCancel}
      title={title}
      actionLabel={start.isNew ? 'Add' : 'Done'}
      onAction={() => onDone({ block: drawn, split })}
      actionDisabled={!block.title.trim()}
      dirty={dirty}
      code="CH-13895"
      full
    >
      <BlockFields block={drawn} body={shown} fresh={start.isNew} onChange={setBlock} onSplit={setSplit} onRemove={start.isNew ? undefined : onRemove} />
    </PracticeSheet>
  );
}

/** Done, applied to the plan: the block added or replaced, then the split when one was asked for (which rotates every Stations block's groups). */
export function legacyApplyBlockDone(body: PlanBodyV2, draft: LegacyBlockDraft, done: LegacyBlockDone): PlanBodyV2 {
  const next = draft.isNew ? addBlock(body, done.block, draft.at) : patchBlock(body, done.block.id, () => done.block);
  return done.split ? splitGroups(next, done.split) : next;
}
