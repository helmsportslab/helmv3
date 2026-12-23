import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@/test/utils';
import { indexCompetitors, type Competitors, type SchoolUse } from '@/lib/crm/competitors';

const actions = vi.hoisted(() => ({
  getSchoolProof: vi.fn(), saveSchoolAnswer: vi.fn(), saveSchoolNames: vi.fn(), keepSchoolAnswer: vi.fn(), removeSchoolAnswer: vi.fn(), forgetSchoolName: vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('@/app/golf/actions/crm-competitors', () => actions);
vi.mock('@/components/ui/sonner', () => ({ toast }));

import { ToCheckPane } from '../ToCheckPane';
import { findToCheck, schoolRows } from '../school-list';

const use = (school: string, over: Partial<SchoolUse> = {}): SchoolUse => ({
  schoolKey: school.toLowerCase(), school, productId: 'rival', word: 'unsure', foundWord: 'unsure', answer: null, answeredAt: null, answerProgram: null,
  programs: ['mens'], surePrograms: ['mens'], proofs: 1, newestOn: null, newestExact: 'day', newestFoundAt: null, inLatest: true, ...over,
});
function open(schools: string[], uses: SchoolUse[], names: Competitors['names'] = []) {
  const data: Competitors = { products: [{ id: 'rival', name: 'Rival', shortName: 'Rival', company: null, kind: 'app', closeness: 4, price: null, inLatest: true }], uses, names };
  const index = indexCompetitors(data);
  const rows = schoolRows(schools.map((school) => ({ school, division: 'D1' })), index);
  const onChanged = vi.fn();
  const { user } = render(<ToCheckPane check={findToCheck(rows, index, data)} rows={rows} onChanged={onChanged} onOpenSchool={vi.fn()} />);
  return { user, onChanged };
}

beforeEach(() => {
  vi.clearAllMocks();
  actions.getSchoolProof.mockResolvedValue({ proofs: [], answers: [] });
  for (const save of [actions.saveSchoolAnswer, actions.saveSchoolNames, actions.keepSchoolAnswer, actions.removeSchoolAnswer, actions.forgetSchoolName]) save.mockResolvedValue({ error: null });
});

describe('ToCheckPane', () => {
  it('saves one answer for an unsure golf app', async () => {
    const { user, onChanged } = open(['State'], [use('State')]);
    await user.click(screen.getByRole('button', { name: 'They don’t: Rival, State' }));
    expect(actions.saveSchoolAnswer).toHaveBeenCalledWith({ school: 'State', productId: 'rival', answer: 'never', cameFrom: 'check' });
    expect(onChanged).toHaveBeenCalled();
  });

  it('says so when an answer doesn’t save, and leaves it on the list', async () => {
    actions.saveSchoolAnswer.mockResolvedValue({ error: 'That didn’t save. Please try again.' });
    const { user, onChanged } = open(['State'], [use('State')]);
    await user.click(screen.getByRole('button', { name: 'They use it: Rival, State' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('That didn’t save. Please try again.'));
    expect(onChanged).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'They use it: Rival, State' })).toBeEnabled();
  });

  it('matches a school he doesn’t have, or leaves it out', async () => {
    const { user } = open(['University of Southern California'], [use('USC', { word: 'confirmed' })]);
    await user.click(screen.getByRole('button', { name: 'University of Southern California: match USC' }));
    expect(actions.saveSchoolNames).toHaveBeenLastCalledWith([{ found: 'USC', school: 'University of Southern California' }]);
    await user.click(screen.getByRole('button', { name: 'Leave it out: USC' }));
    expect(actions.saveSchoolNames).toHaveBeenLastCalledWith([{ found: 'USC', school: null }]);
  });

  it('deletes his answer for the research only after he confirms', async () => {
    const { user } = open(['State'], [use('State', { answer: 'uses', word: 'confirmed', foundWord: 'past', answeredAt: '2026-01-05T00:00:00Z', newestFoundAt: '2026-06-01T00:00:00Z' })]);
    await user.click(screen.getByRole('button', { name: 'Use the research: Rival, State' }));
    expect(actions.removeSchoolAnswer).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete my answer' }));
    expect(actions.removeSchoolAnswer).toHaveBeenCalledWith('State', 'rival');
  });

  it('has nothing to ask when everything is settled', () => {
    open(['State'], [use('State', { word: 'confirmed' })]);
    expect(screen.getByText('Nothing to check')).toBeInTheDocument();
  });
});
