'use client';

import { ClipboardList } from 'lucide-react';
import { Button } from '../../../../ui/Button';
import { useRef, useState } from 'react';
import { Icon } from '../../../../ui/Icon';
import { Input } from '../../../../ui/Input';

export interface BriefQuestion {
  id: string;
  title: string;
  why?: string;
  multi?: boolean;
  options: Array<{ id: string; label: string; hint?: string }>;
  /** The default a read gave, with its source in `hint`. */
  pick?: string[];
}

/** Ask first (kit ⑥): one question at a time, dots, Back, Next, "Skip, just build"; folds to answer pills. Never asks what a read answered. */
export function BriefCard({ title, questions, onDone }: { title: string; questions: BriefQuestion[]; onDone: (answers: Record<string, string[]>, line: string) => boolean | void }) {
  const [at, setAt] = useState(0);
  // M-ASK-35: which way the next pane slides; Back reverses.
  const [back, setBack] = useState(false);
  const go = (to: number) => {
    setBack(to < at);
    setAt(to);
  };
  const [answers, setAnswers] = useState<Record<string, string[]>>(() => Object.fromEntries(questions.map((q) => [q.id, q.pick ?? []])));
  const [done, setDone] = useState(false);
  const sent = useRef<string | null>(null);
  // E-QCARD: the last question ends with a free line, for what the options didn't cover.
  const [freeOpen, setFreeOpen] = useState(false);
  const [free, setFree] = useState('');
  const q = questions[at];
  if (!q) return null;
  const summary = () => questions.map((x) => (answers[x.id] ?? []).map((id) => x.options.find((o) => o.id === id)?.label).filter(Boolean).join(', ')).filter(Boolean);
  const finish = () => {
    const line = [...summary(), free.trim()].filter(Boolean).join(' · ');
    // S-ASK.brief.change: changed answers go back as a new turn, so the plan is rebuilt on them; the same ones just fold.
    if (line === sent.current) return setDone(true);
    // Not sent (a reply is still running, or offline): the answers stay open to send again.
    if (onDone(answers, line) === false) return;
    sent.current = line;
    setDone(true);
  };
  if (done)
    return (
      <section className="qcard">
        <div className="qsum">
          <div className="pills">
            {[...summary(), free.trim()].filter(Boolean).map((s, i) => (
              <span key={s} style={{ ['--ch-i' as string]: i }}>{s}</span>
            ))}
          </div>
          <button data-ctl="CTL-P013-069" type="button" className="ed" onClick={() => setDone(false)}>
            Change answers
          </button>
        </div>
      </section>
    );
  const chosen = answers[q.id] ?? [];
  const toggle = (id: string) => setAnswers((a) => ({ ...a, [q.id]: q.multi ? (chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]) : [id] }));
  return (
    <section className="qcard" aria-label={title}>
      <div className="qh">
        <span className="qic" aria-hidden="true">
          <Icon icon={ClipboardList} size={16} />
        </span>
        <span className="qtt">
          <b>{title}</b>
          <small className="ch-num">
            Question {at + 1} of {questions.length}
          </small>
        </span>
        <span className="qdots" aria-hidden="true">
          {questions.map((x, i) => (
            <i key={x.id} className={(i <= at ? 'on' : '') + (i === at ? ' cur' : '')} />
          ))}
        </span>
      </div>
      <div key={q.id} className={'qpane' + (at === 0 && !back ? '' : back ? ' is-back' : ' is-next')}>
        <h5>{q.title}</h5>
        {q.why && <p className="why">{q.why}</p>}
        <div className="opts" role="group" aria-label={q.title}>
          {q.options.map((o) => (
            <button data-ctl="CTL-P013-070" key={o.id} type="button" className={'opt' + (q.multi ? ' multi' : '')} aria-pressed={chosen.includes(o.id)} onClick={() => toggle(o.id)}>
              <span className="bx" aria-hidden="true">
                <svg viewBox="0 0 16 16" width="12" height="12" fill="none">
                  <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength="24" />
                </svg>
              </span>
              <span className="ot">{o.label}</span>
              {o.hint && <span className="hint">{o.hint}</span>}
            </button>
          ))}
        </div>
        {at === questions.length - 1 &&
          (freeOpen ? (
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the coach just asked for this field
            <Input kind="text" enterKeyHint="done" autoFocus className="free" aria-label="Anything else?" placeholder="Anything else?" value={free} maxLength={280} onChange={(e) => setFree(e.target.value)} />
          ) : (
            <button data-ctl="CTL-P013-071" type="button" className="free is-closed" onClick={() => setFreeOpen(true)}>
              Anything else?
            </button>
          ))}
      </div>
      <div className="qft">
        <Button data-ctl="CTL-P013-072" variant="ghost" disabled={at === 0} onClick={() => go(at - 1)}>
          Back
        </Button>
        <Button data-ctl="CTL-P013-073" variant="ghost" onClick={finish}>
          Skip, just build
        </Button>
        <Button data-ctl="CTL-P013-074" variant="primary" className="p" feel={at === questions.length - 1 ? 'press' : null} onClick={() => (at === questions.length - 1 ? finish() : go(at + 1))}>
          {at === questions.length - 1 ? 'Build it' : 'Next'}
        </Button>
      </div>
    </section>
  );
}
