'use client';

import { AnimatePresence, m, useIsPresent } from 'motion/react';
import { ChevronRight } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { Icon } from '../../../ui/Icon';
import { InlineNotice } from '../../../ui/Notices';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { chFade } from '../../../lib/motion';
import { chMotionModeNow, useChMotionMode, type ChMotionMode } from '../../../lib/reduced-motion';
import { initials } from '../../../lib/format';
import { chTrail } from '../../../lib/track';
import { CH_POP_TWEEN, CH_PUSH_TWEEN, CH_UNDERLAY_SHIFT, PhoneTop, usePhoneStackHistory } from '../../../shell/phone-chrome';
import { SECTIONS, shownHandicapIndex, type ChDevice, type ChSettingsData, type ChSettingsSection, type ChSettingsWrites } from '../model';
import { SECTION_ICON, SECTION_SUMMARY } from '../section-look';
import { useAppVersion, useReportProblem, useSignOut } from '../hooks';
import { AccountPhone, EmailSheet, PasswordSheet, ProfileSheet } from './AccountPhone';
import { CoachHelmPhone } from './CoachHelmPhone';
import { GolfPhone } from './GolfPhone';
import { NotificationsPhone } from './NotificationsPhone';
import { PreferencesPhone } from './PreferencesPhone';
import { TeamPhone } from './TeamPhone';
import { HeldSheetsContext, type ChHeldSheet } from './sheets';
import { ActionRow, Group, InfoRow, LinkRow, NavRow } from './ui';
import { canvasScrollNow } from '../../../lib/smooth-scroll';
import { poppedByUA } from '../../../lib/ua-pop';
import { GlanceFigures, sectionNow } from '../widgets';
import { LargeTitle } from '../../../ui/LargeTitle';

/**
 * The push (CH-8609; MO-12, owner pick 2026-12-03): a section rides the shell's own drill-in, as a route push does. It
 * comes in from the right edge over 520 ms on the iOS curve while the list draws back 30% under the push's 0.075 dim
 * (CH_PUSH_TWEEN, CH_UNDERLAY_SHIFT, --ch-push-dim), and Back pops it off to the right over 312 ms on the same curve as
 * the list comes back and its dim lifts (CH_POP_TWEEN). Under Reduce Motion the two pages crossfade over 180 ms; with
 * Animations off, or for a pop the native back-swipe already drew, they swap at once. Transform and opacity only.
 */
export type SettingsWay = 'push' | 'pop' | 'fade' | 'none';

/** The move for a change of page: `dir` 1 a push, -1 Back, 0 a pop iOS already drew. */
export function settingsWay(dir: 1 | -1 | 0, mode: ChMotionMode): SettingsWay {
  if (mode === 'off' || dir === 0) return 'none';
  if (mode === 'fade') return 'fade';
  return dir === 1 ? 'push' : 'pop';
}

// Transform strings rather than framer's x, so the slide runs on the compositor and a section's first render can't
// stall it (motion audit 2026-10-12).
const AT = 'translateX(0%)';
const OFF = 'translateX(100%)';
/** The list drawn back under a section, as the page beneath a route push is (UIKit's 30%). */
const BACK = `translateX(${-CH_UNDERLAY_SHIFT * 100}%)`;
const NOW = { duration: 0 };
const timingOf = (w: SettingsWay) => (w === 'push' ? CH_PUSH_TWEEN : w === 'pop' ? CH_POP_TWEEN : w === 'fade' ? chFade('fade') : NOW);

/** A page of the stack: the section arriving (push) or leaving (pop), the list drawn back (push) or returning (pop). */
export const SETTINGS_PUSH = {
  enter: (w: SettingsWay) => ({ transform: w === 'push' ? OFF : w === 'pop' ? BACK : AT, opacity: w === 'fade' ? 0 : 1 }),
  shown: (w: SettingsWay) => ({ transform: AT, opacity: 1, transition: timingOf(w) }),
  leave: (w: SettingsWay) => ({ transform: w === 'push' ? BACK : w === 'pop' ? OFF : AT, opacity: w === 'push' || w === 'pop' ? 1 : 0, transition: timingOf(w) }),
};

/** The dim over the list (a veil whose opacity moves, as the route push's is): in as it draws back, out as it returns. */
export const SETTINGS_DIM = {
  enter: (w: SettingsWay) => ({ opacity: w === 'pop' ? 1 : 0 }),
  shown: (w: SettingsWay) => ({ opacity: 0, transition: w === 'pop' ? CH_POP_TWEEN : NOW }),
  leave: (w: SettingsWay) => (w === 'push' ? { opacity: 1, transition: CH_PUSH_TWEEN } : { opacity: 0, transition: NOW }),
};

/**
 * The move under way, read by every page of the stack, the one leaving included: AnimatePresence keeps the leaving page
 * as it last rendered, so its dim would resolve its exit from a stale move; a context reaches it all the same.
 */
