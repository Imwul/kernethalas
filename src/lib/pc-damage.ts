import { splitPcDamage, type DamageType } from './damage';
import { NO_MASTERY_RULES, PHOENIX_GLOVES_REACTION, pcDamageReactions, reactedDamage, type MasteryRules } from './mastery-rules';

/** How one hit on the PC lands, fixed when the roll is entered. */
export type PcDamageSplit = {
  toughness: number;
  health: number;
  /** Restored by the type (Fireheart, Necrolord): Wounds healed instead of damage (p.82). */
  healed?: number;
  /** The amount after the PC's own reactions, when one applied. */
  taken?: number;
  /** Features or gear that changed it, e.g. 'Bastion · 저항'. */
  sources?: string[];
  /** Toughness is not tracked: only the reaction is noted (and Wounds healed, if any). */
  untracked?: boolean;
};

type DamagedPc = {
  vitals: { toughness?: number; tempToughness?: number };
  mastery?: MasteryRules;
  gear?: { phoenixGloves?: boolean };
  /** Growing Darkness 55–56: every damage taken grows by this much. */
  darkness?: { damage: number };
  /** Exhaustion halves healed Wounds (p.90). */
  halfHealing?: boolean;
} | null | undefined;

/** Damage that reaches the PC, with the +1 of each active Growing Darkness 55–56; none taken stays none. */
export function darkenedDamage(amount: number, pc: Pick<NonNullable<DamagedPc>, 'darkness'> | null | undefined) {
  return amount > 0 ? amount + (pc?.darkness?.damage ?? 0) : amount;
}

/**
 * Damage the PC takes outside an attack (events, Growing Darkness, traps). Armor does not apply out of
 * combat (Core p.80); the PC's own Resistances and Restorations do (p.82); Toughness, including temporary
 * Toughness, takes what is left before Health (p.81).
 * `refund` is the Toughness an earlier roll of the same line already took, so re-entering it does not count twice.
 * Returns undefined while neither Toughness is tracked nor a reaction applies, leaving it all to the paper sheet.
 */
export function pcDamageSplit(amount: number, pc: DamagedPc, refund = 0, type?: string): PcDamageSplit | undefined {
  const known = type as DamageType | undefined;
  const own = pcDamageReactions(pc?.mastery ?? NO_MASTERY_RULES, known ?? null, pc?.gear?.phoenixGloves ? [PHOENIX_GLOVES_REACTION] : []);
  const { damage: reacted, healed } = reactedDamage(Math.max(0, amount), own.reactions);
  const damage = darkenedDamage(reacted, pc);
  const sources = damage > reacted ? [...own.sources, `짙어지는 어둠 +${damage - reacted}`] : own.sources;
  const changed = sources.length ? { taken: damage, sources, ...(healed ? { healed: pc?.halfHealing ? Math.ceil(healed / 2) : healed } : {}) } : {};
  if (pc?.vitals.toughness === undefined) return sources.length ? { toughness: 0, health: 0, ...changed, untracked: true } : undefined;
  const pool = Math.max(0, pc.vitals.toughness + (pc.vitals.tempToughness ?? 0) + refund);
  const { toughnessLoss, healthLoss } = splitPcDamage(damage, pool, false);
  return { toughness: toughnessLoss, health: healthLoss, ...changed };
}

/**
 * "Poison 피해 7" → "Poison 피해 7 · Toughness −5 · Health −2", which the desk reads into the tracked values;
 * with a reaction: "Fire 피해 8 · Fireheart · 회복 · Wounds +8" or "Piercing 피해 8 · Bastion · 저항 → 4 · …".
 */
export function pcDamageText(text: string, split: PcDamageSplit | undefined) {
  if (!split) return text;
  const reaction = split.sources?.length
    ? ` · ${split.sources.join(' · ')}${split.healed ? '' : ` → ${split.taken}`}` : '';
  if (split.untracked) return `${text}${reaction}${split.healed ? ` · Wounds +${split.healed}` : ''}`;
  if (split.healed) return `${text}${reaction} · Wounds +${split.healed}`;
  return `${text}${reaction} · Toughness −${split.toughness} · Health −${split.health}`;
}
