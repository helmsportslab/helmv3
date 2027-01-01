'use client';

import { useState } from 'react';
import { setDrillScoreFormat } from '@/app/golf/actions/practice-scores';
import { BEST_MAX, MAX_ATTEMPTS, checkScoreFormat, formatWords, type ScoreFormat, type ScoreFormatType } from '@/lib/golf/practice-scores';
import type { ChDrillScoring } from '../../data/practice-scores';
import { haptic } from '../../lib/haptics';
import { useRefresh } from '../../lib/use-refresh';
import { chReport } from '../../lib/track';
import { Button } from '../../ui/Button';
import { Segmented } from '../../ui/Segmented';
import { useToast } from '../../ui/Toast';
import { DrillBoard } from './DrillBoard';
import { PracticeSheet } from './PracticeSheet';
import '../../styles/practice-scores.css';
import { Input } from '../../ui/Input';

/** The draft a coach edits: the type, attempts as typed, and the best note. */
export interface ScoreFormatDraft {
  type: ScoreFormatType | 'none';
  attempts: string;
  best: string;
}

export const draftOf = (f: ScoreFormat | null): ScoreFormatDraft => ({ type: f?.type ?? 'none', attempts: String(f?.type === 'makes' ? f.attempts : 10), best: f?.best ?? '' });

/** The draft as a format (null: unscored), or the reason it can't be saved. */
export function formatOfDraft(d: ScoreFormatDraft): { format: ScoreFormat | null } | { error: string } {
  if (d.type === 'none') return { format: null };
  const best = d.best.trim() ? { best: d.best.trim() } : {};
  const f: ScoreFormat = d.type === 'makes' ? { type: 'makes', attempts: /^\d{1,3}$/.test(d.attempts.trim()) ? Number(d.attempts.trim()) : Number.NaN, ...best } : { type: 'points', ...best };
  const bad = checkScoreFormat(f);
  return bad ? { error: bad } : { format: f };
}

/** How a drill is scored: not at all, makes out of N, or points; with an optional best note ("Team best 9 of 10"). */
export function ScoreFormatField({ value, onChange }: { value: ScoreFormatDraft; onChange: (d: ScoreFormatDraft) => void }) {
  const checked = formatOfDraft(value);
  return (
    <div className="ch-prc-fields">
      <div className="ch-field">
        <span className="ch-field__label">Score</span>
        <Segmented<ScoreFormatDraft['type']>
          label="Score"
          block
          value={value.type}
          options={[
            { value: 'none', label: 'None' },
            { value: 'makes', label: 'Makes' },
            { value: 'points', label: 'Points' },
          ]}
          onChange={(type) => onChange({ ...value, type })}
        />
      </div>
      {value.type === 'makes' && (
        <div className="ch-field">
          <label className="ch-field__label" htmlFor="ch-prc-sf-n">
            Out of
          </label>
          <Input kind="numeric" id="ch-prc-sf-n" className="ch-input ch-num" min={1} max={MAX_ATTEMPTS} value={value.attempts} onChange={(e) => onChange({ ...value, attempts: e.target.value })} />
        </div>
      )}
      {value.type !== 'none' && (
        <div className="ch-field">
          <label className="ch-field__label" htmlFor="ch-prc-sf-b">
            Best (optional)
          </label>
          <Input kind="text" id="ch-prc-sf-b" className="ch-input" maxLength={BEST_MAX} placeholder="Team best 9 of 10" value={value.best} onChange={(e) => onChange({ ...value, best: e.target.value })} />
        </div>
      )}
      {'error' in checked && <p className="ch-prc-note">{checked.error}</p>}
      {value.type !== 'none' && <p className="ch-prc-score__note">Coaches enter scores in Run; players enter their own on their plan. Practice only: never in round stats.</p>}
    </div>
  );
}

/** A team drill page's Scoring: the format with Change, and the team's recent results, newest first (coaches only). */
export function DrillScoring({ teamId, drillId, scoring, preview = false }: { teamId: string; drillId: string; scoring: ChDrillScoring; preview?: boolean }) {
  const toast = useToast();
  const { refresh } = useRefresh();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ScoreFormatDraft>(() => draftOf(scoring.format));
  const [busy, setBusy] = useState(false);
  const checked = formatOfDraft(draft);
  const save = async () => {
    if ('error' in checked) return;
    if (preview) return setOpen(false);
    setBusy(true);
    const r = await setDrillScoreFormat({ teamId, drillId, format: checked.format }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.drill', action: 'practice.setScoreFormat', severity: 'high' });
      return { success: false as const, error: 'Couldn’t save the scoring.' };
    });
    setBusy(false);
    if (!r.success) {
      haptic('error');
      return toast({ tone: 'error', title: r.error ?? 'Couldn’t save the scoring.' });
    }
    haptic('success');
    toast({ title: 'Scoring saved' });
    setOpen(false);
    refresh();
  };
  const f = scoring.format;
  // The board holds every score taken this way; only what it can't hold is listed under it.
  const listed = scoring.board ? scoring.results.filter((r) => r.older) : scoring.results;
  return (
    <section className="ch-prc-sec ch-prc-score is-drill" aria-labelledby="ch-prc-score-h" data-ch="drill-scoring">
      <div className="ch-prc-score__head">
        <h2 id="ch-prc-score-h">Scoring</h2>
        <Button data-ctl="CTL-P017-116"
          onClick={() => {
            setDraft(draftOf(f));
            setOpen(true);
          }}
        >
          {f ? 'Change' : 'Score this drill'}
        </Button>
      </div>
      <p className="ch-prc-score__what">{f ? [formatWords(f), f.best].filter(Boolean).join(' · ') : 'Not scored. Give it a score and your team can enter results during practice.'}</p>
      {scoring.board && <DrillBoard board={scoring.board} />}
      {scoring.board && listed.length > 0 && <h3 className="ch-prw-older">Scored the old way</h3>}
      {listed.length > 0 ? (
        <ul className="ch-prc-score__list" aria-label={scoring.board ? 'Scored the old way' : 'Recent results'}>
          {listed.map((r) => (
            <li key={r.id}>
              <span>{r.name}</span>
              <b className="ch-num">{r.score}</b>
              <small className="ch-num">{r.when}</small>
            </li>
          ))}
        </ul>
      ) : (
        f && !scoring.board && <p className="ch-prc-none">No results yet.</p>
      )}
      <PracticeSheet open={open} onClose={() => setOpen(false)} title="Scoring" onAction={() => void save()} actionDisabled={'error' in checked} busy={busy} dirty={JSON.stringify(draft) !== JSON.stringify(draftOf(scoring.format))}>
        <ScoreFormatField value={draft} onChange={setDraft} />
      </PracticeSheet>
    </section>
  );
}
