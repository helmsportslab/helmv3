import type { Division, ProgramType } from '../../crm-config';

export interface ImportedCoach {
  name: string;
  title: string;
  email: string;
  school: string;
  conference: string;
  division: Division;
  program: ProgramType;
}
export interface ParsedFile {
  coaches: ImportedCoach[];
  /** Rows left out, each with why. */
  problems: string[];
}

export const DIVISIONS: ReadonlyArray<{ value: Division; label: string }> = [
  { value: 'D1', label: 'Division I' },
  { value: 'D2', label: 'Division II' },
  { value: 'D3', label: 'Division III' },
  { value: 'NAIA', label: 'NAIA' },
  { value: 'JUCO', label: 'JUCO' },
];

/** "D1", "Division I" or "DIII" as a division. Null for anything else, so the one picked in the form is used. */
export function divisionOf(raw: string): Division | null {
  const v = raw.trim().toUpperCase();
  const known = DIVISIONS.find((d) => d.value === v)?.value;
  if (known) return known;
  const level = /^(?:D|DIVISION)\s*(I{1,3}|[123])$/.exec(v)?.[1];
  if (!level) return null;
  return `D${level.startsWith('I') ? level.length : level}` as Division;
}

export function programOf(raw: string): ProgramType {
  const v = raw.toLowerCase();
  const women = v.includes('women');
  const men = /(^|[^o])men/.test(v);
  return men && !women ? 'mens' : women && !men ? 'womens' : 'both';
}

/** Rows of a CSV or of cells pasted from a spreadsheet. Quotes can hold commas, line breaks and doubled quotes. */
export function rowsOf(text: string): string[][] {
  const first = text.slice(0, text.search(/\r?\n|$/));
  const comma = first.includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === comma) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}

export function parseCoaches(text: string, fallback: Division): ParsedFile {
  const [head, ...rows] = rowsOf(text);
  if (!head || rows.length === 0) return { coaches: [], problems: ['It needs a row of column names and at least one coach.'] };
  const names = head.map((h) => h.toLowerCase());
  const at = (...words: string[]) => names.findIndex((h) => words.some((w) => h.includes(w)));
  const columns = {
    school: at('school', 'college', 'university'),
    name: names.findIndex((h) => h.includes('name') && !h.includes('school')) >= 0 ? names.findIndex((h) => h.includes('name') && !h.includes('school')) : at('coach'),
    conference: at('conference'),
    title: at('title', 'position'),
    email: at('email', 'e-mail'),
    program: at('program', 'gender'),
    division: at('division'),
  };
  if (columns.school < 0 || columns.name < 0) return { coaches: [], problems: ['It needs a “School” column and a “Coach Name” column.'] };

  const coaches: ImportedCoach[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    const cell = (column: number) => (column >= 0 ? row[column] ?? '' : '');
    const name = cell(columns.name);
    const school = cell(columns.school);
    const email = cell(columns.email);
    if (!name || !school) return void problems.push(`Row ${i + 2} has no ${!name ? 'name' : 'school'}.`);
    const key = (email || `${name}|${school}`).toLowerCase();
    if (seen.has(key)) return void problems.push(`Row ${i + 2}, ${name}, is in the file twice.`);
    seen.add(key);
    coaches.push({
      name,
      school,
      email,
      // A file with no titles is a list of head coaches. A blank title in one that has them is not known.
      title: columns.title < 0 ? 'Head Coach' : cell(columns.title),
      conference: cell(columns.conference) || 'Unknown',
      division: divisionOf(cell(columns.division)) ?? fallback,
      program: programOf(cell(columns.program)),
    });
    return undefined;
  });
  return { coaches, problems };
}
