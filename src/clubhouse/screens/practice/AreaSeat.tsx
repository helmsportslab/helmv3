import { Brain, Coffee, Dumbbell, Shuffle, UserRound } from 'lucide-react';
import type { BlockKind, PlanArea } from '@/lib/coachhelm/v3/practice-plan/model';
import { GolfGlyph, type GolfGlyphName } from '../../ui/golf-glyphs';
import { Icon } from '../../ui/Icon';
import { AREA_WORDS } from './starters';

/**
 * The part of the game in a small brass seat: one mark for each area wherever Practice names one (a block, a drill, a bar of
 * minutes). The word is always beside it, so the seat is decorative. Something with no part of its own (a break, a block with no
 * drill) sits in a plain seat: brass says "this trains something".
 */
const GLYPH: Partial<Record<PlanArea, GolfGlyphName>> = { putting: 'putt', short_game: 'chip', bunker: 'chip', approach: 'target', tee: 'tee', course: 'flag' };
const AREAS = Object.keys(AREA_WORDS) as PlanArea[];
/** The bank hands a drill's area on as its word ("Short game"). */
export const areaOfWord = (word: string): PlanArea | null => AREAS.find((a) => AREA_WORDS[a] === word) ?? null;

export type SeatPart = PlanArea | 'own' | 'break' | 'mixed' | null;

/** The seat of a plan's block: its one area, a rotation through several, the player's own time, a break, or nothing named. */
export function seatOfBlock(kind: BlockKind | undefined, parts: readonly string[] | undefined): SeatPart {
  if (kind === 'own') return 'own';
  if (kind === 'break') return 'break';
  if (kind === 'course') return 'course';
  const areas = [...new Set((parts ?? []).flatMap((p) => areaOfWord(p) ?? []))];
  if (areas.length > 1) return 'mixed';
  return areas[0] ?? (kind === 'stations' ? 'mixed' : null);
}

export function AreaSeat({ part, size = 'md', lead = false }: { part: SeatPart; /** The one that leads its list: solid brass. */ lead?: boolean; size?: 'sm' | 'md' }) {
  const px = size === 'sm' ? 14 : 16;
  const glyph = part && part !== 'own' && part !== 'break' && part !== 'mixed' ? GLYPH[part] : undefined;
  const plain = part == null || part === 'break' || part === 'own';
  return (
    <span className={`ch-br-seat ch-br-seat--${lead ? 'foil' : 'wash'} ch-br-seat--${size}${plain ? ' ch-prw-seat--plain' : ''}`} aria-hidden="true">
      {glyph ? (
        <GolfGlyph name={glyph} size={px} />
      ) : part === 'fitness' ? (
        <Icon icon={Dumbbell} size={px} />
      ) : part === 'mental' ? (
        <Icon icon={Brain} size={px} />
      ) : part === 'mixed' ? (
        <Icon icon={Shuffle} size={px} />
      ) : part === 'own' ? (
        <Icon icon={UserRound} size={px} />
      ) : part === 'break' ? (
        <Icon icon={Coffee} size={px} />
      ) : (
        <i />
      )}
    </span>
  );
}
