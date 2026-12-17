'use client';

import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { clubhouseFontVariables } from '../../../lib/fonts';
import { chInApp, chShareFile } from '../../../lib/in-app-files';
import { chReport } from '../../../lib/track';
import { pageCuts } from './page-cuts';
import { PracticePlanSheet } from './sheet/PracticePlanSheet';
import type { PlanSheetModel } from './sheet/plan-sheet-model';

/** What a screen says when a print or PDF came to nothing: on the web Print can still save one; the app has no print, so it says try again. */
export function pdfFailedToast(inApp: boolean) {
  return { tone: 'error' as const, title: 'Couldn’t make the PDF', body: inApp ? 'Nothing was shared. Try again.' : 'Print can still save one.' };
}

/** The one plan sheet as a PDF: its file name, the share sheet's title, and the rows a page break must not cut. */
function planPdf(plan: PlanSheetModel): ChPdfJob {
  return { name: `${plan.title.replace(/[^\w ]+/g, '').trim() || 'Practice plan'}.pdf`, title: plan.title, keepWhole: '.drow, .pp-rot' };
}

/**
 * Browser print of the one sheet: a portal root, its paper size, two frames and the fonts, then `window.print()`; all gone on `afterprint`. In the iOS app,
 * which has no print, the sheet goes to the share sheet as a PDF instead (`printNode`). `false` means nothing came of it, so the caller can say so.
 */
export async function printPlan(plan: PlanSheetModel): Promise<boolean> {
  return printNode(<PracticePlanSheet plan={plan} density="print" />, planPdf(plan));
}

/**
 * Puts printed pages on the page, synchronously: the print root (which the print rules show alone) and its paper size.
 * Returns what takes them away. printNode uses it before `window.print()`; the print studio also uses it from
 * `beforeprint`, so the browser's own Print (Cmd+P) prints the sheets, not the studio's controls (GAP-R-16).
 */
export function mountPrintRoot(node: ReactNode): () => void {
  // A second Print replaces the first; iOS often never fires afterprint in the home-screen app.
  document.querySelectorAll('.ch-cp-print-root').forEach((el) => el.remove());
  const host = document.createElement('div');
  // The font variables live on the Clubhouse root, which this host is outside of. Without them `--ch-font-sans` is invalid, every `font: var(--ch-type-*)`
  // falls back to the browser's default, and the sheet prints in one size of system type (seen in WebKit's print render, 10 Nov 2026).
  host.className = `ch-cp-print-root ${clubhouseFontVariables}`;
  // The print root sits outside the app's tree, and the type and space tokens live on this attribute.
  host.setAttribute('data-ui', 'clubhouse');
  document.body.appendChild(host);
  const paper = document.createElement('style');
  paper.textContent = '@page { margin: 16mm; }';
  document.head.appendChild(paper);
  const root = createRoot(host);
  flushSync(() => root.render(node));
  return () => {
    root.unmount();
    host.remove();
    paper.remove();
  };
}

/**
 * Any printed pages (the print studio's pick) through the same root and paper. The iOS app's web view has no print (`window.print()` does nothing there, with
 * no error), so in the app the same pages are drawn to a PDF and handed to the share sheet, whose Print and Save to Files do the rest (`pdf`). Resolves
 * `false` when nothing came of it; on the web, once the print dialog has been asked for.
 */
export async function printNode(node: ReactNode, pdf: ChPdfJob): Promise<boolean> {
  if (chInApp()) return sharePdf(node, pdf);
  const unmount = mountPrintRoot(node);
  // iOS only honours print inside the tap, so it doesn't wait when the fonts are already in.
  if (document.fonts.status !== 'loaded') {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }
  const done = () => {
    window.removeEventListener('afterprint', done);
    window.removeEventListener('focus', done);
    unmount();
  };
  window.addEventListener('afterprint', done);
  window.addEventListener('focus', done);
  window.print();
  return true;
}

