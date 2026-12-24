import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { APPLE_KINDS, KEPT_DATA, type AppleDataKind } from '../kept-data';

/** The privacy page, Apple's label and the store guide all say what `KEPT_DATA` says (App Review Guidelines 5.1.1(i)). */

const read = (file: string) => readFileSync(path.resolve(process.cwd(), file), 'utf8');
const sorted = (values: Iterable<string>) => [...new Set(values)].sort();

/** How App Store Connect words each kind, as section 7 of the store guide lists them. */
const STORE_NAMES: Record<AppleDataKind, string> = {
  Name: 'Contact Info > Name',
  EmailAddress: 'Contact Info > Email Address',
  PhoneNumber: 'Contact Info > Phone Number',
  UserID: 'Identifiers > User ID',
  DeviceID: 'Identifiers > Device ID',
  EmailsOrTextMessages: 'User Content > Emails or Text Messages',
  PhotosorVideos: 'User Content > Photos or Videos',
  AudioData: 'User Content > Audio Data',
  OtherUserContent: 'User Content > Other User Content',
  CustomerSupport: 'User Content > Customer Support',
  Contacts: 'Contacts > Contacts',
  CoarseLocation: 'Location > Coarse Location',
  CrashData: 'Diagnostics > Crash Data',
  PerformanceData: 'Diagnostics > Performance Data',
  OtherDiagnosticData: 'Diagnostics > Other Diagnostic Data',
  ProductInteraction: 'Usage Data > Product Interaction',
  OtherDataTypes: 'Other Data',
};

/** Tables with such a column that hold nothing about a person's contact, school or device, and why. */
const NOT_PERSONAL: Record<string, string> = {
  baseball_box_score_pitching: 'ip is innings pitched',
  baseball_player_season_stats: 'ip is innings pitched',
  baseball_coach_recruiting_philosophy: 'a wanted minimum, not a person’s grade',
  baseball_player_percentiles: 'where a grade ranks, not the grade',
  admin_allowlist: 'our own staff',
  golf_travel_itineraries: 'the hotel’s phone number',
};

/** Columns that hold contact details, grades, a place or a device. */
const PERSONAL_COLUMN = /^\s+"(?:\w+_)?(?:email|phone|user_agent|ip|ip_address|latitude|longitude|gpa|high_school_name)" /;

function tablesWithPersonalColumns(): string[] {
  const found: string[] = [];
  for (const area of ['golf', 'baseball', 'lifting', 'shared']) {
    const dir = `supabase/schemas/${area}`;
    for (const file of readdirSync(path.resolve(process.cwd(), dir)).filter((f) => f.includes('tables'))) {
      let table: string | null = null;
      for (const line of read(`${dir}/${file}`).split('\n')) {
        const open = /^CREATE TABLE (?:IF NOT EXISTS )?"public"\."(\w+)"/.exec(line);
        if (open) table = open[1]!;
        else if (line.startsWith(')')) table = null;
        else if (table && PERSONAL_COLUMN.test(line)) found.push(table);
      }
    }
  }
  return sorted(found);
}

describe('the list of personal data we keep', () => {
  it("matches the kinds Apple's label declares", () => {
    const label = [...read('ios/App/App/PrivacyInfo.xcprivacy').matchAll(/<key>NSPrivacyCollectedDataType<\/key>\s*<string>NSPrivacyCollectedDataType(\w+)<\/string>/g)];
    expect(sorted(label.map((m) => m[1]!))).toEqual(sorted(APPLE_KINDS));
  });

  it('matches the kinds the store guide lists', () => {
    const section = read('ios/appstore/SUBMISSION.md').split('\n## 7.')[1]!.split('\n## 8.')[0]!;
    const rows = [...section.matchAll(/^\| ([^|]+?) \|/gm)].map((m) => m[1]!).filter((name) => name !== 'App Store Connect type' && !name.startsWith('---'));
    expect(sorted(rows)).toEqual(sorted(APPLE_KINDS.map((kind) => STORE_NAMES[kind])));
  });

  it('names only tables that exist', () => {
    const types = read('src/lib/types/database.ts');
    const missing = KEPT_DATA.flatMap((d) => d.tables).filter((t) => !new RegExp(`^ {6}${t}: \\{`, 'm').test(types));
    expect(missing).toEqual([]);
  });

  it('covers every table with contact details, grades, a place or a device in it', () => {
    const tables = tablesWithPersonalColumns();
    expect(tables).toContain('golf_players'); // the reader works
    const listed = new Set(KEPT_DATA.flatMap((d) => d.tables));
    expect(tables.filter((t) => !listed.has(t) && !NOT_PERSONAL[t])).toEqual([]);
  });

  it('answers what, why, who and how long for each kind', () => {
    for (const d of KEPT_DATA) for (const line of [d.title, d.holds, d.why, d.seenBy, d.keptFor]) expect(line.trim(), d.id).not.toBe('');
  });
});
