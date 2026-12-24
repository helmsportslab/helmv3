/**
 * What was wrong with a tool's input, in words the model can act on.
 *
 * An optional field is sent to the model as "this shape or null" (`strict-input.ts`), so zod reports any mistake inside one as a
 * union nothing matched: the path stops at the field, the message is "Invalid input", and the reason is two levels down. Passed on as
 * it was, the model was told "blocks: Invalid input" and could only guess again. Here a union is opened at the shape the input came
 * closest to, as deep as it goes, so it reads "blocks.0.highlight: expected array, received string".
 */
interface Issue {
  path: PropertyKey[];
  message: string;
  code?: string;
  expected?: string;
  /** A union's own: what each of its shapes had against the input, with paths that start at the union. */
  errors?: Issue[][];
}

const MOST_CHARS = 300;

/** The "or null" that stands for "not given": never the reason an input that is there was refused. */
const isNullShape = (shape: Issue[]): boolean => shape.length === 1 && shape[0]!.path.length === 0 && shape[0]!.expected === 'null';
const depthOf = (shape: Issue[]): number => Math.max(0, ...shape.map((i) => i.path.length));

function opened(issue: Issue): Issue[] {
  const shapes = issue.code === 'invalid_union' ? (issue.errors ?? []).filter((s) => !isNullShape(s)).map((s) => s.flatMap(opened)) : [];
  if (shapes.length === 0) return [issue];
  const under = (inner: Issue): Issue => ({ ...inner, path: [...issue.path, ...inner.path] });
  const deepest = Math.max(...shapes.map(depthOf));
  // A shape with a problem inside it is one whose own type fitted. The nearest of those is the one that was meant.
  if (deepest > 0) return shapes.filter((s) => depthOf(s) === deepest).reduce((a, b) => (b.length < a.length ? b : a)).map(under);
  const wanted = [...new Set(shapes.flat().flatMap((i) => (i.expected ? [i.expected] : [])))];
  if (shapes.length === 1 || wanted.length < 2) return shapes[0]!.map(under);
  const received = /received .+$/.exec(shapes[0]![0]!.message)?.[0];
  return [under({ path: [], message: `expected ${wanted.join(' or ')}${received ? `, ${received}` : ''}` })];
}

/** One line for each thing wrong, at most `most` of them: "field.path: what was expected". */
export function inputProblems(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>, most = 6): string {
  const lines = (issues as readonly Issue[]).flatMap(opened).map((i) => {
    const what = i.message.replace(/^Invalid (?:input|option): /, '');
    const line = `${i.path.map(String).join('.') || 'input'}: ${what}`;
    return line.length > MOST_CHARS ? `${line.slice(0, MOST_CHARS - 1)}…` : line;
  });
  return [...new Set(lines)].slice(0, most).join('; ');
}
