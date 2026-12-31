'use client';
import { Button } from '../../../../ui/Button';

import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PhoneScreen } from '../../../../shell/PhoneScreen';
import { PhoneBar } from '../../../../ui/PhoneBar';
import { Icon } from '../../../../ui/Icon';
import { AskProse } from '../Prose';
import { KIND_LABEL, type AskArtifact } from './artifacts';
import { SaveCard } from './SaveCard';

/** A card in the stream: the tile scans while it writes. */
export function ArtifactCard({ artifact, writing, onOpen }: { artifact: AskArtifact; writing: boolean; onOpen: () => void }) {
  return (
    <button data-ctl="CTL-P013-062" type="button" className="acard" data-ch-press=".97" onClick={onOpen}>
      <span className={'tile' + (writing ? ' busy' : '')} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>
        <b>{artifact.title}</b>
        <span>{KIND_LABEL[artifact.kind]}</span>
      </span>
      <span className="go">Open</span>
    </button>
  );
}

const words = (key: string) => key.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** The artifact's words, never its raw data (ASK-1): text as prose; a record as labelled rows, a list as a list, however deep. */
export function ArtifactBody({ body }: { body: unknown }) {
  if (body == null) return null;
  if (typeof body === 'string') return <AskProse text={body} playersByName={{}} />;
  if (typeof body !== 'object') return <p className="ch-th-p">{String(body)}</p>;
  if (Array.isArray(body))
    return (
      <ul className="ch-th-list">
        {body.map((item, i) => (
          <li key={i}>
            <ArtifactBody body={item} />
          </li>
        ))}
      </ul>
    );
  return (
    <dl className="ch-ak-rec">
      {Object.entries(body as Record<string, unknown>)
        .filter(([key, v]) => v != null && v !== '' && !/(^|_)id$/.test(key))
        .map(([key, v]) => (
          <div key={key}>
            <dt>{words(key)}</dt>
            <dd>
              <ArtifactBody body={v} />
            </dd>
          </div>
        ))}
    </dl>
  );
}

function Versions({ n, at, onGo }: { n: number; at: number; onGo: (i: number) => void }) {
  if (n < 2) return null;
  return (
    <span className="vers ch-num">
      <button data-ctl="CTL-P013-063" type="button" aria-label="Earlier version" disabled={at === 0} onClick={() => onGo(at - 1)}>
        <Icon icon={ChevronLeft} size={16} />
      </button>
      {at + 1} of {n}
      <button data-ctl="CTL-P013-064" type="button" aria-label="Later version" disabled={at === n - 1} onClick={() => onGo(at + 1)}>
        <Icon icon={ChevronRight} size={16} />
      </button>
    </span>
  );
}

function Actions({ artifact, body, builderHref, onPublish, publishWaits }: { artifact: AskArtifact; body: unknown; builderHref: string | null; onPublish?: (title: string) => void; publishWaits?: boolean }) {
  const [saving, setSaving] = useState(false);
  // The plan's own Save row does the saving in the thread (one Save row, practice-plan 02). Everything else saves from here (E-APANEL).
  const words = artifact.kind !== 'practice_plan' && typeof body === 'string' && body.trim() ? body : null;
  if (!builderHref && !words) return null;
  return (
    <>
      {words && saving && <SaveCard title={artifact.title} body={words} onClose={() => setSaving(false)} />}
      <div className="apf">
        {builderHref && (
          <Button data-ctl="CTL-P013-065" variant="secondary" href={builderHref}>
            Edit in builder
          </Button>
        )}
        {words && (
          <Button data-ctl="CTL-P013-066" variant="secondary" aria-expanded={saving} onClick={() => setSaving(true)}>
            Save draft…
          </Button>
        )}
        {words && onPublish && (
          <Button data-ctl="CTL-P013-067" variant="primary" disabled={publishWaits} onClick={() => onPublish(artifact.title)}>
            Publish…
          </Button>
        )}
      </div>
    </>
  );
}

/** Desktop: the right pane, the chat usable beside it. Phone: a pushed screen under the green bar. Same body, same versions. */
export function ArtifactView({ artifact, phone, body, onClose, builderHref = null, onPublish, publishWaits }: { onPublish?: (title: string) => void; /** An answer is on its way: Publish asks through the chat, so it waits. */ publishWaits?: boolean; artifact: AskArtifact; phone: boolean; body: (versionBody: unknown) => ReactNode; onClose: () => void; builderHref?: string | null }) {
  const [at, setAt] = useState(artifact.versions.length - 1);
  const v = artifact.versions[Math.min(at, artifact.versions.length - 1)];
  // M-ASK-30: it slides back out, then leaves. With nothing to wait for (Animations off), it leaves at once.
  const root = useRef<HTMLElement>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving) return;
    const running = root.current?.getAnimations?.() ?? [];
    if (running.length === 0) return onClose();
    let live = true;
    void Promise.allSettled(running.map((a) => a.finished)).then(() => {
      if (live) onClose();
    });
    return () => {
      live = false;
    };
  }, [leaving, onClose]);
  const close = () => setLeaving(true);
  // A pushed screen: edge swipe back, focus and modality come with it, and its bar is the only one (ASK-3, MOB-ASK-5, MOB-ASK-19, MOT-14).
  if (phone) {
    return (
      <PhoneScreen labelledBy={`ch-ak-push-${artifact.id}`} className="ch-ak-push">
        <PhoneBar back={{ label: 'Ask', onBack: onClose }} title={artifact.title} titleId={`ch-ak-push-${artifact.id}`} />
        <div className="apb">{v && body(v.body)}</div>
        <div className="apdock">
          <Versions n={artifact.versions.length} at={at} onGo={setAt} />
          <Actions artifact={artifact} body={v?.body} builderHref={builderHref} onPublish={onPublish} publishWaits={publishWaits} />
        </div>
      </PhoneScreen>
    );
  }
  return (
    <aside ref={root} className={'ch-ak-pane' + (leaving ? ' is-leaving' : '')} aria-label={artifact.title}>
      <header>
        <span>
          <b>{artifact.title}</b>
          <small>{KIND_LABEL[artifact.kind]}</small>
        </span>
        <Versions n={artifact.versions.length} at={at} onGo={setAt} />
        <button data-ctl="CTL-P013-068" type="button" className="sb" aria-label="Close" onClick={close}>
          <Icon icon={X} size={16} />
        </button>
      </header>
      <div className="apb">{v && body(v.body)}</div>
      <Actions artifact={artifact} body={v?.body} builderHref={builderHref} onPublish={onPublish} publishWaits={publishWaits} />
    </aside>
  );
}
