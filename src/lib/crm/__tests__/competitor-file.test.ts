import { describe, expect, it } from 'vitest';
import { readResearchFile } from '../competitor-file';

const product = { id: 'rival', name: 'Rival', short_name: 'Rival', company: null, kind: 'app', closeness: 4, price_line: null, profile: {} };
const proof = {
  competitor_id: 'rival', school_name: 'State', division: 'D1', program: 'mens', summary: 'A page says so.', evidence_type: 'press', evidence_on: '2026-05-01', evidence_exact: 'month',
  evidence_date_text: 'May 2026', status: 'current', confidence: 'high', source_url: 'https://example.edu', page_opened: true,
};
const file = (over: object = {}) => JSON.stringify({ version: 1, products: [product], proofs: [proof], ...over });
const errorOf = (text: string) => { const read = readResearchFile(text); return 'error' in read ? read.error : null; };

describe('readResearchFile', () => {
  it('reads a good file', () => {
    expect(errorOf(file())).toBeNull();
  });

  it('says what is wrong with any other', () => {
    expect(errorOf('name,school')).toContain('isn’t a research file');
    expect(errorOf('[]')).toContain('isn’t a research file');
    expect(errorOf(file({ version: 2 }))).toContain('version');
    expect(errorOf(file({ proofs: [] }))).toContain('proofs');
    expect(errorOf(file({ proofs: [proof, { ...proof, status: 'maybe' }] }))).toContain('row 2 of proofs, status');
    expect(errorOf(file({ products: [product, product] }))).toContain('same id');
    expect(errorOf(file({ proofs: [{ ...proof, competitor_id: 'other' }] }))).toContain('“other”');
  });

  it('refuses a date that would break the view for every school', () => {
    expect(errorOf(file({ proofs: [{ ...proof, evidence_on: null, evidence_exact: null, evidence_date_text: 'undated (live 2026-02-31)' }] }))).toContain('doesn’t exist');
    expect(errorOf(file({ proofs: [{ ...proof, evidence_exact: null }] }))).toContain('neither');
  });
});
