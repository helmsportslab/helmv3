import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/utils';
import { indexCompetitors, type Product, type SchoolUse } from '@/lib/crm/competitors';
import { WinLossDialog } from '../WinLossDialog';

const product = (id: string, shortName: string): Product => ({ id, name: shortName, shortName, company: null, kind: 'app', closeness: 4, price: null, inLatest: true });
const use = (productId: string, word: 'confirmed' | 'unsure' = 'confirmed'): SchoolUse => ({
  schoolKey: 'state', school: 'State', productId, word, foundWord: word, answer: null, answeredAt: null, answerProgram: null,
  programs: ['mens'], surePrograms: ['mens'], proofs: 1, newestOn: null, newestExact: 'day', newestFoundAt: null, inLatest: true,
});
const indexOf = (...uses: string[]) => indexCompetitors({ products: [product('clippd', 'Clippd'), product('decade', 'DECADE')], uses: uses.map((id) => use(id)), names: [] });
const coach = { name: 'Pat Coach', school: 'State' };

function open(index = indexOf('clippd'), onSubmit = vi.fn(async () => {})) {
  const onClose = vi.fn();
  const { user } = render(<WinLossDialog coach={coach} newStatus="lost" index={index} onClose={onClose} onSubmit={onSubmit} />);
  return { user, onSubmit, onClose };
}

describe('WinLossDialog', () => {
  it('fills in the one golf app the school has, and shows it as chosen', async () => {
    const { user, onSubmit } = open();
    expect(screen.queryByLabelText(/Which one/)).toBeNull();
    await user.selectOptions(screen.getByLabelText('Reason'), 'competitor');
    // The name itself, and not only its id: the menu once lost its options and read "Not known".
    expect(screen.getByLabelText(/Which one/)).toHaveDisplayValue('Clippd');
    expect(screen.getByText(/Already on this school’s profile/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Notes/), 'Signed for a year');
    await user.click(screen.getByRole('button', { name: 'Mark lost' }));
    expect(onSubmit).toHaveBeenCalledWith({ status: 'lost', reason: 'competitor', reasonWords: 'Chose a competitor', competitorId: 'clippd', notes: 'Signed for a year' });
  });

  it('fills it in when what schools use loads after it opened', () => {
    const dialog = (index: ReturnType<typeof indexOf> | null) => <WinLossDialog coach={coach} newStatus="lost" index={index} onClose={vi.fn()} onSubmit={vi.fn()} />;
    const { rerender } = render(dialog(null));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'competitor' } });
    rerender(dialog(indexOf('clippd')));
    expect(screen.getByLabelText(/Which one/)).toHaveDisplayValue('Clippd');
  });

  it('says when what it filled in is only a guess, and that saving settles it', async () => {
    const { user } = open(indexCompetitors({ products: [product('clippd', 'Clippd')], uses: [use('clippd', 'unsure')], names: [] }));
    await user.selectOptions(screen.getByLabelText('Reason'), 'competitor');
    expect(screen.getByText(/only unsure. Saving makes it confirmed/)).toBeInTheDocument();
  });

  it('asks when the school has two, and sends no product for any other reason', async () => {
    const { user, onSubmit } = open(indexOf('clippd', 'decade'));
    await user.selectOptions(screen.getByLabelText('Reason'), 'competitor');
    expect(screen.getByLabelText(/Which one/)).toHaveDisplayValue('Not known');
    await user.selectOptions(screen.getByLabelText(/Which one/), 'decade');
    await user.selectOptions(screen.getByLabelText('Reason'), 'price');
    await user.click(screen.getByRole('button', { name: 'Mark lost' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ reason: 'price', competitorId: null }));
  });

  it('stays open and says why when it doesn’t save', async () => {
    const { user, onClose } = open(indexOf(), vi.fn(async () => { throw new Error('The stage didn’t change. Please try again.'); }));
    await user.click(screen.getByRole('button', { name: 'Mark lost' }));
    await waitFor(() => expect(screen.getByText(/The stage didn’t change/)).toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
  });

  it('changes nothing on Cancel', async () => {
    const { user, onSubmit, onClose } = open();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