/** What a PDF of printed pages needs: its file name, the share sheet's title, the parts a page break must not cut, and (for the print studio) each sheet. */
export interface ChPdfJob {
  name: string;
  title: string;
  /** Selector for what must stay whole across a page break (a schedule row, a rotation, a drill). */
  keepWhole: string;
  /** Selector for pieces that are each already one sheet of US Letter (8.5in wide, 16mm padding): each starts a new page, with no margin added. */
  sheets?: string;
}

/**
 * A real file: the sheet drawn to letter pages, offered to the system share sheet where it takes files and saved
 * everywhere else (FID-PRAC-6). `false` means nothing came of it, so the caller can say so and offer Print.
 */
export async function sharePlanPdf(plan: PlanSheetModel): Promise<boolean> {
  return sharePdf(<PracticePlanSheet plan={plan} density="print" />, planPdf(plan));
}

/**
 * Printed pages drawn to letter pages and handed over: the share sheet where it takes files, a download everywhere else. In the iOS app there are no
 * downloads, so there it is the share sheet or nothing (`false`), never a download that silently goes nowhere.
 */
export async function sharePdf(node: ReactNode, job: ChPdfJob): Promise<boolean> {
  const host = document.createElement('div');
  host.className = `ch-cp-print-root ch-cp-pdf-root ${clubhouseFontVariables}`;
  host.setAttribute('data-ui', 'clubhouse');
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(node));
    await document.fonts.ready;
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
    const canvas = await html2canvas(host, { scale: 2, backgroundColor: '#ffffff', windowWidth: 816 });
    const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    // A print studio sheet carries its own 16mm margin, so it fills the page; a plain sheet gets the page's margin.
    const margin = job.sheets ? 0 : 36;
    const w = pageW - margin * 2;
    const scale = w / canvas.width;
    const slice = Math.floor((pageH - margin * 2) / scale);
    // A page ends between rows, never through one: the sheet is cut above the schedule row or rotation that would not fit (it used to be cut every
    // `slice` pixels, wherever that fell).
    const k = canvas.width / Math.max(1, host.offsetWidth);
    const hostTop = host.getBoundingClientRect().top;
    const span = (el: Element) => {
      const r = el.getBoundingClientRect();
      return [(r.top - hostTop) * k, (r.bottom - hostTop) * k] as const;
    };
    const blocks = [...host.querySelectorAll(job.keepWhole)].map(span);
    // Each print studio sheet starts its own page; anything else is one run, cut where it must be.
    const pieces = job.sheets ? [...host.querySelectorAll(job.sheets)].map(span) : [];
    const runs: ReadonlyArray<readonly [number, number]> = pieces.length > 0 ? pieces : [[0, canvas.height]];
    let first = true;
    for (const [from, to] of runs) {
      let top = from;
      const inside = blocks.filter(([a, b]) => a >= from && b <= to).map(([a, b]) => [a - from, b - from] as const);
      for (const end of [...pageCuts(to - from, slice, inside).map((c) => c + from), to]) {
        const height = Math.max(1, Math.round(end - top));
        const part = document.createElement('canvas');
        part.width = canvas.width;
        part.height = height;
        part.getContext('2d')?.drawImage(canvas, 0, -Math.round(top));
        if (!first) pdf.addPage();
        first = false;
        pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, w, height * scale);
        top = end;
      }
    }
    const file = new File([pdf.output('blob')], job.name, { type: 'application/pdf' });
    if (chInApp()) {
      // Throws when the share sheet won't take the file: reported below, and the caller says nothing came of it.
      await chShareFile(file, job.title);
      return true;
    }
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: job.title });
      } catch (e) {
        // Closing the share sheet isn't a failure.
        if ((e as Error).name !== 'AbortError') throw e;
      }
      return true;
    }
    pdf.save(job.name);
    return true;
  } catch (err) {
    // The caller says so and offers Print; the cause (a chunk that didn't load, a canvas the browser refused) is reported.
    chReport(err, { surface: 'coachhelm.plan', action: 'sharePlanPdf', severity: 'low' });
    return false;
  } finally {
    root.unmount();
    host.remove();
  }
}
