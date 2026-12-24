'use client';

import { IconChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { TABLE_COLUMNS, type TableView } from './table-view';

/** Grouping, row height and columns in one place, instead of a control for each above the table. */
export function TableViewMenu({ view, onChange, grouping = true }: {
  view: TableView;
  onChange: (next: Partial<TableView>) => void;
  /** Off where the list is already grouped, by conference. */
  grouping?: boolean;
}) {
  // Several boxes are often ticked in a row, so ticking one keeps the menu open.
  const stay = (e: Event) => e.preventDefault();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className={cn(CRM_SECONDARY_ACTION_CLASS, 'gap-1.5 px-3')}>View <IconChevronDown size={14} aria-hidden /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="crm-menu">
        {grouping && <DropdownMenuCheckboxItem checked={view.bySchool} onSelect={stay} onCheckedChange={(on) => onChange({ bySchool: on === true })}>Group by school</DropdownMenuCheckboxItem>}
        <DropdownMenuCheckboxItem checked={view.compact} onSelect={stay} onCheckedChange={(on) => onChange({ compact: on === true })}>Compact rows</DropdownMenuCheckboxItem>
        <DropdownMenuSeparator className="max-lg:hidden" />
        <DropdownMenuLabel className="max-lg:hidden">Columns</DropdownMenuLabel>
        {TABLE_COLUMNS.map((c) => (
          <DropdownMenuCheckboxItem
            key={c.id}
            checked={view.columns.includes(c.id)}
            onSelect={stay}
            onCheckedChange={(on) => onChange({ columns: TABLE_COLUMNS.map((x) => x.id).filter((id) => (id === c.id ? on === true : view.columns.includes(id))) })}
            className="max-lg:hidden"
          >
            {c.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
