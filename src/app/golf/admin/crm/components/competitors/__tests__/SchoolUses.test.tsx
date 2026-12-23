import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@/test/utils';
import { indexCompetitors, type Product, type Proof, type SchoolUse } from '@/lib/crm/competitors';

const actions = vi.hoisted(() => ({ getSchoolProof: vi.fn(), removeSchoolAnswer: vi.fn(), saveSchoolAnswer: vi.fn() }));
vi.mock('@/app/golf/actions/crm-competitors', () => actions);

import { SchoolUses } from '../SchoolUses';
import type { CompetitorState } from '../use-competitors';

const product = (id: string, kind: Product['kind'] = 'app'): Product => ({ id, name: id, shortName: id, company: null, kind, closeness: 4, price: null, inLatest: true });
const use = (productId: string, over: Partial<SchoolUse> = {}): SchoolUse => ({
  schoolKey: 'state', school: 'State', productId, word: 'confirmed', foundWord: 'confirmed', answer: null, answeredAt: null, answerProgram: null,
  programs: ['mens'], surePrograms: ['mens'], proofs: 1, newestOn: '2026-12-09', newestExact: 'day', newestFoundAt: null, inLatest: true, ...over,
});
const proof = (productId: string, over: Partial<Proof> = {}): Proof => ({
  id: productId, productId, schoolKey: 'state', program: 'mens', summary: `Page about ${productId}`, type: 'press', on: '2026-12-09', exact: 'day', url: 'https://www.example.edu/a', pageOpened: true, inLatest: true, ...over,
});
function state(uses: SchoolUse[], over: Partial<CompetitorState> = {}): CompetitorState {
  const data = { products: [product('Rival'), product('Office', 'office')], uses, names: [] };
  return { data, index: indexCompetitors(data), error: null, reload: vi.fn(), ...over } as CompetitorState;
}

beforeEach(() => {
  vi.clearAllMocks();
  actions.getSchoolProof.mockResolvedValue({ proofs: [], answers: [] });
  actions.saveSchoolAnswer.mockResolvedValue({ error: null });
});

describe('SchoolUses', () => {
  it('puts the proof under each product, and links only a web address', async () => {
    actions.getSchoolProof.mockResolvedValue({ proofs: [proof('Rival'), proof('Office', { url: 'javascript:alert(1)' })], answers: [] });
    const { user } = render(<SchoolUses school="State" competitors={state([use('Rival'), use('Office', { programs: ['department'] })])} />);
    expect(within(screen.getByRole('region', { name: 'Golf apps' })).getByText('Rival')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Athletics department, not golf' })).getByText('Office')).toBeInTheDocument();
    await user.click(screen.getByText('Rival'));
    await user.click(screen.getByText('Office'));
    expect(await screen.findByText('Page about Rival')).toBeVisible();
    expect(screen.getByText('Page about Office')).toBeVisible();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://www.example.edu/a');
    expect(links[0]).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('never calls a failed load nothing', () => {
    const { rerender } = render(<SchoolUses school="State" competitors={state([], { data: undefined, index: null, error: 'Offline' })} />);
    expect(screen.queryByText(/Nothing found yet/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    rerender(<SchoolUses school="State" competitors={state([])} />);
    expect(screen.getByText('Nothing found yet. That doesn’t mean they use nothing.')).toBeInTheDocument();
  });

  it('saves what a coach told him', async () => {
    const competitors = state([]);
    const { user } = render(<SchoolUses school="State" competitors={competitors} />);
    await user.click(screen.getByRole('button', { name: 'Add what a coach told you' }));
    await user.selectOptions(screen.getByLabelText('Product'), 'Rival');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(actions.saveSchoolAnswer).toHaveBeenCalledWith(expect.objectContaining({ school: 'State', productId: 'Rival', answer: 'uses', cameFrom: 'coach' }));
    expect(competitors.reload).toHaveBeenCalled();
  });
});