const WayContext = createContext<SettingsWay>('none');

/**
 * One page of the stack (the list, or a section) in its CH-8609 move. While it leaves it is hidden from assistive tech
 * and out of the focus order, as `Swap`'s leaving copy is, so only the page arriving is read. The ref reaches the
 * element for AnimatePresence's popLayout, which lifts the leaving page out of flow.
 */
function PushPage({ ref, sub, onLanded, children }: { ref?: Ref<HTMLDivElement>; sub: boolean; onLanded: () => void; children: ReactNode }) {
  const present = useIsPresent();
  const way = useContext(WayContext);
  return (
    <m.div
      ref={ref}
      className={'ch-setm-page' + (sub ? ' is-sub' : ' is-root')}
      custom={way}
      variants={SETTINGS_PUSH}
      initial="enter"
      animate="shown"
      exit="leave"
      onAnimationComplete={(def) => def === 'shown' && onLanded()}
      aria-hidden={present ? undefined : true}
      inert={!present}
    >
      {!sub && <m.i className="ch-setm-dim" aria-hidden="true" custom={way} variants={SETTINGS_DIM} />}
      {children}
    </m.div>
  );
}

/**
 * The phone Settings (owner design, docs/clubhouse/phone/settings.md): a grouped list that pushes to each section, like
 * iOS Settings in Clubhouse styling. A section is a history entry (the edge swipe and Back pop it, CH-1906) and the tab
 * bar stays. Edit cards are sheets, choices are bottom sheets, and destructive choices are action sheets. It reads and
 * writes through the same data, writes and catalog as the desktop page.
 */
