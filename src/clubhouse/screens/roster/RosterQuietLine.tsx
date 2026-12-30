/**
 * roster-02: the team has gone quiet, said once above the list in Home's own words (`teamQuietLine`), in place of the same
 * note on every row. Nothing is drawn when it hasn't.
 */
export function RosterQuietLine({ text }: { text: string | null | undefined }) {
  return text ? <p className="ch-rs-quiet">{text}</p> : null;
}
