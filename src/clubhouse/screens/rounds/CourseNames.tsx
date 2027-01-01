'use client';

import { useRouter } from 'next/navigation';
import { removeCourseName, saveCourseName } from '@/app/golf/actions/course-names';
import { parseCourseKey } from '../../data/course-key';
import { joinLine, type ChCourseNameLine, type ChCoursePageNames } from '../../data/same-course';
import { plural } from '../../lib/plural';
import { useAction } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { PieceCard } from './PieceCard';

const FAILED = 'The rounds and the course names are as they were. Try again.';

/**
 * RND-C23, for a coach: one course logged under two names. The page asks about the one other name of this player's that may be
 * this course, says which names are already counted here, and takes a joined one apart again. Nothing is joined unasked, and no
 * round is changed: the rounds keep the name they were logged under and are counted together.
 */
export function CourseNames({ names: n, who }: { names: ChCoursePageNames; who: string }) {
  const router = useRouter();
  const toast = useToast();
  const save = useAction('rounds.courseName', saveCourseName, { done: '', failed: 'Couldn’t save the course name', hint: FAILED, code: 'CH-11021' });
  const remove = useAction('rounds.courseNameApart', removeCourseName, { done: '', failed: 'Couldn’t separate the names', hint: FAILED, code: 'CH-11022' });
  const busy = save.pending || remove.pending;
  if (!n.offer && !n.joined.length) return null;

  const takeOff = async (l: ChCourseNameLine, said: string) => {
    const res = await remove.run({ teamId: n.teamId, from: l.from, to: l.to });
    if (!res.success) return;
    toast({ title: said, code: 'CH-11941' });
    router.refresh();
  };
  const answer = async (same: boolean) => {
    const [here, other] = [parseCourseKey(n.here.key), n.offer && parseCourseKey(n.offer.key)];
    if (!n.offer || !here || !other) return;
    const l = joinLine({ key: here, name: n.here.name }, { key: other, name: n.offer.name });
    const res = await save.run({ teamId: n.teamId, from: { key: l.from, name: l.fromName }, to: { key: l.to, name: l.toName }, same });
    if (!res.success) return;
    toast({
      title: same ? `${l.fromName} now counts as ${l.toName}` : 'Kept as two courses',
      code: 'CH-11941',
      action: { label: 'Undo', run: () => void takeOff(l, same ? `${l.fromName} is its own course again` : 'We’ll ask about that name again') },
    });
    router.refresh();
  };

  return (
    <PieceCard className="ch-ch-names" title="Course names" sub="Rounds typed in under another name can be counted here.">
      {n.joined.length > 0 && (
        <ul className="ch-ch-names__l">
          {n.joined.map(({ line, rounds }) => (
            <li key={line.from}>
              <span>
                Includes {plural(rounds, 'round')} logged as {line.fromName}
              </span>
              <button data-ctl="CTL-P011-203" type="button" className="ch-ch-textbtn" aria-label={`Separate ${line.fromName}`} disabled={busy} onClick={() => void takeOff(line, `${line.fromName} is its own course again`)}>
                Separate
              </button>
            </li>
          ))}
        </ul>
      )}
      {n.offer && (
        <div className="ch-ch-names__ask" data-ch-code="CH-11942">
          <p>
            Is <b>{n.offer.name}</b> the same course?
          </p>
          <div className="ch-ch-names__go">
            <Button data-ctl="CTL-P011-204" variant="secondary" className="ch-ch-key" busy={save.pending} disabled={busy} onClick={() => void answer(true)}>
              Same course
            </Button>
            <Button data-ctl="CTL-P011-205" variant="secondary" className="ch-ch-key" disabled={busy} onClick={() => void answer(false)}>
              Different course
            </Button>
          </div>
          <p className="ch-ch-names__n">
            {who} has {plural(n.offer.rounds, 'round')} logged under that name. Joined, they count as one course for everyone on the team, and no round is changed.
          </p>
        </div>
      )}
    </PieceCard>
  );
}
