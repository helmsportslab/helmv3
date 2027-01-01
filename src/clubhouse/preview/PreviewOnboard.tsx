'use client';

import { useMemo } from 'react';
import type { Draft } from '../screens/onboard/flow';
import { PLAN, type OnboardStep } from '../screens/onboard/logic';
import { Onboard } from '../screens/onboard/Onboard';
import { PREVIEW_ARRIVAL_PLAYER } from './fixtures-auth';
import { OnboardWritesContext, type OnboardWrites } from '../screens/onboard/writes-context';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A player partway through, and an assistant with a staff code: the design's own sample people, on a sample team. */
const THEO: Partial<Draft> = { intent: 'code', code: 'K7PQX4MN', kind: 'roster', teamName: 'Varsity Golf', first: 'Theo', last: 'Marchetti', grad: 2027, email: 'theo.marchetti@university.edu', hcp: -1.8, city: 'Austin', state: 'TX' };
const DANA: Partial<Draft> = { intent: 'code', code: 'S4VN8QRT', kind: 'staff', teamName: null, first: 'Dana', last: 'Whitfield', email: 'd.whitfield@university.edu' };
/** A new head coach, signed in already, partway through the program's questions. */
const MAYA: Partial<Draft> = {
  intent: 'program',
  accountMade: true,
  email: 'maya.reyes@university.edu',
  first: 'Maya',
  last: 'Reyes',
  prog: { org: 'Pine Needles University', division: 'D2', conference: 'Conference Carolinas', city: 'Southern Pines', state: 'NC', team: '', gender: 'womens', timezone: '' },
};
const JORDAN: Partial<Draft> = { intent: 'request', req: { who: 'ad', first: 'Jordan', last: 'Ellis', school: 'Oakmont University', coach: '', email: 'j.ellis@oakmont.edu', note: '' } };

/** What each step starts with, so the member card shows what the answers before it would have filled in. */
function seedFor(step: OnboardStep, who: string | undefined): Partial<Draft> {
  if (step === 'cprogram') return who === 'filled' ? MAYA : { ...MAYA, prog: { ...MAYA.prog!, org: '', division: '', conference: '', city: '', state: '' } };
  if (step === 'cprofile') return { ...MAYA, first: who === 'filled' ? 'Maya' : '', last: who === 'filled' ? 'Reyes' : '', title: who === 'filled' ? 'Head coach' : '' };
  if (step === 'cdone') return { ...MAYA, title: 'Head coach', teamCode: who === 'nocode' ? null : 'M4RT2KQ9' };
  if (step === 'rwho') return { intent: 'request' };
  if (step === 'rdetails') return { ...JORDAN, req: { ...JORDAN.req!, email: '' } };
  if (step === 'sent') return JORDAN;
  if (who === 'staff' || step === 'staffdone') {
    const after = step === 'staffdone';
    return { ...DANA, ...(step === 'name' ? { first: '', last: '' } : {}), ...(step === 'account' ? { email: '' } : {}), accountMade: after };
  }
  if (step === 'intro') return who === 'invite' ? { code: 'K7PQX4MN' } : {};
  if (step === 'code') return who === 'matched' ? { intent: 'code', code: 'K7PQX4MN', kind: 'roster', teamName: 'Varsity Golf' } : { intent: 'code' };
  const plan = PLAN.player;
  const i = plan.indexOf(step);
  const blank: Partial<Draft> = {};
  if (i <= plan.indexOf('name')) Object.assign(blank, { first: '', last: '' });
  if (i <= plan.indexOf('grad')) Object.assign(blank, { grad: null });
  if (i <= plan.indexOf('account')) Object.assign(blank, { email: '', hcp: null, city: '', state: '' });
  const after = i > plan.indexOf('account');
  // who=nocode: finished with no team code at all, the no-team screen.
  if (step === 'done' && who === 'nocode') return { ...THEO, accountMade: true, code: '', teamName: null, joinedTeam: null };
  return { ...THEO, ...blank, accountMade: after, ...(step === 'done' ? { joinedTeam: who !== 'joinfail' } : {}) };
}

/** The server calls, faked: `sim` makes the one it names fail the way the design draws it. */
function fakeWrites(sim: string | undefined, staff: boolean): OnboardWrites {
  return {
    async checkCode(code) {
      await wait(700);
      if (sim === 'network') return { kind: 'net' };
      if (code === 'K7PQX4MN') return { kind: 'ok', code: 'roster', teamName: 'Varsity Golf' };
      if (code === 'S4VN8QRT') return { kind: 'ok', code: 'staff', teamName: null };
      return { kind: 'bad' };
    },
    async createAccount(input) {
      await wait(900);
      if (sim === 'exists') return { ok: false, error: 'This email already has an account. Sign in, or use another email.' };
      if (sim === 'network') return { ok: false, error: 'Failed to fetch' };
      if (sim === 'breached') return { ok: false, error: 'Choose a stronger password. This one is too common or has appeared in a data breach.' };
      return input.kind === 'staff' ? { ok: true, redirectTo: '/golf/dashboard', staffJoined: true } : { ok: true, redirectTo: '/clubhouse-preview/onboard?step=game', staffJoined: false };
    },
    async finishPlayer() {
      await wait(900);
      if (sim === 'network') return { ok: false, error: 'Couldn’t reach GolfHelm. What you entered is kept. Try again.' };
      return { ok: true, joinedTeam: sim !== 'joinfail' };
    },
    async uploadPhoto(file) {
      await wait(700);
      if (sim === 'upload') return { ok: false, error: 'That photo didn’t upload. Try again, or skip it for now.' };
      return { ok: true, url: URL.createObjectURL(file) };
    },
    async finishCoach() {
      await wait(900);
      if (sim === 'network') return { ok: false, error: 'Couldn’t reach GolfHelm. What you entered is kept. Try again.' };
      if (sim === 'refused') return { ok: false, error: 'Couldn’t finish setting up your program. Give it another go.' };
      return { ok: true, joinCode: 'M4RT2KQ9' };
    },
    async sendRequest() {
      await wait(900);
      if (sim === 'network') return { ok: false, error: 'Your request didn’t send. Your details are still here. Try again.' };
      return { ok: true };
    },
    async firstUp() {
      await wait(500);
      if (sim === 'network') return { status: 'failed' };
      // A coach is never asked for a reply.
      return staff && PREVIEW_ARRIVAL_PLAYER.next.status === 'event' ? { ...PREVIEW_ARRIVAL_PLAYER.next, reply: null } : PREVIEW_ARRIVAL_PLAYER.next;
    },
    async askToJoin() {
      await wait(700);
      if (sim === 'network') return { ok: false, error: 'Your request didn’t send. Your code is still here. Try again.' };
      return { ok: true };
    },
  };
}

export function PreviewOnboard({ step, who, sim, hour }: { step: OnboardStep; who?: string; sim?: string; hour?: number }) {
  const writes = useMemo(() => fakeWrites(sim, step === 'staffdone'), [sim, step]);
  const seed = useMemo(() => seedFor(step, who), [step, who]);
  return (
    <OnboardWritesContext.Provider value={writes}>
      <Onboard start={step} seed={seed} preview fixedHour={hour} />
    </OnboardWritesContext.Provider>
  );
}
