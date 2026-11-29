import { splitPcDamage } from './damage';

/** How one hit on the PC splits between Toughness and Health, fixed when the roll is entered. */
export type PcDamageSplit = { toughness: number; health: number };

/**
 * Damage the PC takes outside an attack (events, Growing Darkness, traps). Armor does not apply out of
 * combat (Core p.80) and Toughness, including temporary Toughness, takes it before Health (p.81).
 * `refund` is the Toughness an earlier roll of the same line already took, so re-entering it does not count twice.
 * Returns undefined while the character's Toughness is not tracked, leaving the split to the paper sheet.
 */
export function pcDamageSplit(amount: number, vitals: { toughness?: number; tempToughness?: number } | null | undefined, refund = 0): PcDamageSplit | undefined {
  if (vitals?.toughness === undefined) return undefined;
  const pool = Math.max(0, vitals.toughness + (vitals.tempToughness ?? 0) + refund);
  const { toughnessLoss, healthLoss } = splitPcDamage(Math.max(0, amount), pool, false);
  return { toughness: toughnessLoss, health: healthLoss };
}

/** "Poison 피해 7" → "Poison 피해 7 · Toughness −5 · Health −2", which the desk reads into the tracked values. */
export function pcDamageText(text: string, split: PcDamageSplit | undefined) {
  return split ? `${text} · Toughness −${split.toughness} · Health −${split.health}` : text;
}
