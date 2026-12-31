'use client';

import { useState, type ReactNode } from 'react';
import type { PlanBlock, PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { PracticeSheet } from '../PracticeSheet';
import { BlockEditor, type BlockEditorProps } from './BlockEditor';
import { addBlock, BLOCK_KINDS, patchBlock, splitGroups, type LayoutKey } from './builder-model';

/** A block opened in the sheet: one being added (not in the plan yet, `at` is where it goes) or one already in it, in the dry plan or the rain plan. */
export interface BlockDraft {
  block: PlanBlock;
  isNew: boolean;
  at?: number;
  /** Which layout the block is in (or goes into); the dry plan when absent. */
  layout?: LayoutKey;
}

/** A change to the plan made inside the sheet (a split, a player moved, a group added): held as a function so Done can make it on the plan as it is then. */
export type BodyEdit = (body: PlanBodyV2) => PlanBodyV2;

/**
 * What Done hands back: the block as edited, and the changes to the plan made in the sheet, in order (`edits`: the split, and whatever was
 * done in the Who's coming page). `split` stays for the caller that only asks "did the coach split here": it is the last split's number.
 */
export interface BlockDone {
  block: PlanBlock;
  split: number | null;
  edits?: readonly BodyEdit[];
}

/**
 * What the sheet draws the editor with. All of it is optional, so a caller that passes only `draft`, `body` and the three callbacks still works
 * (no Drill row, no Coach choices, the groups row opens nothing); see BlockEditor for each one.
 */
export interface BlockSheetProps extends Pick<BlockEditorProps, 'clockRange' | 'clock' | 'coaches' | 'drills' | 'bankNote' | 'onNewDrill' | 'problems' | 'playerNames'> {
  /** False while it leaves: the caller keeps it mounted, so its way out plays. */
  open?: boolean;
  draft: BlockDraft;
  /** The plan as it is now; the sheet draws against it with the sheet's own changes applied. */
  body: PlanBodyV2;
  onCancel: () => void;
  onDone: (done: BlockDone) => void;
  /** Delete block, after the editor's own "Delete Putting rotation?" ask. The caller removes the block, closes the sheet and offers Undo. */
  onRemove?: () => void;
  /** Duplicate block: gets the block as edited so far. The caller adds the copy and closes the sheet. */
  onDuplicate?: (block: PlanBlock) => void;
  /** Who's coming, drawn on the draft: `body` is the plan with the sheet's changes, `setBody` adds a change to them. Absent: the groups rows open nothing. */
  renderGroups?: (draft: { body: PlanBodyV2; setBody: (next: PlanBodyV2 | BodyEdit) => void }) => ReactNode;
}

const applyAll = (body: PlanBodyV2, edits: readonly BodyEdit[]) => edits.reduce((b, f) => f(b), body);

/**
 * The block sheet (CH-13895; owner, 1 Dec 2026: "Cancel on the block sheet still saves"). Cancel, the block's name, Done, then the BlockEditor. Every
 * edit is a draft held here: Done puts it in the plan, Cancel, the scrim and the swipe leave the plan as it was (asking first when something changed,
 * FormSheet's "Discard your changes?"). A new block is in the plan only after Done; its name is required, so a Team block can't be added as nothing.
 * What the coach does to the groups from inside it (a split, the Who's coming page) is part of the draft too: it is applied to the plan with Done.
 */
export function BlockSheet({ open = true, draft: start, body, onCancel, onDone, onRemove, onDuplicate, renderGroups, ...editor }: BlockSheetProps) {
  const [block, setBlock] = useState<PlanBlock>(start.block);
  const [edits, setEdits] = useState<readonly BodyEdit[]>([]);
  const [split, setSplit] = useState<number | null>(null);
  // The fields draw against the plan as Done would leave it, so a split shows its groups rotating before it is kept.
  const shown = applyAll(body, edits);
  // The rotation is rebuilt only when the groups themselves change (a split, a group added or taken away). Moving a player
  // between groups keeps the stations each group goes to, and any grid the coach set.
  const regrouped = edits.length > 0 && shown.groups.map((g) => g.id).join() !== body.groups.map((g) => g.id).join();
  const drawn: PlanBlock = regrouped && block.kind === 'stations' ? { ...block, groupIds: shown.groups.map((g) => g.id).slice(0, block.stations.length), grid: null } : block;
  const dirty = edits.length > 0 || JSON.stringify(block) !== JSON.stringify(start.block);
  const kind = BLOCK_KINDS.find((k) => k.kind === block.kind)?.label.toLowerCase() ?? '';
  const title = start.isNew ? `New ${kind} block` : start.block.title || 'Block';
  const edit = (next: PlanBodyV2 | BodyEdit) => setEdits((list) => [...list, typeof next === 'function' ? next : () => next]);
  return (
    <PracticeSheet
      open={open}
      onClose={onCancel}
      title={title}
      actionLabel={start.isNew ? 'Add' : 'Done'}
      onAction={() => onDone({ block: drawn, split, edits })}
      actionDisabled={!block.title.trim()}
      dirty={dirty}
      code="CH-13895"
      full
    >
      <BlockEditor
        mode="sheet"
        block={drawn}
        body={shown}
        layout={start.layout}
        fresh={start.isNew}
        onChange={setBlock}
        onSplit={(n) => {
          setSplit(n);
          edit((b) => splitGroups(b, n));
        }}
        renderGroups={renderGroups ? () => renderGroups({ body: shown, setBody: edit }) : undefined}
        onDuplicate={!start.isNew && onDuplicate ? () => onDuplicate(drawn) : undefined}
        onDelete={start.isNew ? undefined : onRemove}
        {...editor}
      />
    </PracticeSheet>
  );
}

/** Done, applied to the plan: the block added or replaced in its layout, then the changes made in the sheet (a split rotates every Stations block's groups). */
export function applyBlockDone(body: PlanBodyV2, draft: BlockDraft, done: BlockDone): PlanBodyV2 {
  const key = draft.layout ?? 'main';
  const next = draft.isNew ? addBlock(body, done.block, draft.at, key) : patchBlock(body, done.block.id, () => done.block, key);
  const split = done.split;
  const edits = done.edits ?? (split ? [(b: PlanBodyV2) => splitGroups(b, split)] : []);
  return applyAll(next, edits);
}
