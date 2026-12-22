import type { CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import { MOMENTS } from './template-words';

/** The templates as options, grouped as they are on the shelf. */
export function TemplateOptions({ templates = [] }: { templates?: readonly CrmEmailTemplate[] }) {
  return MOMENTS.map((p) => {
    const rows = templates.filter((t) => p.purposes.includes(t.category));
    return rows.length > 0 && <optgroup key={p.id} label={p.label}>{rows.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>;
  });
}
