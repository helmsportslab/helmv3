import { describe, expect, it } from 'vitest';
import { redactDiagnosticText } from '../redact-diagnostic-text';

/** Operator diagnostics reach Claude without emails or row ids (security review of #2988, M2). */
describe('redactDiagnosticText', () => {
  it('removes email addresses whole, masked ones included', () => {
    expect(redactDiagnosticText('reset failed for coach.smith+golf@uni.edu.au, then n***@example.com')).toBe(
      'reset failed for [email], then [email]',
    );
  });

  it('removes UUIDs in any case, inside paths and JSON too', () => {
    const text = 'player 6DB574A1-C72F-478A-95EE-44CD0BA3F107 /golf/dashboard/rounds/0b8f3c2e-1d4a-4c5b-9e6f-7a8b9c0d1e2f {"user_id":"11111111-2222-3333-4444-555555555555"}';
    expect(redactDiagnosticText(text)).toBe('player [id] /golf/dashboard/rounds/[id] {"user_id":"[id]"}');
  });

  it('leaves what diagnoses the error alone: messages, files, lines, versions, scoped packages, short hashes', () => {
    const text = [
      "TypeError: Cannot read properties of undefined (reading 'map')",
      '    at RoundCard (src/clubhouse/screens/rounds/RoundCard.tsx:42:17)',
      '    at node_modules/@sentry/nextjs/build/esm/index.js:10:2',
      'deploy dpl_8xK2 commit 587b57c00 react@19.2.0 next@16.1.0 code 23505',
    ].join('\n');
    expect(redactDiagnosticText(text)).toBe(text);
  });

  it('is safe on empty input', () => {
    expect(redactDiagnosticText('')).toBe('');
  });
});
