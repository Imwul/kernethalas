import { masteryCatalog } from '../content/entries/masteries';
import type { PlayCharacter } from './play-character';

/**
 * Optional rule, Forgiving Death (Core p.87): instead of dying, recover 2D6 Sanity, 2D6 Health and all Toughness,
 * and give up two Mastery abilities of the player's choosing, keeping at least one in every Mastery.
 */
export const FORGIVING_LOSS = 2;

/** A Mastery that has abilities to give up. The sheet records abilities in Tier order, so they go from the top Tier down. */
export type ForgivingColumn = {
  id: string;
  name: string;
  tier: number;
  amulet: boolean;
  /** The abilities it can give up, highest Tier first; Tier 1 always stays. */
  abilities: { tier: number; name: string }[];
};

/** Mastery id → how many abilities it gives up. */
export type ForgivingLosses = Record<string, number>;

export function forgivingColumns(character: PlayCharacter): ForgivingColumn[] {
  const owned = [
    ...(character.masteries ?? []).map((entry) => ({ entry, amulet: false })),
    ...(character.amulet ? [{ entry: character.amulet, amulet: true }] : []),
  ];
  return owned.flatMap(({ entry, amulet }) => {
    if (entry.tier < 2) return [];
    const info = masteryCatalog.find(({ id }) => id === entry.id);
    const abilities = Array.from({ length: entry.tier - 1 }, (_, index) => entry.tier - index)
      .map((tier) => ({ tier, name: info?.abilities[tier - 1]?.name ?? `Tier ${tier}` }));
    return [{ id: entry.id, name: info?.name ?? entry.id, tier: entry.tier, amulet, abilities }];
  });
}

/** Two abilities, or fewer when the Masteries cannot give up two and still keep one each. */
export function forgivingLossCount(character: PlayCharacter) {
  return Math.min(FORGIVING_LOSS, forgivingColumns(character).reduce((total, { tier }) => total + tier - 1, 0));
}

/** Clicking an ability gives it up with every higher Tier above it, or keeps it and every lower Tier below it. */
export function toggleForgivingLoss(losses: ForgivingLosses, column: ForgivingColumn, tier: number): ForgivingLosses {
  const lost = losses[column.id] ?? 0;
  const next = tier > column.tier - lost ? column.tier - tier : column.tier - tier + 1;
  const { [column.id]: _, ...rest } = losses;
  return next > 0 ? { ...rest, [column.id]: Math.min(next, column.tier - 1) } : rest;
}

export const forgivingLossTotal = (losses: ForgivingLosses) => Object.values(losses).reduce((total, count) => total + count, 0);

/** The abilities the chosen losses take, by name, for the sheet record. */
export function forgivingLostNames(character: PlayCharacter, losses: ForgivingLosses) {
  return forgivingColumns(character).flatMap((column) => column.abilities.slice(0, losses[column.id] ?? 0).map(({ name }) => name));
}

/**
 * The record after Forgiving Death: lower Mastery Tiers, the Ability Points those abilities used are gone for good,
 * and a Madness death (result 1) no longer stands.
 */
export function forgivingRecord(character: PlayCharacter, losses: ForgivingLosses): Partial<PlayCharacter> {
  const lower = <T extends { id: string; tier: number }>(entry: T): T => {
    const lost = Math.min(losses[entry.id] ?? 0, Math.max(0, entry.tier - 1));
    return lost ? { ...entry, tier: entry.tier - lost } : entry;
  };
  const masteries = character.masteries?.map(lower);
  const amulet = character.amulet && lower(character.amulet);
  const lost = (character.masteries ?? []).reduce((total, entry, index) => total + entry.tier - (masteries?.[index].tier ?? entry.tier), 0)
    + (character.amulet && amulet ? character.amulet.tier - amulet.tier : 0);
  const madness = character.madness?.filter((result) => result !== 1);
  return {
    ...(masteries ? { masteries } : {}),
    ...(amulet ? { amulet } : {}),
    ...(lost ? { forfeitedPoints: Math.min(99, (character.forfeitedPoints ?? 0) + lost) } : {}),
    ...(madness && madness.length !== character.madness?.length ? { madness } : {}),
  };
}