export function SettingsPhone({
  data,
  writes,
  device,
  initialSection,
  opened,
  onDeleted,
}: {
  data: ChSettingsData;
  writes: ChSettingsWrites;
  device: ChDevice;
  initialSection: ChSettingsSection;
  /**
   * The address named a section (`?section=`, or an old `/settings/notifications` style path), so it opens pushed;
   * the bare page opens on the list. Decided on the server so the first client render matches the HTML.
   */
  opened: boolean;
  onDeleted: () => void;
}) {
  const sections = SECTIONS[data.role];
  const [section, setSection] = useState<ChSettingsSection | null>(() => (opened && sections.some((x) => x.id === initialSection) ? initialSection : null));
  // A new ?section= on the same page re-renders without remounting: the pushed section follows the address. Every
  // ?section= link opened Account once Settings had been open (Simulator, 2026-10-14).
  const [seenAddress, setSeenAddress] = useState({ initialSection, opened });
  if (seenAddress.initialSection !== initialSection || seenAddress.opened !== opened) {
    setSeenAddress({ initialSection, opened });
    setSection(opened && sections.some((x) => x.id === initialSection) ? initialSection : null);
  }
  const [profileOpen, setProfileOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const current = sections.find((s) => s.id === section);

  // Which way the last move went, for CH-8609: 1 a push, -1 Back, 0 no slide (a pop the native back-swipe already
  // drew). Safari 18+ marks a popstate whose back gesture it animated itself; sliding the section off again would show
  // it come back and leave a second time (the shell's CH-1908, lib/ua-pop.ts, read before the stack pops).
  const [dir, setDir] = useState<1 | -1 | 0>(1);
  // While a push or a pop moves (MO-12): the stack holds the list's height, so the list drawn back under a shorter section
  // is still there to the left of it, and the section's ground reaches the stack's foot (settings.css data-ch-moving).
  const mode = useChMotionMode();
  const main = useRef<HTMLElement>(null);
  const [moving, setMoving] = useState<{ hold: number | null } | null>(null);

  // CH-8509: a Back (the iOS edge swipe, the browser's back) that would pop the section while an edit sheet holds
  // unsaved edits or a save in flight is answered by that sheet instead, with the same discard question its Cancel asks.
  // The sheets are not history entries, so the Back has already moved to the list's entry: the section's is put back
  // first, and the stack (usePhoneStackHistory) never sees the pop, so its count still matches the history. Registered
  // before that hook, in the capture phase, so it runs first.
  const heldSheets = useRef<ChHeldSheet[]>([]);
  const registerSheet = useCallback((sheet: ChHeldSheet) => {
    heldSheets.current = [...heldSheets.current, sheet];
    return () => {
      heldSheets.current = heldSheets.current.filter((x) => x !== sheet);
    };
  }, []);
  const sectionOpen = useRef(section != null);
  useEffect(() => {
    sectionOpen.current = section != null;
  }, [section]);
  // Profile, Email and Password also open over the list itself (the identity row). There a Back would leave Settings
  // before anything could ask, so a sheet over the list is a history entry of its own, like a section (owner,
  // 2026-10-17: "fix it"): Back closes it, or asks first when it holds edits.
  const sheetOverList = section == null && (profileOpen || emailOpen || passwordOpen);
  const overList = useRef(sheetOverList);
  useEffect(() => {
    overList.current = sheetOverList;
  }, [sheetOverList]);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (!sectionOpen.current && !overList.current) return;
      const state = window.history.state as { chPhone?: unknown } | null;
      if (typeof state?.chPhone === 'number' && state.chPhone >= 1) return;
      const top = [...heldSheets.current].reverse().find((x) => x.held());
      if (!top) return;
      e.stopImmediatePropagation();
      window.history.pushState({ chPhone: 1 }, '');
      chTrail('settings back held by an edit sheet');
      top.requestClose();
    };
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, []);

  // A section is a history entry, so the iOS edge swipe and the browser's back pop it (CH-1906); so is a sheet over
  // the list, which the same Back closes.
  const popTo = useCallback((level: number) => {
    if (level >= 1) return;
    if (!sectionOpen.current) {
      setProfileOpen(false);
      setEmailOpen(false);
      setPasswordOpen(false);
      return;
    }
    const d = poppedByUA() ? 0 : -1;
    setDir(d);
    if (settingsWay(d, chMotionModeNow()) === 'pop') setMoving({ hold: null });
    setSection(null);
  }, []);
  usePhoneStackHistory(section || sheetOverList ? 1 : 0, popTo);

  const open = (id: ChSettingsSection) => {
    chTrail(`settings section ${id}`);
    setDir(1);
    if (settingsWay(1, mode) === 'push') setMoving({ hold: main.current?.offsetHeight ?? null });
    setSection(id);
    canvasScrollNow(0);
  };
  const held = () => [...heldSheets.current].reverse().find((x) => x.held());
  /** From inside a section to another: something typed and not saved asks first, as Back does. */
  const cross = (id: ChSettingsSection) => {
    const top = held();
    if (top) return top.requestClose();
    open(id);
  };
  const back = () => {
    const top = held();
    if (top) return top.requestClose();
    setDir(-1);
    if (settingsWay(-1, mode) === 'pop') setMoving({ hold: null });
    setSection(null);
  };
  const way = settingsWay(dir, mode);
  const landed = useCallback(() => setMoving(null), []);
  // A screen that is pushed or popped starts VoiceOver on its title.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    document.getElementById('ch-setm-title')?.focus({ preventScroll: true });
  }, [section]);

  const profile = data.profile.error ? null : data.profile.value;

  return (
    <HeldSheetsContext.Provider value={registerSheet}>
      <main
        ref={main}
        className="ch-setm"
        aria-label="Settings"
        data-ch-moving={moving ? '' : undefined}
        style={moving?.hold ? ({ '--ch-setm-hold': `${moving.hold}px` } as CSSProperties) : undefined}
      >
        <PhoneTop
          back={section ? { label: 'Settings', onBack: back } : null}
          start={!section}
          // The design draws the large title in the page and nothing in the bar; the bar's is the screen's heading for VoiceOver.
          title={current?.label ?? 'Settings'}
          titleId="ch-setm-title"
        />
        {/* CH-8609 (MO-12): a section pushes in from the right over the list, which draws back under the dim, and Back
            pops it off the same way, on the shell's own push and pop; a 180 ms fade with Reduce Motion, at once with
            Animations off. */}
        <WayContext.Provider value={way}>
          <AnimatePresence mode="popLayout" initial={false} custom={way}>
            <PushPage key={section ?? 'root'} sub={!!section} onLanded={landed}>
              <div className="ch-setm-title ch-head--home">
                <LargeTitle as="p" hidden>
                  {current?.label ?? 'Settings'}
                </LargeTitle>
              </div>
              {section == null ? (
                <Root data={data} writes={writes} onOpen={open} onProfile={() => setProfileOpen(true)} />
              ) : (
                <SectionBoundary surface={`settings.${section}`} label={current?.label ?? 'Settings'} code="CH-8212">
                  {section === 'account' && (
                    <AccountPhone
                      data={data}
                      writes={writes}
                      sentTo={sentTo}
                      onProfile={() => setProfileOpen(true)}
                      onEmail={() => setEmailOpen(true)}
                      onPassword={() => setPasswordOpen(true)}
                      onDeleted={onDeleted}
                      onInvite={() => open('team')}
                    />
                  )}
                  {section === 'notifications' && <NotificationsPhone data={data} writes={writes} device={device} />}
                  {section === 'team' && <TeamPhone data={data} writes={writes} onSection={cross} />}
                  {section === 'golf' && <GolfPhone data={data} writes={writes} onSection={cross} />}
                  {section === 'coachhelm' && <CoachHelmPhone data={data} writes={writes} />}
                  {section === 'preferences' && <PreferencesPhone data={data} device={device} />}
                </SectionBoundary>
              )}
            </PushPage>
          </AnimatePresence>
        </WayContext.Provider>

        {/* Hosted here, because the identity row opens Profile from the list, and Change email opens over it. */}
        {profile && <ProfileSheet open={profileOpen} onClose={() => setProfileOpen(false)} data={data} profile={profile} writes={writes} onChangeEmail={() => setEmailOpen(true)} />}
        <EmailSheet open={emailOpen} onClose={() => setEmailOpen(false)} email={data.email} writes={writes} onSent={setSentTo} />
        <PasswordSheet open={passwordOpen} onClose={() => setPasswordOpen(false)} hasEmail={!!data.email} writes={writes} />
      </main>
    </HeldSheetsContext.Provider>
  );
}

