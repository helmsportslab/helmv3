import { getMetricDefinition, isGolfMetricId } from '@/lib/golf/metrics/display-registry';

/**
 * A goal's name as a person would say it. Some goals were saved with a stat's id for a title, and the notice went out reading
 * "sg_putting: you hit the target." Every id in the title becomes that stat's name; a title that is only an id we don't know
 * reads "Your goal".
 */
export function goalNoticeName(title: string | null | undefined): string {
  const said = title?.trim() ?? '';
  if (!said) return 'Your goal';
  if (isGolfMetricId(said)) return getMetricDefinition(said).label;
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(said)) return 'Your goal';
  return said.replace(/[a-z0-9]+(?:_[a-z0-9]+)+/gi, (id) => (isGolfMetricId(id) ? getMetricDefinition(id).label : id.replace(/_/g, ' ')));
}
