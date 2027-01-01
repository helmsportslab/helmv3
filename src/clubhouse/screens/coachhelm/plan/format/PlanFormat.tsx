'use client';

import { Button } from '../../../../ui/Button';

import { Camera, Check, CircleCheck, FileText, Image as ImageIcon, Undo2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ChangeEvent } from 'react';
import { readPlanFormat, setPlanFormat, undoPlanFormat, type FormatSections, type PriorFormat } from '@/app/golf/actions/coachhelm-plan-format';
import { createGolfDocument, deleteGolfDocument, uploadGolfDocument } from '@/app/golf/actions/documents';
import { FormSheet } from '../../../../ui/FormSheet';
import { Icon } from '../../../../ui/Icon';
import { useChPhone } from '../../../../lib/use-phone';
import { PhoneTop } from '../../../../shell/phone-chrome';
import { LargeTitle } from '../../../../ui/LargeTitle';
import { BackLink } from '../../../../ui/Section';
import { plural } from '../../../../lib/plural';
import { chReport } from '../../../../lib/track';
import { useUndoWindow } from '../useUndoWindow';
import { RefreshNotice } from '../../../../ui/RefreshNotice';
import { useCoachHelmConsent } from '@/hooks/coachhelm/coachhelm-consent';
import { AI_CONSENT_NOT_READ } from '@/lib/coachhelm/ai-consent';

export type FormatView =
  | { k: 'empty' }
  | { k: 'reading'; file: string; meta: string }
  | { k: 'found'; file: string; documentId: string; sections: FormatSections }
  | { k: 'set'; file: string; id: string; until: string; prior?: PriorFormat | null }
  | { k: 'failed'; message: string };

const LINE: Record<FormatSections[number]['key'], string> = {
  header: 'Team, date, time and place',
  groups: 'At the top, one column each',
  schedule: 'Time, station, and where each group is',
  bring: 'A checklist',
  notes: 'Lines to write on',
};

/** What a section prints when the format gives it no name of its own. */
const WORD: Record<FormatSections[number]['key'], string> = { header: 'Heading', groups: 'Groups', schedule: 'Schedule', bring: 'Bring', notes: 'Notes' };

/** The sample sheet, drawn: a shape of the file, never its contents. */
function Sample({ found, still, sections = [] }: { found?: boolean; /** Nothing is being read: no scan line. */ still?: boolean; sections?: Array<{ key: string; name: string }> }) {
  const tag = (key: string) => {
    const s = sections.find((x) => x.key === key);
    return found && s ? <em className="tagr">{s.name}</em> : null;
  };
  return (
    <div className="smpw">
      <div className={'smp' + (found ? ' found' : '')} aria-hidden="true">
        <div className="sh1">
          <i />
          <i />
          {tag('header')}
        </div>
        <i className="sh2" />
        <div className="sbx">
          <span />
          <span />
          <span />
          {tag('groups')}
        </div>
        <div className="stb">
          {Array.from({ length: 8 }, (_, r) => (
            <div key={r}>
              {Array.from({ length: 5 }, (_, c) => (
                <i key={c} />
              ))}
            </div>
          ))}
          {tag('schedule')}
        </div>
      </div>
      {!found && !still && <span className="scanl" aria-hidden="true" />}
    </div>
  );
}

