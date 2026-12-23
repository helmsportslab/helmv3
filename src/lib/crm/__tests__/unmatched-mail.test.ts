import { describe, expect, it } from 'vitest';
import { addressOf, baseDomain, classifyUnmatched, domainOf } from '../unmatched-mail';

const kind = (from_address: string, subject: string | null = 'Hello', domains?: Set<string>) =>
  classifyUnmatched({ from_address, subject }, domains);

describe('classifyUnmatched', () => {
  it('reads the address out of a display name', () => {
    expect(addressOf('Pat Coach <Pat@Golf.Example.EDU>')).toBe('pat@golf.example.edu');
    expect(domainOf('Pat Coach <Pat@Golf.Example.EDU>')).toBe('golf.example.edu');
    expect(baseDomain('golf.athletics.example.edu')).toBe('example.edu');
    // A display name can pretend to be an address.
    expect(addressOf('"<coach@example.edu>" <someone@else.example.com>')).toBe('someone@else.example.com');
  });

  it('does not treat every British university or Texas school district as one school', () => {
    expect(baseDomain('sport.ed.ac.uk')).toBe('ed.ac.uk');
    expect(baseDomain('mail.austin.k12.tx.us')).toBe('austin.k12.tx.us');
    expect(baseDomain('uni.edu.au')).toBe('uni.edu.au');
  });

  it('keeps every .edu sender in view, automated-looking or not', () => {
    expect(kind('pat@example.edu')).toBe('school');
    expect(kind('noreply@example.edu')).toBe('school');
  });

  it('keeps mail from a school domain that is not .edu', () => {
    expect(kind('pat@exampleathletics.com', 'Hi', new Set(['exampleathletics.com']))).toBe('school');
  });

  it('keeps purchasing mail even though a system sent it', () => {
    expect(kind('noreply@purchasing.example.com', 'New Vendor Registration invitation')).toBe('school');
    expect(kind('support@procure.example.com', 'Purchase Order 1182')).toBe('school');
  });

  it.each([
    'no-reply@mail.instagram.com',
    'notifications@example.com',
    'google-noreply@example.com',
    'jess@mail.example.io',
    'jess@mkt.example.com',
    'jess@emails.example.com',
  ])('folds %s away', (from) => {
    expect(kind(from)).toBe('bulk');
  });

  it('treats an ordinary address as a person', () => {
    expect(kind('Jordan Lee <jordan.lee@example.com>', null)).toBe('person');
    expect(kind('newsome@example.com')).toBe('person');
  });
});
