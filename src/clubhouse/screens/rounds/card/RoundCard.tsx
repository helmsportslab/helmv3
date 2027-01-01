'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Download, Share } from 'lucide-react';
import { useGolfUserOptional } from '@/contexts/golf-user-context';
import type { ChRoundReview } from '../../../data/round-review-shape';
import { formatSigned, formatToPar } from '../../../lib/format';
import { NoData } from '../../../ui/NoData';
import { haptic } from '../../../lib/haptics';
import { chInApp } from '../../../lib/in-app-files';
import { chReport, chTrail } from '../../../lib/track';
import { Button } from '../../../ui/Button';
import { Modal } from '../../../ui/Modal';
import { InlineNotice } from '../../../ui/Notices';
import { ScoreMark } from '../../../ui/ScoreMark';
import { SideScroll } from '../../../ui/SideScroll';
import { Switch } from '../../../ui/Switch';
import { Tile } from '../../../ui/Tile';
import { useToast } from '../../../ui/Toast';
import { SaveFailed, type ChSaveFailure } from '../frame/SaveFailed';
import { buildCard, countText, figure, holesLine, MARK_NAME, storyLine, type CardBand, type CardHole, type CardModel } from './card-model';
import { canvasBlob, CARD_W, cardHeight, renderCardCanvas } from './draw-card';
import { canShareFile, cardFileName, deliverCard, downloadFile } from './share-card';

/**
 * P011: the round's one scorecard (docs/clubhouse/phone/round-card.md). The page shows it and picks a hole on it, Print puts
 * it alone on a page, and Share card draws the same model as a 1200px picture on this device. Everything on it is the
 * review's own figure (card-model.ts), never a second calculation.
 */

type RowKey = 'par' | 'score' | 'putts' | 'fir' | 'gir';

const ROW_LABEL: Record<RowKey, string> = { par: 'Par', score: 'Score', putts: 'Putts', fir: 'Fairway', gir: 'Green' };

/** A dot for a hit, a ring for a miss. A hole it doesn't apply to is blank to the eye and said to a screen reader. */
function YesNo({ v }: { v: boolean | null }) {
  if (v == null) return <span className="ch-sr-only">Not applicable</span>;
  return <i className={'ch-rv-yn' + (v ? ' is-y' : ' is-n')} role="img" aria-label={v ? 'Hit' : 'Missed'} />;
}

const blank = (v: number | null) => v ?? <NoData />;

function holeCell(key: RowKey, h: CardHole) {
  if (key === 'fir') return <YesNo v={h.fir} />;
  if (key === 'gir') return <YesNo v={h.gir} />;
  return key === 'score' ? null : blank(h[key]);
}

/** A nine's figure, or the round's: the same five rows either way. */
function sumCell(key: RowKey, s: Pick<CardBand, 'par' | 'score' | 'putts' | 'fir' | 'gir'>) {
  if (key === 'fir' || key === 'gir') return s[key] ? countText(s[key]) : null;
  return key === 'score' ? <b>{blank(s.score)}</b> : blank(s[key]);
}

const spokenScore = (h: CardHole) => `Hole ${h.label}, ${h.score == null ? 'not played' : h.score}${h.mark ? `, ${MARK_NAME[h.mark].toLowerCase()}` : ''}`;

/** The brass plate behind the chosen hole. It slides there; the first time, and when the page changes width, it is just there. */
function usePlate(wrap: RefObject<HTMLDivElement | null>, plate: RefObject<HTMLSpanElement | null>, sel: number, layout: string) {
  const shown = useRef<{ sel: number; layout: string } | null>(null);
  const place = useCallback(
    (slides: boolean) => {
      const el = plate.current;
      const th = wrap.current?.querySelector<HTMLElement>(`th[data-n="${sel}"]`);
      const table = th?.closest('table');
      if (!el) return;
      el.hidden = !th || !table;
      if (!th || !table) return;
      el.style.transition = slides ? '' : 'none';
      el.style.width = `${th.offsetWidth}px`;
      el.style.height = `${table.offsetHeight}px`;
      el.style.transform = `translate(${th.offsetLeft + table.offsetLeft}px, ${table.offsetTop}px)`;
    },
    [plate, sel, wrap],
  );
  useLayoutEffect(() => {
    const was = shown.current;
    place(!!was && was.layout === layout && was.sel !== sel);
    shown.current = { sel, layout };
  }, [place, sel, layout]);
  useEffect(() => {
    const box = wrap.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    let width = box.offsetWidth;
    let height = box.offsetHeight;
    const seen = new ResizeObserver(() => {
      if (box.offsetWidth === width && box.offsetHeight === height) return;
      width = box.offsetWidth;
      height = box.offsetHeight;
      place(false);
    });
    seen.observe(box);
    return () => seen.disconnect();
  }, [place, wrap]);
}

