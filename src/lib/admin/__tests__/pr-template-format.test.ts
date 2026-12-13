import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePullRequestBody } from '@/lib/admin/pr-body-parser';

/**
 * The pull request template is read by three things that do not import it: Mission Control's parser
 * (pr-body-parser.ts matches five headings exactly), the builder/fixer pipeline (PR_PIPELINE.md's Handoff fields),
 * and the format guide (docs/operations/PR_FORMAT.md, owner decision 2026-12-13). This keeps the four in step.
 */
const ROOT = join(__dirname, '../../../..');
const TEMPLATE = readFileSync(join(ROOT, '.github/PULL_REQUEST_TEMPLATE.md'), 'utf8');
const GUIDE = readFileSync(join(ROOT, 'docs/operations/PR_FORMAT.md'), 'utf8');

/** The `## ` headings in order, outside comments. */
function headings(markdown: string): string[] {
  return markdown
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter((line) => line.startsWith('## '))
    .map((line) => line.slice(3).trim());
}

const PARSED = ['Summary', 'Partner-readable summary', 'Type of change', 'Area', 'Git Activity Timeline note'];

describe('the pull request template', () => {
  const found = headings(TEMPLATE);

  it('keeps the five headings Mission Control parses, each once', () => {
    for (const h of PARSED) expect(found.filter((f) => f === h)).toHaveLength(1);
  });

  it('keeps the full format, in order', () => {
    expect(found).toEqual([
      'Summary',
      'Partner-readable summary',
      'Type of change',
      'Area',
      'Risk level',
      'Git Activity Timeline note',
      'What changed',
      'Why this approach',
      'How it was verified',
      'Not verified and known failures',
      'Screenshots and evidence',
      'Risk and rollback',
      'Database and production',
      'Decisions',
      'Reviewer guide',
      'Follow-ups',
      'Checklist',
      'Handoff',
    ]);
  });

  it('keeps every Handoff field the pipeline names', () => {
    const handoff = TEMPLATE.slice(TEMPLATE.indexOf('## Handoff'));
    for (const field of ['Spec', 'Head SHA at handoff', 'Ran', 'Not run', 'Screenshots', 'Flags touched', 'Migrations', 'Feature doc to update', 'Open risks', 'Decisions', 'Do not touch']) {
      expect(handoff).toContain(`**${field}**`);
    }
  });

  it('offers type-of-change boxes the parser can read, unticked', () => {
    const block = TEMPLATE.slice(TEMPLATE.indexOf('## Type of change'), TEMPLATE.indexOf('## Area'));
    const boxes = block.split('\n').filter((l) => l.startsWith('- ['));
    expect(boxes.length).toBeGreaterThan(5);
    for (const b of boxes) expect(b).toMatch(/^- \[ \] \S/);
  });

  // The shape PR_FORMAT.md documents, question marks included: with a colon after "What was broken or missing", the
  // parser strips to the end of the text and shows the Summary as the problem.
  it('parses when filled in the documented shape', () => {
    const filled = TEMPLATE.replace('## Summary\n', '## Summary\n\nEvents stay on their day after a timezone change.\n')
      .replace(
        '## Partner-readable summary\n',
        '## Partner-readable summary\n\nWhat was broken or missing? Practices showed a day early. What changed? Events show in the team timezone. Why it matters? Demos show the right schedule.\n',
      )
      .replace('- [ ] Bug fix', '- [x] Bug fix')
      .replace('## Area\n', '## Area\n\ngolf · Clubhouse Calendar\n')
      .replace('## Git Activity Timeline note\n', '## Git Activity Timeline note\n\nCalendar events stay on the correct day.\n');
    const parsed = parsePullRequestBody(filled, 'fix(calendar): events stay on their day');
    expect(parsed.summary).toBe('Events stay on their day after a timezone change.');
    expect(parsed.problem).toBe('Practices showed a day early.');
    expect(parsed.fix).toContain('team timezone');
    expect(parsed.area).toBe('golf');
    expect(parsed.changeTypes).toEqual(['Bug fix']);
    expect(parsed.timelineNote).toBe('Calendar events stay on the correct day.');
  });

  it('parses an untouched template as empty, not as its guidance', () => {
    const parsed = parsePullRequestBody(TEMPLATE, 'chore: nothing');
    expect(parsed.summary).toBeNull();
    expect(parsed.partnerSummary).toBeNull();
    expect(parsed.timelineNote).toBeNull();
    expect(parsed.changeTypes).toEqual([]);
  });
});

describe('the format guide', () => {
  it('explains every template section', () => {
    const explained = GUIDE.split('\n')
      .filter((l) => l.startsWith('### '))
      .map((l) => l.slice(4).trim());
    for (const h of headings(TEMPLATE)) expect(explained).toContain(h);
  });

  it('names the headings Mission Control parses', () => {
    for (const h of PARSED) expect(GUIDE).toContain(`\`## ${h}\``);
  });
});
