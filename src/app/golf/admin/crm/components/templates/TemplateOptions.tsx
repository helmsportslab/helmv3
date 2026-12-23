import type { CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import { DESIGNS } from '@/lib/crm/email-designs';
import { STARTERS, type Starter } from '@/lib/crm/starter-templates';
import { designId, readyId } from '../email/what-to-write';
import { MOMENTS } from './template-words';

/** The templates as options, grouped as they are on the shelf. */
export function TemplateOptions({ templates = [] }: { templates?: readonly CrmEmailTemplate[] }) {
  return MOMENTS.map((p) => {
    const rows = templates.filter((t) => p.purposes.includes(t.category));
    return rows.length > 0 && <optgroup key={p.id} label={p.label}>{rows.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>;
  });
}

/** The ready-written ones by moment, then the designed ones. */
export function ReadyOptions({ except }: { /** Offered somewhere else in the menu. */ except?: Starter }) {
  return (
    <>
      {MOMENTS.map((p) => {
        const rows = STARTERS.filter((s) => s !== except && p.purposes.includes(s.category));
        return rows.length > 0 && <optgroup key={p.id} label={`Ready-written: ${p.label}`}>{rows.map((s) => <option key={s.id} value={readyId(s)}>{s.name}</option>)}</optgroup>;
      })}
      <optgroup label="Designed">{DESIGNS.map((d) => <option key={d.id} value={designId(d)}>{d.name}</option>)}</optgroup>
    </>
  );
}
