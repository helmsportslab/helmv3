/**
 * PRAC-C52: a practice group's name as a person reads it. The builder names groups with a letter ("A"), a saved group or an older plan
 * can carry the whole name ("Group A"): both read "Group A", never "Group Group A".
 */
export function groupLabel(name: string): string {
  const said = name.trim();
  return /^group\b/i.test(said) ? said : `Group ${said}`;
}
