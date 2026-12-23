/**
 * scripts/db/staging.mjs and status.mjs — the rules that decide what is sent to staging and what a person is told to
 * apply. No database: the ledgers are sets of versions.
 */
import { describe, expect, it } from 'vitest';

import { buildStagingBody, missingOnStaging, PRODUCTION_REF, STAGING_REF, stagingWriteArgs } from '../db/staging.mjs';
import { classify } from '../db/status.mjs';

const APPLIED = '20260101000000_applied.sql';
const BEHIND = '20260102000000_applied_not_on_staging.sql';
const HELD = '20260103000000_held.sql';
const OBSOLETE = '20260104000000_obsolete.sql';
const NEW = '20260105000000_new.sql';
const OLD = '20260106000000_old.sql';
const files = [APPLIED, BEHIND, HELD, OBSOLETE, NEW, OLD];
const versions = (...names) => new Set(names.map((name) => name.slice(0, 14)));
const heldText = [
  `| \`${HELD}\` | **HOLD — owner** | why | date |`,
  `| \`${OBSOLETE}\` | **OBSOLETE** | why | date |`,
  `| \`${OLD.slice(0, 14)}\` | \`old\` | **SUPERSEDED** | why |`,
].join('\n');

describe('bringing staging up to production', () => {
  it('sends only what production has and staging does not, never a held or unapplied file', () => {
    expect(missingOnStaging(files, versions(APPLIED, BEHIND), versions(APPLIED))).toEqual([BEHIND]);
    expect(missingOnStaging(files, versions(APPLIED), versions(APPLIED, HELD))).toEqual([]);
  });

  it('writes to staging and nothing else', () => {
    const args = stagingWriteArgs('/tmp/body.sql');
    expect(args.filter((arg) => arg.startsWith('--remote'))).toEqual([`--remote=${STAGING_REF}`]);
    expect(args.join(' ')).not.toContain(PRODUCTION_REF);
  });

  it('asserts every VERIFY query after the file and its ledger row, inside the same body', () => {
    const body = buildStagingBody(NEW, '-- VERIFY: select 1 where true;\n-- VERIFY: select 2 where true;\ncreate table x (id int);\n');
    expect(body.indexOf('create table x')).toBeLessThan(body.indexOf('insert into supabase_migrations.schema_migrations'));
    expect(body.indexOf('insert into supabase_migrations.schema_migrations')).toBeLessThan(body.indexOf('do $helm_verify$'));
    expect(body.match(/if not exists \(select \d where true\) then raise exception/g)).toHaveLength(2);
    expect(body).not.toMatch(/\bcommit\s*;/i);
  });

  it('refuses a file it could not check', () => {
    expect(() => buildStagingBody(NEW, 'select 1;')).toThrow(/no -- VERIFY: block/);
  });
});

describe('db:status', () => {
  const run = (production, staging = production) => classify({ files, production, staging, heldText });

  it('puts every file in one group', () => {
    const s = run(versions(APPLIED, BEHIND));
    expect(s).toMatchObject({ applied: [APPLIED, BEHIND], waiting: [HELD], never: [OBSOLETE], ready: [NEW], explained: [OLD], staleHolds: [], stagingMissing: [] });
  });

  it('reports a row still marked HOLD for a file production has', () => {
    const s = run(versions(APPLIED, BEHIND, HELD));
    expect(s.staleHolds).toEqual([HELD]);
    expect(s.waiting).toEqual([]);
  });

  it('reports staging falling behind', () => {
    expect(run(versions(APPLIED, BEHIND), versions(APPLIED)).stagingMissing).toEqual([BEHIND]);
  });
});
