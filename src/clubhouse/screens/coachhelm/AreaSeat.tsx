import { BrassSeat } from '../../ui/Brass';
import { GolfGlyph, type GolfGlyphName } from '../../ui/golf-glyphs';

/** The five parts of the game, as every CoachHelm list names them, and the glyph each wears. */
const AREA_GLYPH: Record<string, GolfGlyphName> = {
  tee: 'tee',
  approach: 'target',
  around: 'chip',
  short_game: 'chip',
  putting: 'putt',
  scoring: 'flag',
  'Off the tee': 'tee',
  Approach: 'target',
  'Around the green': 'chip',
  Putting: 'putt',
  'Course and scoring': 'flag',
};

/** The glyph alone, for a pick or a word that has its own frame. */
export const AreaGlyph = ({ area }: { area: string }) => <GolfGlyph name={AREA_GLYPH[area] ?? 'flag'} />;

/** The part of the game a row or a group is about, in its brass seat; `area` is its key or its name. The words beside it say it too. */
export const AreaSeat = ({ area, tone }: { area: string; /** `green` on the green card. */ tone?: 'green' }) => <BrassSeat icon={AREA_GLYPH[area] ?? 'flag'} tone={tone} />;
