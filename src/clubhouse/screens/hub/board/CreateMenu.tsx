'use client';

/**
 * The coach's create menu on the phone (RD-003): the top bar's plus opens the four things a coach makes here. An item whose
 * read failed is left out, as the page's one primary was; with none left the plus is not drawn. A player has no plus.
 */
import { CalendarPlus, FilePlus, ListTodo, Megaphone, Plus, type LucideIcon } from 'lucide-react';
import { Icon } from '../../../ui/Icon';
import { Menu, type MenuItem } from '../../../ui/Menu';

export interface CreateActions {
  announcement?: () => void;
  task?: () => void;
  trip?: () => void;
  files?: () => void;
}

const ITEMS: ReadonlyArray<readonly [keyof CreateActions, string, LucideIcon]> = [
  ['announcement', 'New announcement', Megaphone],
  ['task', 'Assign a task', ListTodo],
  ['trip', 'Plan a trip', CalendarPlus],
  ['files', 'Add files', FilePlus],
];

export function createItems(a: CreateActions): MenuItem[] {
  return ITEMS.flatMap(([k, label, icon]) => (a[k] ? [{ label, icon, onSelect: a[k] }] : []));
}

export function CreateMenu({ actions }: { actions: CreateActions }) {
  const items = createItems(actions);
  if (!items.length) return null;
  return (
    <Menu
      label="Create"
      items={items}
      align="end"
      trigger={(p) => (
        <button type="button" data-ctl="CTL-P010-001" className="ch-pbar__icon" aria-label="Create" {...p}>
          <Icon icon={Plus} size={20} />
        </button>
      )}
    />
  );
}
