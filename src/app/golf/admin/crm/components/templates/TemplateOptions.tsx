import type { CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import { PURPOSES } from './template-words';

/** The templates as options, grouped by what they're for. */
export function TemplateOptions({ templates = [] }: { templates?: readonly CrmEmailTemplate[] }) {
  return PURPOSES.map((p) => {
    const rows = templates.filter((t) => t.category === p.id);
    return rows.length > 0 && <optgroup key={p.id} label={p.label}>{rows.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>;
  });
}
