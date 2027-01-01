"use client";

import { ChartNoAxesColumn, ClipboardCheck, Flag, Lock, Users } from "lucide-react";
import type { ReactNode } from "react";
import { useChPhone } from "../../../lib/use-phone";
import { SkelLine, Skeleton } from "../../../ui/States";
import { TileLoading } from "../../../ui/Tile";
import "../../../styles/coachhelm.css";
import "../../../styles/coachhelm-file.css";
import "../../../styles/coachhelm-gap.css";

/**
 * The file's cards in waiting, for the coach's file and the player's Your reads: each is the loaded card's own Tile with its real
 * title, and bars at the heights of the lines they stand for, so nothing moves when the words land. Drawn inside an inert,
 * hidden block (FileSkeleton, YourWeekSkeleton), so no title is read out twice.
 */

/** A read's row: its title, then the chip and the line beside it (`.r--chip`). */
const ReadRow = ({ width, worth }: { width: string; worth: boolean }) => (
  <div className="r r--chip r--seat static">
    <span className="ch-br-seat ch-br-seat--wash" />
    <Skeleton width={78} height={22} />
    <span className="r__t">
      <b>
        <SkelLine line={22} bar={13} width={width} />
      </b>
      <small>
        <SkelLine line={20} bar={11} width={150} />
      </small>
    </span>
    {worth && (
      <span className="worth">
        <Skeleton width={64} height={13} />
        <span className="ch-br-meter" />
      </span>
    )}
  </div>
);

/** The green card: whose read it is, the title, the gap scale, the sentence, the evidence line and
    what stands under it: a coach's key, or the player's one line. */
export const FeatureWaiting = ({ coach }: { coach: boolean }) => {
  const phone = useChPhone();
  return (
    <section className="feat ch-br-frame ch-br-green" data-ch-wait-card="feat">
      <SkelLine line={coach ? 28 : 20} bar={12} width="44%" />
      <SkelLine line={phone ? 28 : 34} bar={20} width="78%" />
      <div className="feat__gap">
        <div className="ch-gap">
          <SkelLine line={phone ? 62 : 74} bar={34} width={72} />
          <div className="ch-gap__l" />
          <SkelLine line={58} bar={16} width="100%" />
          <SkelLine line={20} bar={11} width="52%" />
        </div>
      </div>
      <div>
        <SkelLine line={20} bar={11} width="96%" />
        {(coach || phone) && <SkelLine line={20} bar={11} width="90%" />}
        <SkelLine line={20} bar={11} width="58%" />
      </div>
      <SkelLine line={19} bar={11} width="52%" />
      {coach ? (
        <div className="feat__acts">
          <Skeleton width={168} height={44} radius={999} />
          <Skeleton width={136} height={44} radius={999} />
        </div>
      ) : (
        <SkelLine line={20} bar={11} width="46%" />
      )}
    </section>
  );
};

export const PlanWaiting = ({ title, coach }: { title: string; coach: boolean }) => (
  <TileLoading icon={Flag} rank="rim" title={title} flush>
    {coach ? (
      <div className="ch-hf-b">
        <div className="hs">
          {[0, 1, 2].map((i) => (
            <div className="hs__s" key={i}>
              <i />
              <SkelLine line={20} bar={11} width="70%" />
              <SkelLine line={18} bar={10} width="44%" />
            </div>
          ))}
        </div>
      </div>
    ) : (
      <div className="ch-hf-b">
        <div className="ch-hf-start">
          <div className="cb-p">
            <SkelLine line={20} bar={11} width="96%" />
            <SkelLine line={20} bar={11} width="62%" />
          </div>
          <Skeleton width={164} height={44} radius={999} />
        </div>
      </div>
    )}
  </TileLoading>
);

/** The last rounds: the average, the plot at its own height, and the two rounds that open. */
export const FormWaiting = () => (
  <TileLoading icon={ChartNoAxesColumn} title="Last 10 rounds" flush>
    <div className="ch-hf-b form">
      <div className="form__h">
        <SkelLine line={54} bar={26} width={96} />
      </div>
      <Skeleton width="100%" height={148} shape="solid" />
    </div>
    <div className="rows">
      {[0, 1].map((i) => (
        <div className="r r--form static" key={i}>
          <span />
          <span className="r__t">
            <SkelLine line={22} bar={13} width="44%" />
            <SkelLine line={20} bar={11} width="62%" />
          </span>
        </div>
      ))}
    </div>
  </TileLoading>
);

export const FieldWaiting = () => {
  const phone = useChPhone();
  return (
    <TileLoading icon={Users} title="Last round in context" flush>
      <div className="ch-hf-b">
        <div className="field">
          <div className="field__t">
            <SkelLine line={22} bar={13} width="62%" />
            <SkelLine line={20} bar={11} width="94%" />
            <SkelLine line={22} bar={11} width="80%" />
          </div>
          <Skeleton width={phone ? 76 : 97} height={phone ? 69 : 81} shape="solid" />
        </div>
        <div className="dots" />
        <SkelLine line={19} bar={10} width="100%" />
      </div>
    </TileLoading>
  );
};

/** `team`: the coach's card has the team's key under the legs, and names the rounds and the standing in two lines. */
export const StrokesWaiting = ({ team = false }: { team?: boolean }) => (
  <TileLoading title="Where the strokes go" flush>
    <div className="sg">
        {["Off the tee", "Approach", "Around the green", "Putting"].map((leg) => (
          <div className="sg__row" key={leg}>
            <span className="ch-br-seat ch-br-seat--wash" />
            <span className="sg__n">{leg}</span>
            <span className="sg__trk" />
            <Skeleton width={36} height={13} />
            <span className="sg__go" />
          </div>
        ))}
        <div className="sg__foot">
          {team && <SkelLine line={18} bar={10} width="40%" />}
          <span className="sg__sum"><Skeleton width={72} height={13} /></span>
        </div>
    </div>
    <div className="ch-hf-n">
      <SkelLine line={20} bar={11} width="72%" />
      {team && <SkelLine line={20} bar={11} width="40%" />}
    </div>
  </TileLoading>
);

export const ReadsWaiting = ({ title, rows }: { title: string; rows: number }) => (
  <TileLoading title={title} flush>
    <div className="rows">
      {Array.from({ length: rows }, (_, i) => (
        <ReadRow key={i} worth={rows > 1} width={`${82 - (i % 3) * 12}%`} />
      ))}
    </div>
  </TileLoading>
);

/** The coach's own plan for the player: its four labels are known, so they are drawn. */
export const IntentWaiting = ({ title }: { title: string }) => (
  <TileLoading icon={Lock} title={title} flush>
    <div className="ch-hf-b">
      <dl className="kv">
        {["Aim", "Alerts", "Watching"].map((k): ReactNode => [
          <dt key={k}>{k}</dt>,
          <dd key={`${k}-v`}>
            <SkelLine line={20} bar={11} width={96} />
          </dd>,
        ])}
      </dl>
    </div>
    <div className="ch-hf-n">
      <div className="ch-hf-44">
        <SkelLine line={44} bar={12} width={64} />
      </div>
    </div>
  </TileLoading>
);

export const TrackWaiting = ({ title }: { title: string }) => (
  <TileLoading icon={ClipboardCheck} title={title} flush>
    <div className="ch-hf-b">
      <div className="tr3">
        {["Focuses assigned", "Improved", "No change", "Got worse"].map((k) => (
          <div key={k}>
            <SkelLine line={34} bar={22} width={24} />
            <span>{k}</span>
          </div>
        ))}
      </div>
    </div>
  </TileLoading>
);
