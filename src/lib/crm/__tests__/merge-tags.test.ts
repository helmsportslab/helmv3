import { describe, it, expect } from 'vitest';
import { mergeTags, MERGE_TOKENS, personName, tagsIn, type Recipient } from '../merge-tags';

// What every coach reads in place of a {detail}, whichever way the email is sent.
const FULL: Recipient = {
  id: 'c1',
  email: 'coach@school.edu',
  name: 'Pat Q. Rivers',
  title: 'Head Coach',
  school: 'State University',
  conference: 'ODAC',
  division: 'D3',
  program: 'mens',
  team_size: 9,
  current_software: 'Spreadsheets',
  competitor: 'Clippd',
};
const BARE: Recipient = { id: 'c', email: 'e@x.edu', name: 'A B' };

describe('personName', () => {
  it.each([
    ['Alex Reed', 'Alex', 'Reed'],
    ['  Alex   Reed ', 'Alex', 'Reed'],
    ['Alex Jordan Reed', 'Alex', 'Reed'],
    ['Alex Q. Reed', 'Alex', 'Reed'],
    ['Dr. Alex Reed', 'Alex', 'Reed'],
    ['Alex Reed, Ph.D.', 'Alex', 'Reed'],
    ['Alex Reed Jr.', 'Alex', 'Reed'],
    ['Alex Reed, II', 'Alex', 'Reed'],
    ['Alex Reed CSCS', 'Alex', 'Reed'],
    ["Alex Reed '25M", 'Alex', 'Reed'],
    ['Alex (Lex) Reed Jr.', 'Alex', 'Reed'],
    ['Alex "The Hammer" Reed', 'Alex', 'Reed'],
    ['A. Jordan Reed III', 'Jordan', 'Reed'],
    ['Alex Van Reed', 'Alex', 'Van Reed'],
    ['Alex De Los Reyes', 'Alex', 'De Los Reyes'],
    ['Alex da Silva', 'Alex', 'da Silva'],
    ['Cher', 'Cher', 'Cher'],
    ['', '', ''],
  ])('reads %j as %j %j', (full, first, last) => {
    expect(personName(full)).toEqual({ first, last });
  });
});

describe('mergeTags', () => {
  it('fills in all 12 details', () => {
    const out = mergeTags(MERGE_TOKENS.map((t) => `{${t}}`).join('~'), FULL);
    expect(out).toBe(
      ['Pat Q. Rivers', 'Pat', 'Rivers', 'coach@school.edu', 'Head Coach',
       'State University', 'ODAC', 'D3', 'mens', '9', 'Spreadsheets', 'Clippd'].join('~'),
    );
  });

  it('never writes "null", "undefined" or "Unknown" to a coach', () => {
    const all = MERGE_TOKENS.map((t) => `{${t}}`).join(',');
    expect(mergeTags(all, BARE)).not.toMatch(/undefined|null/);
    expect(mergeTags('{conference}', { ...FULL, conference: 'Unknown' })).toBe('');
    expect(mergeTags('{team_size}', { ...FULL, team_size: 0 })).toBe('0');
    expect(mergeTags('{team_size}', { ...FULL, team_size: null })).toBe('');
  });

  it('never greets someone with a piece of their email address', () => {
    const form: Recipient = { ...BARE, email: 'new.person@another.edu', name: 'new.person', school: 'another' };
    expect(mergeTags('Hi Coach {last_name|}, about {school|your program}', form)).toBe('Hi Coach, about your program');
    expect(mergeTags('{name|Coach}', { ...form, name: 'new.person@another.edu' })).toBe('Coach');
    // A real name that happens to match is kept.
    expect(mergeTags('{last_name} at {school}', { ...form, email: 'reed@lakeside.edu', name: 'Reed', school: 'Lakeside' })).toBe('Reed at Lakeside');
  });

  it('uses the words after | when the coach has no such detail', () => {
    expect(mergeTags('programs in {conference|your conference}', FULL)).toBe('programs in ODAC');
    expect(mergeTags('programs in {conference|your conference}', BARE)).toBe('programs in your conference');
    expect(mergeTags('{conference|}', BARE)).toBe('');
  });

  it('leaves anything it does not know as written', () => {
    expect(mergeTags('{unsubscribe_url} {nickname} {color: red}', FULL)).toBe('{unsubscribe_url} {nickname} {color: red}');
  });

  it('does not fill in a detail that came out of another one', () => {
    expect(mergeTags('{name}', { ...FULL, name: '{email} $& Rivers' })).toBe('{email} $& Rivers');
  });

  it('escapes the details in HTML, and only the details', () => {
    expect(mergeTags('<b>{school}</b>', { ...FULL, school: 'A&M <script>' }, { html: true })).toBe('<b>A&amp;M &lt;script&gt;</b>');
  });

  it('handles empty input', () => {
    expect(mergeTags('', FULL)).toBe('');
  });
});

it('lists the details a text fills in', () => {
  expect(tagsIn('Hi {first_name}, {conference|your conference}')).toEqual([
    { token: 'first_name', otherwise: null },
    { token: 'conference', otherwise: 'your conference' },
  ]);
});
