/**
 * CoachHelm chat: which read each sentence of an answer came from, worked out here.
 *
 * The thread draws a small chip after a sentence that opens the read behind it. The API's own citations used to place it
 * (`ChatFeatures.citations`), and cost the coach the stream and a second payment for the whole prompt (`model.ts` says
 * why). So the engine places it: a sentence's figures are looked up in the reads the conversation holds, with the
 * grounding check's rules (less the edges of a read's distance bands, `numbersFound`), and the read that holds them is named.
 *
 * A wrong chip is worse than none, so a sentence is left unmarked when it states no figure (a verdict, advice), or when
 * no single read holds every figure in it. Among reads that do, one that names the players the sentence names is
 * preferred, then the newest: a later read of the same thing is the one the model was looking at.
 *
 * Nothing is held back: words go out as they arrive and the marker follows the sentence it belongs to.
 */
import { figuresIn, holdsFigure, numbersFound } from '../grounding';
import type { ToolEnvelope } from '../provenance';

interface ReadFacts {
  numbers: number[];
  words: string;
}

// An envelope never changes once it is read, and an answer has a dozen sentences: each read is worked out once.
const known = new WeakMap<ToolEnvelope, ReadFacts>();
function factsOf(envelope: ToolEnvelope): ReadFacts {
  let facts = known.get(envelope);
  if (!facts) {
    const said = (envelope as { model_text?: unknown }).model_text;
    const players = [...(envelope.measurements ?? []), ...(envelope.series ?? [])].flatMap((m) => (m.entity?.kind === 'player' ? [m.entity.label] : []));
    facts = { numbers: numbersFound(envelope), words: [envelope.summary, typeof said === 'string' ? said : '', ...players].join('\n').toLowerCase() };
    known.set(envelope, facts);
  }
  return facts;
}

const refNumber = (ref: string): number => Number(ref.slice(1)) || 0;

/** The read a sentence's figures came from, or null. `names`: the roster's names, as a sentence would write them. */
export function readBehind(sentence: string, reads: ReadonlyMap<string, ToolEnvelope>, names: readonly string[] = []): string | null {
  const figures = figuresIn(sentence);
  if (figures.length === 0) return null;
  // Names are matched as written, so a player called Will does not make every "will" a name.
  const named = names.filter((n) => new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(sentence)).map((n) => n.toLowerCase());
  let best: { ref: string; about: number } | null = null;
  for (const [ref, envelope] of reads) {
    const facts = factsOf(envelope);
    if (!figures.every((f) => holdsFigure(f, facts.numbers))) continue;
    const about = named.filter((n) => facts.words.includes(n)).length;
    if (!best || about > best.about || (about === best.about && refNumber(ref) > refNumber(best.ref))) best = { ref, about };
  }
  // A read that names none of the players a sentence is about only happens to hold the number.
  return best && (named.length === 0 || best.about > 0) ? best.ref : null;
}

/** A sentence ends at its stop (with any closing quote, bracket or bold after it) when a space follows, or at a line's end. */
const END = /[.!?][*_"'”’)\]]*(?=\s)|(?=\n)/;

/**
 * Text as it streams, with ` [e3]` put after each sentence a read stands behind. `push` returns what to send for a piece
 * of text; `end` returns the marker for a last sentence that nothing followed.
 */
export function sentenceMarks(refOf: (sentence: string) => string | null): { push: (delta: string) => string; end: () => string } {
  // The sentence so far. All of it has already been sent.
  let sentence = '';
  const mark = (): string => {
    const ref = /\S/.test(sentence) ? refOf(sentence) : null;
    sentence = '';
    return ref ? ` [${ref}]` : '';
  };
  return {
    push(delta) {
      let out = '';
      let rest = delta;
      for (;;) {
        const whole = sentence + rest;
        const m = END.exec(whole);
        if (!m) break;
        const end = m.index + m[0].length;
        const now = whole.slice(sentence.length, Math.max(end, sentence.length));
        sentence = whole.slice(0, Math.max(end, sentence.length));
        rest = whole.slice(sentence.length);
        out += now + mark();
        // The white space that ended it belongs to neither sentence.
        const space = /^\s+/.exec(rest)?.[0] ?? '';
        out += space;
        rest = rest.slice(space.length);
      }
      sentence += rest;
      return out + rest;
    },
    end: mark,
  };
}
