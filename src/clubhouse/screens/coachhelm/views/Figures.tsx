import { Fragment } from 'react';

/** The engine writes a loss with a hyphen ("-0.20 per shot"); every figure on the page takes the true minus. A hyphen inside a word ("par-3") stays. */
export const minusesIn = (t: string): string => t.replace(/(^|[\s(+±])-(?=\d|\.\d)/g, '$1−');

/** The engine's words with their figures set right: the true minus, and a range with its unit, under a true dash ("125–175 yd", "6–20 ft") never broken over two lines. */
export function Figures({ text }: { text: string }) {
  const said = minusesIn(text).replace(/(\d)-(\d[\d.]*\s(?:yd|yds|yards|ft|feet)\b)/g, '$1–$2');
  const parts = said.split(/(\d[\d.]*–\d[\d.]*(?:\s(?:yd|yds|yards|ft|feet)\b)?)/);
  if (parts.length === 1) return parts[0];
  return parts.map((p, i) =>
    i % 2 === 1 ? (
      <span key={i} className="ch-hv-fig">
        {p}
      </span>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    ),
  );
}
