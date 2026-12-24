import type { ChHubFile, ChTeamHub } from '../../data/hub';

/** What a landed change to a file shows until the page has read again: its name, who can open it, or its folder. */
export interface ChHubFileEdit {
  title?: string;
  isPublic?: boolean;
  folder?: string;
}

type Folders = ChTeamHub['documents']['folders'];

/** The folders as the coach left them: deleted files out, changed files as changed, each listed under its folder now. */
export function regroup(folders: Folders, gone: ReadonlySet<string>, edits: ReadonlyMap<string, ChHubFileEdit>): Folders {
  const out = new Map<string, ChHubFile[]>(folders.map((f) => [f.name, []]));
  for (const f of folders) {
    for (const d of f.files) {
      if (gone.has(d.id)) continue;
      const { folder = f.name, ...change } = edits.get(d.id) ?? {};
      out.set(folder, [...(out.get(folder) ?? []), { ...d, ...change }]);
    }
  }
  return [...out].map(([name, files]) => ({ name, files })).filter((f) => f.files.length);
}
