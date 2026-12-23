/**
 * RD-007 fix 2: what a tapped stat writes in the Ask box, said the way a coach says it. No React and no imports, so the
 * thread's data layer can use it too. Never pass a person's name, a date, an event title or a title the model wrote to
 * `statInWords`: those stay as written.
 */

/** The question the box opens with. */
export const askAboutWords = (rest: string): string => `Ask about ${rest.replace(/\.$/, '')}`;

const SG = /^(?:sg|strokes gained)\b[\s:,\-–—]*/i;
const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** "SG around green" as it reads in a sentence: "strokes gained around the green". */
function gained(label: string): string {
  const rest = lowerFirst(label.replace(SG, '')).replace(/^around green\b/i, 'around the green').replace(/^tee$/i, 'off the tee');
  return rest ? `strokes gained ${rest}` : 'strokes gained';
}

/** A stat's name as it reads inside a sentence. */
export function statInWords(label: string): string {
  if (SG.test(label)) return gained(label);
  const colon = label.indexOf(': ');
  const tail = colon < 0 ? '' : label.slice(colon + 2);
  const whole = SG.test(tail) ? `${label.slice(0, colon + 2)}${gained(tail)}` : label;
  const said = whole.replace(/\bavg\b/gi, 'average').replace(/\bGIR\b/g, 'greens in regulation');
  return /^.[a-z]/.test(said) ? lowerFirst(said) : said;
}

/** A strokes gained leg, whose label may be the leg's name alone ("Approach"). */
export const legInWords = (label: string): string => statInWords(/^(?:sg|strokes gained)\b/i.test(label) ? label : `Strokes gained ${label}`);