/**
 * The card's tables. On a phone each nine is a table of its own (Out above In); on a desktop one table runs across: Out, In
 * and Total. Either way a real table with a caption, so a screen reader reads it hole by hole. CH-11704: a pick is a
 * selection tap; CH-11804: a pressed button per hole, and marks read as Hit, Missed or Not applicable.
 */
function CardTables({ m, wide, sel, onPick }: { m: CardModel; wide: boolean; sel: number; onPick: (n: number) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLSpanElement>(null);
  usePlate(wrap, plate, sel, `${wide}-${m.bands.length}`);
  const keys: RowKey[] = ['par', 'score', ...(['putts', 'fir', 'gir'] as const).filter((k) => m.rows[k])];
  const pick = (n: number) => () => {
    haptic('select');
    onPick(n);
  };
  const total = m.bands.length > 1;
  // The arrow keys count along the holes the round has (`useDeskKeys`), which is not a hole's number when one is missing.
  const nth = new Map(m.bands.flatMap((b) => b.holes).filter((h) => h.saved).map((h, i) => [h.n, i + 1]));
  const table = (bands: CardBand[], caption: string) => (
    <table key={caption} className={'ch-rv-nine ch-num' + (wide ? ' is-wide' : '')}>
      <caption className="ch-sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Hole</th>
          {bands.map((b) => (
            <Fragment key={b.label}>
              {b.holes.map((h) => (
                <th key={h.n} scope="col" data-n={h.n}>
                  {h.saved ? (
                    <button data-print-visible="" data-ctl="CTL-P011-033" data-rf-hole={nth.get(h.n)} type="button" className={h.n === sel ? 'is-sel' : undefined} aria-pressed={h.n === sel} aria-label={`Hole ${h.label}`} onClick={pick(h.n)}>
                      {h.label}
                    </button>
                  ) : (
                    h.label
                  )}
                </th>
              ))}
              <th scope="col" className="is-sub">
                {b.label}
              </th>
            </Fragment>
          ))}
          {wide && total && (
            <th scope="col" className="is-tot">
              Total
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {keys.map((k) => (
          <tr key={k} className={`is-${k}`}>
            <th scope="row">{ROW_LABEL[k]}</th>
            {bands.map((b) => (
              <Fragment key={b.label}>
                {b.holes.map((h) =>
                  k === 'score' && h.saved ? (
                    // The score is the target too: a tap on it selects the hole. A real button filling the cell, out of the
                    // tab order, since the hole number above is the same choice for the keyboard, one stop per hole.
                    <td key={h.n} data-hole={h.n}>
                      <button data-print-visible="" data-ctl="CTL-P011-034" type="button" className="ch-rv-nine__hit" tabIndex={-1} aria-pressed={h.n === sel} aria-label={spokenScore(h)} onClick={pick(h.n)}>
                        <ScoreMark score={h.score} par={h.par} size="sm" hidden />
                      </button>
                    </td>
                  ) : (
                    <td key={h.n}>{holeCell(k, h)}</td>
                  ),
                )}
                <td className="is-sub">{sumCell(k, b)}</td>
              </Fragment>
            ))}
            {wide && total && <td className="is-tot">{sumCell(k, m.total)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
  const rows = keys.slice(2).length ? ', putts, fairways and greens' : '';
  return (
    <SideScroll className="ch-rv-cardw">
      <div ref={wrap} className="ch-rv-nines">
        <span ref={plate} className="ch-rv-nines__at" aria-hidden="true" hidden />
        {wide ? table(m.bands, `Scorecard: par, score${rows} by hole`) : m.bands.map((b) => table([b], `${b.label === 'Out' ? 'Front nine' : 'Back nine'}: par, score${rows} by hole`))}
      </div>
    </SideScroll>
  );
}

/** The model the page, the print and the picture read. A player's own round carries no name: the signed-in player is the one it names. */
export function useCardModel(r: ChRoundReview): CardModel {
  const user = useGolfUserOptional();
  const name = user?.role === 'player' ? user.name : null;
  const team = user?.teamName ?? null;
  return useMemo(() => buildCard(r, { name, team }), [r, name, team]);
}

/**
 * On paper the card stands alone: its head (the course, the date, the player, the score) and the strokes gained are drawn
 * from data-t by CSS and show only when printed. They hold no text, so the page says each thing once.
 */
function PrintHead({ m }: { m: CardModel }) {
  const tone = m.total.toPar == null || m.total.toPar === 0 ? '' : m.total.toPar < 0 ? ' is-under' : ' is-over';
  return (
    <div className="ch-rcard-pr" aria-hidden="true">
      <div className="ch-rcard-pr__l">
        <span className="ch-rcard-pr__k" data-t={m.kicker} />
        <span className="ch-rcard-pr__c" data-t={m.course} />
        <span className="ch-rcard-pr__m" data-t={[m.tees, m.total.par != null ? `Par ${m.total.par}` : null, holesLine(m)].filter(Boolean).join(', ')} />
      </div>
      <div className="ch-rcard-pr__s">
        <span className="ch-rcard-pr__n" data-t={figure(m.total.score)} />
        <span className={'ch-rcard-pr__p' + tone} data-t={formatToPar(m.total.toPar)} />
      </div>
    </div>
  );
}

function PrintStrokes({ m }: { m: CardModel }) {
  if (!m.sg) return null;
  const cells: Array<[string, number | null]> = [['Strokes gained', m.sg.total], ...m.sg.legs.map((l): [string, number | null] => [l.label, l.value])];
  return (
    <div className="ch-rcard-sg" aria-hidden="true">
      {cells.map(([label, v]) => (
        <span key={label}>
          <i data-t={label} />
          <b data-t={formatSigned(v)} />
        </span>
      ))}
    </div>
  );
}

/** What only the paper shows. A round posted as a total has no table, so these are its whole print. */
export function PrintOnly({ m }: { m: CardModel }) {
  return (
    <>
      <PrintHead m={m} />
      <PrintStrokes m={m} />
    </>
  );
}

/** `just`: opened straight from Post round (the quiet line under the card). The card is whole in its first frame either way (3.12). */
export function RoundCard({ review: r, model: m, phone, just, sel, onPick }: { review: ChRoundReview; model: CardModel; phone: boolean; just: boolean; sel: number; onPick: (n: number) => void }) {
  const story = useMemo(() => (just ? storyLine(r) : null), [just, r]);
  // Whatever the tee facts are: a missing one drops out with its mark.
  const sub = [r.tee, r.teeFacts, m.partial ? holesLine(m).replace('Thru', 'thru') : null].filter(Boolean).join(', ');
  return (
    <div id="ch-rcard" className="ch-rcard-wrap ch-rprint-keep">
      <Tile title="Scorecard" code="CH-11920" className="ch-rcard ch-rv-tile">
        {sub && <p className="ch-rv-sub ch-num">{sub}</p>}
        <CardTables m={m} wide={!phone} sel={sel} onPick={onPick} />
        {story && (
          <p className="ch-rcard-story" data-ch-code="CH-11924">
            {story}
          </p>
        )}
      </Tile>
      <PrintOnly m={m} />
    </div>
  );
}

/** The sheet Share opens: the picture as it will go, and what to leave off it. */
export function ShareCard({ open, onClose, model, dateIso }: { open: boolean; onClose: () => void; model: CardModel; dateIso: string }) {
  const toast = useToast();
  const [sg, setSg] = useState(true);
  const [tally, setTally] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [canShare, setCanShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<ChSaveFailure | null>(null);
  const name = useMemo(() => cardFileName(model, dateIso), [model, dateIso]);
  const hasTally = model.rows.putts || model.rows.fir || model.rows.gir;
  const showSg = sg && model.sg != null;
  const showTally = tally && hasTally;

  // The picture is made before the player taps Share, so the tap itself only hands a finished file to the share sheet (a
  // browser lets a share follow a tap, not a wait for fonts and drawing).
  useEffect(() => {
    if (!open) return;
    let alive = true;
    let url: string | null = null;
    setFailed(false);
    setRefused(null);
    // The last picture stays in view while the next is drawn, but it is not the one these switches ask for: it can't be sent.
    setFile(null);
    const lost = () => {
      setSrc(null);
      setFailed(true);
    };
    (async () => {
      const canvas = await renderCardCanvas(model, { sg: showSg, tally: showTally });
      const blob = canvas ? await canvasBlob(canvas) : null;
      if (!alive) return;
      if (!blob) return lost();
      const f = new File([blob], name, { type: 'image/png' });
      url = URL.createObjectURL(f);
      setFile(f);
      setSrc((was) => {
        if (was) URL.revokeObjectURL(was);
        return url;
      });
      setCanShare(canShareFile(typeof navigator === 'undefined' ? undefined : navigator, f));
    })().catch((err: unknown) => {
      chReport(err, { surface: 'rounds.card', action: 'rounds.card.render', severity: 'low' });
      if (alive) lost();
    });
    return () => {
      alive = false;
    };
  }, [open, model, showSg, showTally, name, tries]);
  // The picture's address goes with the page; each new picture lets go of the one before it, above.
  const live = useRef<string | null>(null);
  useEffect(() => {
    live.current = src;
  }, [src]);
  useEffect(
    () => () => {
      if (live.current) URL.revokeObjectURL(live.current);
    },
    [],
  );

  const send = async () => {
    if (!file || busy) return;
    setBusy(true);
    setRefused(null);
    try {
      const res = await deliverCard(file, `${model.course} · ${figure(model.total.score)}`, {
        nav: typeof navigator === 'undefined' ? undefined : navigator,
        download: (f) => downloadFile(f),
        inApp: chInApp(),
      });
      if (res === 'cancelled') return;
      haptic('success');
      if (res === 'downloaded') toast({ tone: 'done', title: 'Card saved', body: name, code: 'CH-11922' });
      onClose();
    } catch {
      // The share sheet or download was refused by the browser (deliverCard already turns a cancel into 'cancelled'): told, not reported.
      chTrail('rounds card share failed');
      haptic('error');
      setRefused({ title: 'Couldn’t share the card', body: 'Try again, or save the image from the preview.', code: 'CH-11923' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      code="CH-11921"
      open={open}
      head="large"
      onClose={onClose}
      width={712}
      title="Share this card"
      description="Drawn on this device. It goes nowhere until you choose where."
      className="ch-rcard-sheet"
      footer={
        <>
          <SaveFailed failure={refused} />
          <Button data-ctl="CTL-P011-062" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P011-063" variant="primary" leftIcon={canShare ? Share : Download} onClick={() => void send()} disabled={!file && !busy} busy={busy}>
            {canShare ? (busy ? 'Sharing…' : 'Share') : busy ? 'Saving…' : 'Save image'}
          </Button>
        </>
      }
    >
      <div className="ch-rcard-share">
        {failed ? (
          <div className="ch-rcard-share__fail">
            <InlineNotice title="The card couldn’t be drawn" body="The round is unchanged." onRetry={() => setTries((n) => n + 1)} />
          </div>
        ) : (
          <div className="ch-rcard-share__pic" aria-busy={!file || undefined}>
            {src ? (
              <img src={src} alt={`Scorecard: ${model.course}, ${figure(model.total.score)}, ${formatToPar(model.total.toPar)}`} />
            ) : (
              <span className={'ch-rcard-share__hold' + (model.bands.length === 1 ? ' is-nine' : model.bands.length ? '' : ' is-total')} style={{ aspectRatio: `${CARD_W} / ${cardHeight(model, { sg: showSg, tally: showTally })}` }} role="img" aria-label="Drawing the card" />
            )}
          </div>
        )}
        <div className="ch-rcard-share__opts">
          {model.sg && <Switch checked={sg} onChange={setSg} label="Strokes gained" />}
          {hasTally && <Switch checked={tally} onChange={setTally} label="Putts, fairways and greens" />}
        </div>
      </div>
    </Modal>
  );
}
