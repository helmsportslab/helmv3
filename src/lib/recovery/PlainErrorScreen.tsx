'use client';

const STYLE = `
.ge{color-scheme:light dark;--bg:#fbf9f4;--title:#0b3a25;--body:#3a3833;--quiet:#46433d;--key:#0b3a25;--key-ink:#f4eedd;--key-press:#08301e;--alt:#fefdf9;--alt-ink:#1c1b18;--alt-edge:rgb(28 25 18 / 0.13);--medal:linear-gradient(180deg,#8d4235 0%,#74352b 100%);--medal-ink:#f8ede8;--rings:rgb(126 59 48 / 0.12);--focus:#1f6b45}
@media (prefers-color-scheme:dark){.ge{--bg:#101411;--title:#f1ecdf;--body:#e2dccd;--quiet:#d0c9b8;--key:#25734d;--key-ink:#f4eedd;--key-press:#1f6342;--alt:#212722;--alt-ink:#f1ecdf;--alt-edge:rgb(255 255 255 / 0.1);--rings:rgb(220 140 120 / 0.1);--focus:#6db488}}
.ge,.ge *{box-sizing:border-box}
.ge{background:var(--bg);font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',system-ui,sans-serif;-webkit-font-smoothing:antialiased;-webkit-tap-highlight-color:transparent;display:grid;place-items:center;min-height:100vh;min-height:100dvh;padding:calc(env(safe-area-inset-top) + 32px) calc(env(safe-area-inset-right) + 24px) calc(env(safe-area-inset-bottom) + 32px) calc(env(safe-area-inset-left) + 24px)}
.ge--cover{position:fixed;inset:0;z-index:2147483000;overflow:auto}
.ge__in{display:flex;flex-direction:column;align-items:center;gap:12px;max-width:420px;text-align:center}
.ge__art{position:relative;display:grid;place-items:center;width:148px;height:148px;margin-bottom:4px}
.ge__art::before{content:'';position:absolute;inset:0;border-radius:50%;background:repeating-radial-gradient(circle at center,var(--rings) 0 1px,transparent 1.5px 17px);-webkit-mask:radial-gradient(circle,#000 20%,transparent 55%);mask:radial-gradient(circle,#000 20%,transparent 55%)}
.ge__ic{position:relative;display:grid;place-items:center;width:64px;height:64px;border-radius:20px;background:var(--medal);color:var(--medal-ink);box-shadow:0 1px 2px rgb(28 25 18 / 0.18),0 8px 18px -8px rgb(28 25 18 / 0.4)}
.ge__title{margin:0;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-0.01em;color:var(--title)}
.ge__body{margin:0;max-width:34ch;font-size:15px;line-height:20px;color:var(--body)}
.ge__a{display:flex;flex-direction:column;align-self:stretch;gap:10px;margin-top:12px}
.ge__btn{display:flex;align-items:center;justify-content:center;min-height:50px;padding:0 20px;border-radius:14px;font:inherit;font-size:17px;line-height:22px;font-weight:600;text-decoration:none;cursor:pointer;border:0;touch-action:manipulation}
.ge__btn[disabled]{opacity:0.6;cursor:default}
.ge__btn:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.ge__btn--primary{background:var(--key);color:var(--key-ink);box-shadow:0 0 0 1px rgb(14 70 44 / 0.6),inset 0 1px 0 rgb(255 255 255 / 0.1)}
.ge__btn--primary:active{background:var(--key-press)}
.ge__btn--secondary{background:var(--alt);color:var(--alt-ink);box-shadow:0 0 0 1px var(--alt-edge),0 1px 2px rgb(28 25 18 / 0.08)}
.ge__btn--secondary:active{opacity:0.85}
.ge__ref{margin:6px 0 0;font-size:13px;line-height:18px;color:var(--quiet);font-variant-numeric:tabular-nums}
@media (min-width:600px){.ge__a{flex-direction:row;justify-content:center;align-self:auto}.ge__btn{min-height:44px;font-size:15px}}
@media (prefers-reduced-motion:no-preference){.ge__in{animation:ge-in 240ms cubic-bezier(0.2,0.8,0.2,1) backwards}@keyframes ge-in{from{opacity:0;transform:translateY(4px)}}}
`;

interface PlainErrorScreenProps {
  title: string;
  body: string;
  onRetry: () => void;
  /** Default "Try again". */
  retryLabel?: string;
  busy?: boolean;
  home?: { href: string; label: string };
  /** The error's digest, small underneath, for support. */
  reference?: string;
  /** The state's catalog number, for the Bridge and the tests. */
  code?: string;
  /** Drawn over whatever is left of the page, when the page around it did not go with it. */
  cover?: boolean;
  /** Development only: the error itself. */
  detail?: string;
}

/**
 * The one small error screen: what happened, Try again, a way Home. It carries its own look and imports nothing, because
 * it is what is left when the app's own files are the thing that failed, and because every page carries it in its first
 * files (ALL-C12). global-error.tsx draws it as the whole page; a GolfHelm route draws it outside the shell.
 */
export function PlainErrorScreen({ title, body, onRetry, retryLabel = 'Try again', busy = false, home, reference, code, cover = false, detail }: PlainErrorScreenProps) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />
      <main className={cover ? 'ge ge--cover' : 'ge'} role="alert" data-ch-code={code}>
        <div className="ge__in">
          <span className="ge__art" aria-hidden="true">
            <span className="ge__ic">
              {/* lucide's circle-alert, inline: this screen loads nothing it can do without. */}
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" x2="12" y1="8" y2="12" />
                <line x1="12" x2="12.01" y1="16" y2="16" />
              </svg>
            </span>
          </span>
          <h1 className="ge__title">{title}</h1>
          <p className="ge__body">{body}</p>
          <div className="ge__a">
            {/* eslint-disable-next-line helm/no-raw-button -- this screen can stand without the app's CSS, which the app's Button needs; it styles its own key */}
            <button type="button" className="ge__btn ge__btn--primary" onClick={onRetry} disabled={busy}>
              {busy ? 'Trying again…' : retryLabel}
            </button>
            {home && (
              <a className="ge__btn ge__btn--secondary" href={home.href}>
                {home.label}
              </a>
            )}
          </div>
          {reference && <p className="ge__ref">Reference {reference}</p>}
          {detail && <pre className="ge__ref">{detail}</pre>}
        </div>
      </main>
    </>
  );
}
