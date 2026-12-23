/**
 * The App Review credentials file: outside the repo, mode 600, one line per login. Passwords never go to stdout or a
 * log; this file is the only place they are written. A later run reuses the passwords it finds here, so the logins
 * App Store Connect was given keep working after a re-run.
 */
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { ReviewAccount } from './plan';

export const AUDIT_ROOT = path.join(homedir(), 'helm-audit-runs');
const DIR_SUFFIX = '-app-review-accounts';

export function credentialsPath(realToday: string, projectRef: string, root = AUDIT_ROOT): string {
  return path.join(root, `${realToday}${DIR_SUFFIX}`, `credentials-${projectRef}.txt`);
}

/** email -> password from a credentials file's text. */
export function parseCredentials(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split('\n')) {
    const m = /^\s*(coach|player|delete)\s+(\S+@\S+)\s+(\S+)\s*$/.exec(line);
    if (m) out.set(m[2]!.toLowerCase(), m[3]!);
  }
  return out;
}

export function formatCredentials(opts: { projectRef: string; teamName: string; writtenAt: string; accounts: ReviewAccount[]; passwords: Map<string, string> }): string {
  const lines = [
    `# GolfHelm App Review logins, project ${opts.projectRef}, written ${opts.writtenAt}`,
    `# Team: ${opts.teamName}. Do not commit or paste this file anywhere but App Store Connect.`,
    '# role    email                                       password',
  ];
  for (const a of opts.accounts.filter((x) => x.handedToReview)) {
    lines.push(`${a.key.padEnd(8)} ${a.email.padEnd(43)} ${opts.passwords.get(a.email) ?? ''}`);
  }
  return `${lines.join('\n')}\n`;
}

/** The newest earlier credentials file for this project, if any. */
export function findPreviousCredentials(projectRef: string, root = AUDIT_ROOT): Map<string, string> {
  if (!existsSync(root)) return new Map();
  const dirs = readdirSync(root).filter((d) => d.endsWith(DIR_SUFFIX)).sort().reverse();
  for (const d of dirs) {
    const file = path.join(root, d, `credentials-${projectRef}.txt`);
    if (existsSync(file)) return parseCredentials(readFileSync(file, 'utf8'));
  }
  return new Map();
}

export function writeCredentials(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, text, { mode: 0o600 });
  chmodSync(file, 0o600);
}