/** CH-8214: every read Settings made failed, so the list would stand silent over sections that each hold only a notice. */
export function everyReadFailed(data: ChSettingsData): boolean {
  const reads = [data.profile, data.delivery, data.playerRouting, data.digest, data.scoring, data.reminders, data.team, data.joinCode, data.golf, data.membership, data.coachhelm];
  return reads.every((r) => !r || r.error);
}

/** The list: who you are, the sections, help and legal, and Sign out. */
function Root({ data, writes, onOpen, onProfile }: { data: ChSettingsData; writes: ChSettingsWrites; onOpen: (id: ChSettingsSection) => void; onProfile: () => void }) {
  const { report, opening } = useReportProblem();
  const { signOut, signingOut } = useSignOut(writes);
  const version = useAppVersion();
  const coach = data.role === 'coach';
  const profile = data.profile.error ? null : data.profile.value;
  const name = profile?.fullName || data.email || 'Your profile';
  // A photo that doesn't load falls back to the initials.
  const [broken, setBroken] = useState<string | null>(null);
  const photo = profile?.avatarUrl && profile.avatarUrl !== broken ? profile.avatarUrl : null;
  const head = data.coachhelm && !data.coachhelm.error ? !!data.coachhelm.value.team?.isHeadCoach : false;
  // The handicap Home and the roster show (data/season.ts displayHandicap): the index when set, else the handicap.
  const hcp = data.golf && !data.golf.error ? shownHandicapIndex(data.golf.value) : '';
  const line = coach
    ? [head ? 'Head coach' : 'Coach', data.teamName].filter(Boolean).join(' · ')
    : ['Player', data.teamName, hcp && !data.facts ? `Handicap ${hcp}` : null].filter(Boolean).join(' · ');
  return (
    <>
      {everyReadFailed(data) && <InlineNotice code="CH-8214" title="Settings didn’t load" body="Nothing was changed. Try again." onRetry={writes.refresh} />}
      {/* A profile that didn't load opens Account, where the notice and Try again are. */}
      <section className="ch-feat ch-set-lead ch-br-green ch-br-frame ch-setm-me" aria-label="You" data-on-green="">
      <button data-ctl="CTL-P008-072" type="button" className="ch-setm-id" onClick={profile ? onProfile : () => onOpen('account')}>
        <span className={'ch-setm-coin' + (coach ? '' : ' is-player')} aria-hidden="true">
          {photo ? (
            // A user-uploaded storage URL, shown as a plain image.
            <img src={photo} alt="" width={56} height={56} onError={() => setBroken(photo)} />
          ) : (
            initials(name)
          )}
        </span>
        <span className="ch-setm-id__b">
          <b>{name}</b> <span>{line}</span>
        </span>
        <Icon icon={ChevronRight} size={18} className="ch-setm-chev" />
      </button>
      <GlanceFigures data={data} />
      </section>

      <nav className="ch-setm-group" aria-label="Settings sections">
        <div className="ch-setm-card">
          {SECTIONS[data.role].map((s) => (
            <NavRow data-ctl="CTL-P008-073" key={s.id} label={s.label} value={sectionNow(s.id, data) ?? SECTION_SUMMARY[data.role][s.id]} icon={SECTION_ICON[s.id]} onClick={() => onOpen(s.id)} />
          ))}
        </div>
      </nav>

      <Group title="Help and legal">
        <ActionRow data-ctl="CTL-P008-074" label="Report a problem" disabled={opening} onClick={() => void report()} />
        <LinkRow data-ctl="CTL-P008-075" label="Privacy policy" href="/privacy" />
        <LinkRow data-ctl="CTL-P008-076" label="Terms of service" href="/terms" />
        {/* About: which GolfHelm this is, for a problem report or support. */}
        <InfoRow label="Version" value={<span className="ch-num">{version}</span>} />
      </Group>

      <div className="ch-setm-group is-end">
        <button data-ctl="CTL-P008-077" type="button" className="ch-setm-signout" disabled={signingOut} onClick={() => void signOut()}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </>
  );
}