/** Practice › Plan format (S-FMT.*): one upload sets the layout new plans use. Layout only: a drill, a time or a name in the sample never carries over. */
export function PlanFormat({ teamId = '', initial = { k: 'empty' }, current = 'GolfHelm standard', sheet: startSheet = false, picked: startPicked = null, preview = false, see = null, unread = [], onSheet = null }: { /** What the team's sheet holds now, top to bottom (a saved format's own names, or the standard sheet's). */ onSheet?: FormatSections | null; see?: { label: string; href: string } | null; teamId?: string; initial?: FormatView; current?: string; sheet?: boolean; picked?: { name: string; meta: string } | null; preview?: boolean; /** The page's reads that failed (GAP-S-07): 'format' (the current format is unknown, so a new one can't be set over it yet). */ unread?: ReadonlyArray<'format'> }) {
  const formatUnread = unread.includes('format');
  const [view, setView] = useState<FormatView>(initial);
  const [sheet, setSheet] = useState(startSheet);
  const [picked] = useState(startPicked);
  const [name, setName] = useState(current);
  // Undo puts back the name the page had: the file just undone isn't the current format.
  const before = useRef(current);
  const lastSample = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  // On a desk there is one way in, a file; the camera and the photo library are the phone's. The sheet is a phone
  // component (its styles live in the phone media query), so a desk opens the file picker at once.
  const deskInput = useRef<HTMLInputElement>(null);
  const phone = useChPhone();
  const router = useRouter();
  const consent = useCoachHelmConsent();
  const undoOpen = useUndoWindow(view.k === 'set' ? view.until : null);
  const openUpload = () => (phone ? setSheet(true) : deskInput.current?.click());
  const pick = async (file: File) => {
    setSheet(false);
    // App Store 5.1.2(i): the sample is read by Anthropic's model, so the coach says yes first (the shell's consent sheet).
    // Not now sends nothing, not even the upload.
    if (consent && !(await consent.ensure())) return setView({ k: 'failed', message: AI_CONSENT_NOT_READ });
    setView({ k: 'reading', file: file.name, meta: `${file.type.includes('pdf') ? 'PDF' : 'File'} · 1 page` });
    const up = await uploadGolfDocument(file, teamId);
    if (!up.success || !up.file_url) return setView({ k: 'failed', message: 'That file didn’t upload. Try again.' });
    const doc = (await createGolfDocument({ team_id: teamId, title: file.name, file_url: up.file_url, file_type: file.type, file_size: file.size, player_visible: false, folder: 'Plan formats' })) as { data?: { id?: string } | null };
    const documentId = doc.data?.id;
    if (!documentId) return setView({ k: 'failed', message: 'That file didn’t upload. Try again.' });
    // Try another: the last sample goes, so a coach's Documents doesn't fill with retries.
    if (lastSample.current) {
      const sampleId = lastSample.current;
      void deleteGolfDocument(sampleId)
        .then((r) => {
          if (!r.success) chReport(new Error(r.error || 'plan format sample delete failed'), { surface: 'coachhelm.planFormat', action: 'deleteSample', severity: 'low', extra: { documentId: sampleId } });
        })
        .catch((err: unknown) => chReport(err, { surface: 'coachhelm.planFormat', action: 'deleteSample', severity: 'low', extra: { documentId: sampleId } }));
    }
    lastSample.current = documentId;
    const res = await readPlanFormat(documentId);
    if (!res.success) {
      // The server holds no grant (withdrawn in another tab): forget this tab's, so the next try asks again.
      if (res.kind === 'consent') consent?.forget();
      return setView({ k: 'failed', message: res.kind === 'consent' ? AI_CONSENT_NOT_READ : res.error });
    }
    setView({ k: 'found', file: file.name, documentId, sections: res.sections });
  };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void pick(f);
    e.target.value = '';
  };
  const use = async () => {
    // Setting a format over one that didn't read would replace it unseen (GAP-S-07): wait until it is known.
    if (view.k !== 'found' || formatUnread) return;
    const until = new Date(Date.now() + 8000).toISOString();
    if (preview) return setView({ k: 'set', file: view.file, id: 'preview', until });
    const res = await setPlanFormat({ documentId: view.documentId, name: view.file.replace(/\.[^.]+$/, ''), sections: view.sections });
    if (!res.success || !res.id) return setView({ k: 'failed', message: res.error ?? 'The format wasn’t set.' });
    before.current = name;
    setName(view.file.replace(/\.[^.]+$/, ''));
    setView({ k: 'set', file: view.file, id: res.id, until, prior: res.prior ?? null });
  };
  const shownName = view.k === 'set' ? view.file.replace(/\.[^.]+$/, '') : name;
  // The format in use, as the card's own caption: it was a card of its own for one line.
  // A format that didn't read is never shown as "GolfHelm standard" (GAP-S-07): it is said, with Try again.
  const curLine = formatUnread && view.k !== 'set' ? (
    <RefreshNotice code="CH-13286" title="Your format didn’t load" body="Your current format is unknown, so a new one can’t be set yet. Nothing you saved is lost. Try again." />
  ) : (
    <p className="fcur">
      Current format <b>{shownName}</b>
    </p>
  );
  return (
    <main className="ch-page ch-cpv ch-cpv-fmt" data-ch="plan-format" aria-labelledby={phone ? undefined : 'ch-cpv-fmt-title'}>
      {phone ? (
        <PhoneTop title="Plan format" back={{ label: 'Practice', onBack: () => router.push('/golf/dashboard/practice') }} />
      ) : (
        <>
          <BackLink data-ctl="CTL-P013-210" href="/golf/dashboard/practice">Practice</BackLink>
          <header className="ch-prc-h">
            <LargeTitle id="ch-cpv-fmt-title">Plan format</LargeTitle>
          </header>
        </>
      )}
      <div className="ch-cpv-fmt__cols">
      {view.k === 'reading' && (
        <section className="art">
          <header className="art-h">
            <span className="tile">
              <Icon icon={FileText} size={18} />
            </span>
            <div className="hd">
              <span className="t">{view.file}</span>
              <span className="m">{view.meta}</span>
            </div>
          </header>
          <Sample />
          <div className="scanrow" role="status">
            <i className="dot" />
            Reading {view.file}
          </div>
          {curLine}
        </section>
      )}
      {view.k === 'found' && (
        <section className="art fsum">
          <header className="art-h">
            <span className="tile">
              <Icon icon={FileText} size={18} />
            </span>
            <div className="hd">
              <span className="t">Here’s your format</span>
              <span className="m">{plural(view.sections.length, 'section')}. New plans follow this layout. The drills and times still come from your data.</span>
            </div>
          </header>
          <Sample found sections={view.sections} />
          {view.sections.map((s) => (
            <div className="fs" key={s.key}>
              <span className="okc">
                <Icon icon={Check} size={12} />
              </span>
              <div>
                <b>{s.name}</b>
                <span>{LINE[s.key]}</span>
              </div>
            </div>
          ))}
          <div className="acts is-pad">
            <Button data-ctl="CTL-P013-211" variant="secondary" onClick={openUpload}>
              Try another
            </Button>
            <Button data-ctl="CTL-P013-212" variant="primary" className="is-fill" disabled={formatUnread} feel="press" onClick={() => void use()}>
              Use this format
            </Button>
          </div>
          {curLine}
        </section>
      )}
      {view.k === 'set' && (
        <section className="art">
          <div className="rcpt-h">
            <span className="okb">
              <Icon icon={CircleCheck} size={18} />
            </span>
            <div className="hd">
              <span className="t">Your format is set</span>
              <span className="m">Plans from Ask and the builder now use it.</span>
            </div>
          </div>
          <div className="rlinks">
            {see && (
              <a data-ctl="CTL-P013-213" href={see.href}>
                <span className="ell">{see.label}</span>
              </a>
            )}
            {undoOpen && (
              <button data-ctl="CTL-P013-214"
                type="button"
                onClick={() => {
                  if (preview) return setView({ k: 'empty' });
                  void undoPlanFormat({ id: view.id, prior: view.prior ?? null })
                    .then((r) => {
                      if (!r.success) return setView({ k: 'failed', message: 'That didn’t undo. Your format is still set.' });
                      setName(before.current);
                      setView({ k: 'empty' });
                    })
                    .catch((err: unknown) => {
                      chReport(err, { surface: 'coachhelm.planFormat', action: 'undoPlanFormat', severity: 'high', extra: { formatId: view.id } });
                      setView({ k: 'failed', message: 'That didn’t undo. Your format is still set.' });
                    });
                }}
              >
                <Icon icon={Undo2} size={18} />
                Undo
              </button>
            )}
          </div>
          {curLine}
        </section>
      )}
      {(view.k === 'empty' || view.k === 'failed') && (
        <section className="art fintro">
          <header className="art-h">
            <span className="tile">
              <Icon icon={FileText} size={18} />
            </span>
            <div className="hd">
              <span className="t">Use the plan you already use</span>
              <span className="m">Upload one practice plan you like. CoachHelm builds every new plan in that layout.</span>
            </div>
          </header>
          {view.k === 'failed' && (
            <p className="inert is-fail is-pad" role="alert">
              {view.message}
            </p>
          )}
          <div className="acts is-pad">
            <Button data-ctl="CTL-P013-215" variant="primary" size="lg" className="is-wide" onClick={openUpload}>
              Upload a plan
            </Button>
          </div>
          <div className="fhint">A PDF, a photo of a printed sheet, or a Word or Excel file.</div>
          {curLine}
        </section>
      )}
      {(view.k === 'empty' || view.k === 'failed') && !formatUnread && onSheet && (
        <section className="art ch-prw-onsheet" aria-labelledby="ch-prw-onsheet-h">
          <Sample still />
          <div>
            <h2 id="ch-prw-onsheet-h">What’s on your sheet</h2>
            <ol>
              {[{ key: 'header' as const, name: '' }, ...onSheet].map((s, i) => (
                <li key={s.key}>
                  <span className="ch-br-seat ch-br-seat--wash ch-br-seat--sm ch-num" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>
                    <b>{s.name || WORD[s.key]}</b>
                    <span>{LINE[s.key]}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
      </div>
      {!phone && <input ref={deskInput} type="file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx" hidden onChange={onFile} data-testid="plan-format-desk-file" />}
      {phone && (
      <FormSheet open={sheet} onClose={() => setSheet(false)} title="Upload a plan" actionLabel="Done" onAction={() => setSheet(false)}>
        <div className="ch-cpv ch-cpv-sheet">
          {/* The three ways in differ: any file, the photo library, the camera itself. In the sheet: outside a modal they're inert. */}
          <input ref={fileInput} type="file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx" hidden onChange={onFile} />
          <input ref={libraryInput} type="file" accept="image/*" hidden onChange={onFile} />
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
          {picked ? (
            <div className="grp">
              <div className="pickf">
                <span className="thb" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span>
                  <b>{picked.name}</b>
                  {picked.meta}
                </span>
              </div>
            </div>
          ) : (
            <div className="grp">
              <button data-ctl="CTL-P013-216" type="button" className="upopt" onClick={() => fileInput.current?.click()}>
                <Icon icon={FileText} size={22} />
                Choose file
              </button>
              <button data-ctl="CTL-P013-217" type="button" className="upopt" onClick={() => libraryInput.current?.click()}>
                <Icon icon={ImageIcon} size={22} />
                Photo library
              </button>
              <button data-ctl="CTL-P013-218" type="button" className="upopt" onClick={() => cameraInput.current?.click()}>
                <Icon icon={Camera} size={22} />
                Take a photo
              </button>
            </div>
          )}
        </div>
      </FormSheet>
      )}
    </main>
  );
}
