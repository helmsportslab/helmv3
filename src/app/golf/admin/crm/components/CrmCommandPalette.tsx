'use client';

/** Search, from the top bar or ⌘K: a coach, a school, a list, a tab, or something to do. */
import { useMemo, useRef, useState } from 'react';
import { Command } from 'cmdk';
import { IconSearch, IconX } from '@/components/icons';
import { IconButton } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { CRM_ICON_ACTION_CLASS } from '../page-contracts';
import { count } from './results/numbers';
import { CrmAvatar } from './shell/parts';

interface FoundCoach { id: string; name: string; school: string; email?: string | null }

interface CrmCommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  destinations: Array<{ id: string; label: string }>;
  onNavigate: (id: string) => void;
  onNewCoach: () => void;
  onCompose: () => void;
  onImport: () => void;
  coaches: FoundCoach[];
  onSelectCoach: (id: string) => void;
  onOpenSchool: (school: string) => void;
  lists: ReadonlyArray<{ id: string; name: string; count: number | null }>;
  onOpenList: (id: string) => void;
}

/** The best matches first: a name that starts with it, then a word in it that does, then anywhere. */
export function findCoaches<C extends FoundCoach>(coaches: readonly C[], typed: string, limit = 8): C[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found: Array<{ coach: C; rank: number }> = [];
  for (const coach of coaches) {
    const name = coach.name.toLowerCase();
    const all = `${name} ${coach.school.toLowerCase()} ${coach.email?.toLowerCase() ?? ''}`;
    if (!words.every((w) => all.includes(w))) continue;
    const first = words[0]!;
    found.push({ coach, rank: name.startsWith(first) ? 0 : name.includes(` ${first}`) ? 1 : coach.school.toLowerCase().startsWith(first) ? 2 : 3 });
  }
  return found.sort((a, b) => a.rank - b.rank || a.coach.name.localeCompare(b.coach.name)).slice(0, limit).map((f) => f.coach);
}

/** Schools whose name has every word that was typed, each with how many coaches it has. */
export function findSchools(coaches: readonly FoundCoach[], typed: string, limit = 4): Array<{ school: string; coaches: number }> {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found = new Map<string, number>();
  for (const { school } of coaches) if (words.every((w) => school.toLowerCase().includes(w))) found.set(school, (found.get(school) ?? 0) + 1);
  const starts = (school: string) => Number(!school.toLowerCase().startsWith(words[0]!));
  return [...found].sort(([a], [b]) => starts(a) - starts(b) || a.localeCompare(b)).slice(0, limit).map(([school, n]) => ({ school, coaches: n }));
}

export function CrmCommandPalette(props: CrmCommandPaletteProps) {
  // Mounted only while it is open, so it starts empty and searches nothing in the background.
  return props.open ? <Palette {...props} /> : null;
}

function Palette({ onOpenChange, destinations, onNavigate, onNewCoach, onCompose, onImport, coaches, onSelectCoach, onOpenSchool, lists, onOpenList }: CrmCommandPaletteProps) {
  const [typed, setTyped] = useState('');
  // A phone's dialogs keep the keyboard down when they open. This one is only for typing in.
  const field = useRef<HTMLInputElement>(null);
  const people = useMemo(() => findCoaches(coaches, typed), [coaches, typed]);
  const schools = useMemo(() => findSchools(coaches, typed), [coaches, typed]);
  const has = (label: string) => label.toLowerCase().includes(typed.trim().toLowerCase());
  const actions = [
    { label: 'Add a coach', run: onNewCoach },
    { label: 'Email coaches', run: onCompose },
    { label: 'Import coaches', run: onImport },
  ].filter((a) => has(a.label));
  const places = destinations.filter((d) => has(d.label));
  // Only once something is typed: the menu beside it already lists them.
  const found = typed.trim() ? lists.filter((l) => has(l.name)) : [];
  const pick = (run: () => void) => () => { onOpenChange(false); run(); };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} onOpenAutoFocus={(e) => { e.preventDefault(); field.current?.focus(); }} className="crm-findbox">
        <DialogTitle className="sr-only">Search the CRM</DialogTitle>
        <Command label="Search the CRM" loop shouldFilter={false} className="crm-find">
          <div className="crm-find__field">
            <IconSearch size={18} className="shrink-0 text-text-tertiary" aria-hidden />
            <Command.Input ref={field} value={typed} onValueChange={setTyped} placeholder="Coach, school or tab" />
            <IconButton variant="default" onClick={() => onOpenChange(false)} aria-label="Close" className={CRM_ICON_ACTION_CLASS}><IconX size={18} aria-hidden /></IconButton>
          </div>
          <Command.List>
            <Command.Empty>Nothing matches “{typed.trim()}”.</Command.Empty>
            {people.length > 0 && (
              <Command.Group heading="Coaches">
                {people.map((c) => (
                  <Command.Item key={c.id} value={`coach ${c.id}`} onSelect={pick(() => onSelectCoach(c.id))}>
                    <CrmAvatar name={c.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{c.name}</span>
                      <span className="crm-row-line">{[c.school, c.email].filter(Boolean).join(', ')}</span>
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            {schools.length > 0 && (
              <Command.Group heading="Schools">
                {schools.map((s) => (
                  <Command.Item key={s.school} value={`school ${s.school}`} onSelect={pick(() => onOpenSchool(s.school))}>
                    <span className="min-w-0 flex-1 truncate">{s.school}</span>
                    <span className="crm-row-when">{count(s.coaches, 'coach', 'coaches')}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            {found.length > 0 && (
              <Command.Group heading="Lists">
                {found.map((l) => (
                  <Command.Item key={l.id} value={`list ${l.id}`} onSelect={pick(() => onOpenList(l.id))}>
                    <span className="min-w-0 flex-1 truncate">{l.name}</span>
                    {l.count !== null && <span className="crm-row-when">{count(l.count, 'coach', 'coaches')}</span>}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            {places.length > 0 && (
              <Command.Group heading="Go to">
                {places.map((d) => <Command.Item key={d.id} value={`tab ${d.id}`} onSelect={pick(() => onNavigate(d.id))}>{d.label}</Command.Item>)}
              </Command.Group>
            )}
            {actions.length > 0 && (
              <Command.Group heading="Do">
                {actions.map((a) => <Command.Item key={a.label} value={`do ${a.label}`} onSelect={pick(a.run)}>{a.label}</Command.Item>)}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
