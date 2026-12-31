import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));

import { tourFixture } from '../../../preview/fixtures-tournaments';
import { SeasonLedger } from '../SeasonLedger';

afterEach(cleanup);

it('an event with no lineup shows its course alone, with no dot after it', () => {
  const { home } = tourFixture('ready');
  const events = home.events.map((e) => ({ ...e, entries: [] }));
  const { container } = render(<SeasonLedger events={events} seasons={home.seasons} players={home.players} courseName={() => 'Harbor Links'} currentSeasonId={home.seasons[0]?.id ?? null} phone={false} />);
  const lines = [...container.querySelectorAll('.ch-tour-led__name .ch-tour-led__t2')].map((el) => el.textContent);
  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) expect(line).toBe('Harbor Links');
});
