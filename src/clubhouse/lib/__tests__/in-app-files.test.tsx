import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Inside the iOS app (Capacitor 9's WKWebView) a blob `<a download>` and `window.print()` both do nothing, with no error
 * (App Review risk check, 16 Dec 2026). So in the app every file leaves through the share sheet, Print becomes a PDF for
 * the share sheet, and nothing claims a file went out when the sheet did not take it.
 */
const native = vi.hoisted(() => ({ on: true }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => native.on }));
vi.mock('../track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

const pdf = vi.hoisted(() => ({ save: vi.fn(), addPage: vi.fn(), addImage: vi.fn() }));
vi.mock('html2canvas', () => ({
  default: vi.fn(async () => {
    const c = document.createElement('canvas');
    c.width = 1632;
    c.height = 2112;
    return c;
  }),
}));
vi.mock('jspdf', () => ({
  jsPDF: vi.fn(function JsPdf() {
    return {
      internal: { pageSize: { getWidth: () => 612, getHeight: () => 792 } },
      addPage: pdf.addPage,
      addImage: pdf.addImage,
      save: pdf.save,
      output: () => new Blob(['%PDF'], { type: 'application/pdf' }),
    };
  }),
}));

import { ChInAppShareUnavailable, chShareFile } from '../in-app-files';
import { saveCsv } from '../csv';
import { deliverCard } from '../../screens/rounds/card/share-card';
import { printNode, printPlan } from '../../screens/coachhelm/plan/PrintPlan';
import { toSheetModel } from '../../screens/coachhelm/plan/sheet/plan-sheet-model';
import { PP_COACHES, PP_NAMES, PP_PLAN_PART } from '../../preview/fixtures-practice-plan';

const realShare = Object.getOwnPropertyDescriptor(navigator, 'share');
const realCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');

function stubShare(share: ((data: ShareData) => Promise<void>) | undefined, can = true) {
  Object.defineProperty(navigator, 'share', { configurable: true, value: share ? vi.fn(share) : undefined });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: vi.fn(() => can) });
}
const shareMock = () => navigator.share as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => {
  native.on = true;
  pdf.save.mockClear();
  Object.defineProperty(document, 'fonts', { configurable: true, value: { ready: Promise.resolve(), status: 'loaded' } });
});
afterEach(() => {
  vi.restoreAllMocks();
  if (realShare) Object.defineProperty(navigator, 'share', realShare);
  else delete (navigator as { share?: unknown }).share;
  if (realCanShare) Object.defineProperty(navigator, 'canShare', realCanShare);
  else delete (navigator as { canShare?: unknown }).canShare;
});

describe('chShareFile', () => {
  const file = new File(['x'], 'card.png', { type: 'image/png' });

  it('hands the file to the share sheet, and closing the sheet is not a failure', async () => {
    stubShare(async () => {});
    await expect(chShareFile(file, 'Card')).resolves.toBe('shared');
    expect(shareMock().mock.calls[0]![0]).toEqual({ files: [file], title: 'Card' });
    stubShare(async () => {
      throw new DOMException('closed', 'AbortError');
    });
    await expect(chShareFile(file)).resolves.toBe('cancelled');
  });

  it('throws when there is no sheet, or it will not take the file, or it refuses', async () => {
    stubShare(undefined);
    await expect(chShareFile(file)).rejects.toBeInstanceOf(ChInAppShareUnavailable);
    stubShare(async () => {}, false);
    await expect(chShareFile(file)).rejects.toBeInstanceOf(ChInAppShareUnavailable);
    stubShare(async () => {
      throw new DOMException('no', 'NotAllowedError');
    });
    await expect(chShareFile(file)).rejects.toThrow('no');
  });
});

describe('exports in the app', () => {
  const csv = { name: 'roster.csv', head: ['Player'], rows: [['Ava']] };

  it('saveCsv shares even on a wide screen, and never falls back to a download', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    stubShare(async () => {});
    await expect(saveCsv(csv, { share: false })).resolves.toBe('shared');
    expect(shareMock().mock.calls[0]![0].files[0].name).toBe('roster.csv');

    stubShare(async () => {}, false);
    await expect(saveCsv(csv, { share: true })).rejects.toBeInstanceOf(ChInAppShareUnavailable);
    expect(click).not.toHaveBeenCalled();
  });

  it('saveCsv still downloads on the web', async () => {
    native.on = false;
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    stubShare(async () => {}, false);
    await expect(saveCsv(csv, { share: true })).resolves.toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('the round card throws instead of "downloading" in the app', async () => {
    const file = new File(['x'], 'card.png', { type: 'image/png' });
    const download = vi.fn();
    await expect(deliverCard(file, 'Card', { nav: {}, download, inApp: true })).rejects.toBeInstanceOf(ChInAppShareUnavailable);
    const refused = {
      share: vi.fn(async () => {
        throw new DOMException('no', 'NotAllowedError');
      }),
      canShare: () => true,
    };
    await expect(deliverCard(file, 'Card', { nav: refused, download, inApp: true })).rejects.toThrow('no');
    expect(download).not.toHaveBeenCalled();
    // On the web the same refusal still saves the picture.
    await expect(deliverCard(file, 'Card', { nav: refused, download })).resolves.toBe('downloaded');
    expect(download).toHaveBeenCalledTimes(1);
  });
});

describe('Print in the app', () => {
  const plan = () =>
    toSheetModel({ body: PP_PLAN_PART.draft.body, title: 'Tuesday range', team: 'Demo', start: new Date('2026-11-05T19:00:00Z'), end: null, zone: 'UTC', coaches: PP_COACHES, names: PP_NAMES, state: 'Published' }, 'coach');

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/jpeg;base64,');
  });

  it('printPlan never calls window.print: it shares the sheet as a PDF', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    stubShare(async () => {});
    await expect(printPlan(plan())).resolves.toBe(true);
    expect(print).not.toHaveBeenCalled();
    const sent = shareMock().mock.calls[0]![0] as ShareData;
    expect(sent.files?.[0]?.name).toBe('Tuesday range.pdf');
    expect(sent.files?.[0]?.type).toBe('application/pdf');
    expect(pdf.save).not.toHaveBeenCalled();
    // Nothing is left on the page.
    expect(document.querySelector('.ch-cp-print-root')).toBeNull();
  });

  it('says nothing came of it when the share sheet will not take the PDF, and saves no file', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    stubShare(async () => {}, false);
    await expect(printNode(<p>sheet</p>, { name: 'x.pdf', title: 'x', keepWhole: '.row', sheets: '.page' })).resolves.toBe(false);
    expect(print).not.toHaveBeenCalled();
    expect(pdf.save).not.toHaveBeenCalled();
  });

  it('on the web Print is still the browser print', async () => {
    native.on = false;
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    stubShare(async () => {});
    await expect(printNode(<p>sheet</p>, { name: 'x.pdf', title: 'x', keepWhole: '.row' })).resolves.toBe(true);
    expect(print).toHaveBeenCalledTimes(1);
    expect(navigator.share).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('afterprint'));
  });
});
