'use client';

import { useEffect, useState } from 'react';
import { SHARE_COPY, SHARE_LABEL } from '../../live/copy';
import type { LiveShare } from '../../live/model';
import { SHARE_LEVELS } from '../../live/share';
import { browserSharePorts, type LiveSharePorts } from '../../live/share-ports';
import { InlineNotice } from '../../ui/Notices';
import { Select } from '../../ui/Select';
import { Card, Row, useInstantSave } from './parts';
import { ActionRow, Group, InfoRow, PickerRow } from './phone/ui';
import '../../styles/live.css';

/**
 * Settings, "Live rounds" (player, 4.6): two rows. Practice rounds is a menu of the three levels (the default a new
 * practice round starts at; round setup can still change it for one round). Qualifier rounds has one allowed level,
 * coaches, so it is read-only with the reason. Nothing is drawn until the live table exists (`loadPrefs` answers
 * null); a read that fails keeps the card with Try again (CH-8220), and the answer comes with the player's own default.
 */

const OPTIONS = SHARE_LEVELS.map((value) => ({ value, label: SHARE_LABEL[value] }));

export function useLivePrefs(ports: LiveSharePorts = browserSharePorts) {
  const [practiceShare, setPracticeShare] = useState<LiveShare | null>(null);
  const [failed, setFailed] = useState(false);
  const [reads, setReads] = useState(0);
  useEffect(() => {
    let alive = true;
    ports.loadPrefs().then(
      (p) => {
        if (!alive) return;
        setPracticeShare(p?.practiceShare ?? null);
        setFailed(false);
      },
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [ports, reads]);
  // The same save as every other choice here: the new level shows at once, goes back when the database refuses, says Saved by
  // its row, and Try again moves the menu too.
  const save = useInstantSave('livePrefs');
  const set = (share: LiveShare) => {
    const before = practiceShare;
    void save.run({
      key: 'practice_share',
      apply: () => setPracticeShare(share),
      rollback: () => setPracticeShare(before),
      write: () => ports.setPrefs(share),
      failed: 'Couldn’t change who can follow',
      code: 'CH-16664',
    });
  };
  return { practiceShare, failed, retry: () => setReads((n) => n + 1), pending: save.pending.has('practice_share'), saved: save.saved.has('practice_share'), set };
}

export function LiveRoundsCard({ ports }: { ports?: LiveSharePorts }) {
  const { practiceShare, failed, retry, pending, saved, set } = useLivePrefs(ports);
  if (practiceShare === null && failed) {
    return (
      <Card id="set-live" title="Live rounds" description="Who can follow a round while you play it.">
        <InlineNotice code="CH-8220" title="Your choice didn’t load." body="Nothing was changed. Try again." onRetry={retry} />
      </Card>
    );
  }
  if (practiceShare === null) return null;
  return (
    <Card id="set-live" title="Live rounds" description="Who can follow a round while you play it. They see your score and the hole you’re on, not your location.">
      <Row label="Practice rounds" htmlFor="set-live-practice" saved={saved} code="CH-16661">
        <Select<LiveShare> id="set-live-practice" value={practiceShare} options={OPTIONS} disabled={pending} onChange={set} />
      </Row>
      <Row label="Qualifier rounds" help={SHARE_COPY.qualifierCaption} code="CH-16662">
        <span className="ch-set-value">{SHARE_LABEL.coaches}</span>
      </Row>
    </Card>
  );
}

export function LiveRoundsGroup({ ports }: { ports?: LiveSharePorts }) {
  const { practiceShare, failed, retry, pending, saved, set } = useLivePrefs(ports);
  if (practiceShare === null && failed) {
    return (
      <Group title="Live rounds" code="CH-8220" note="Your choice didn’t load. Nothing was changed.">
        <ActionRow data-ctl="CTL-P008-127" label="Try again" onClick={retry} />
      </Group>
    );
  }
  if (practiceShare === null) return null;
  return (
    // L-039: one group footer says both things; the Qualifier rounds row is a plain row like its sibling.
    <Group title="Live rounds" note={`${SHARE_COPY.helper} ${SHARE_COPY.qualifierCaption}`}>
      <PickerRow<LiveShare> label="Practice rounds" value={practiceShare} options={OPTIONS} disabled={pending} saved={saved} onPick={set} />
      <InfoRow label="Qualifier rounds" value={SHARE_LABEL.coaches} />
    </Group>
  );
}
