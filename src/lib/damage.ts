export const DAMAGE_TYPES = [
  'Acid', 'Arcane', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Holy', 'Infernal',
  'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Slashing',
] as const;

export type DamageType = typeof DAMAGE_TYPES[number];
/** A damage source that names no type, such as the 1 damage when both sides fail an attack. */
export const UNTYPED_DAMAGE = 'none';
export type DamageChoice = DamageType | typeof UNTYPED_DAMAGE;

const PHYSICAL_DAMAGE = new Set<DamageType>(['Bludgeoning', 'Piercing', 'Slashing']);

export function isPhysicalDamage(type: DamageType) {
  return PHYSICAL_DAMAGE.has(type);
}

export function ignoresArmor(type: DamageType) {
  // Acid has its own Armor effect. Core p.82 does not say it bypasses Armor.
  return type !== 'Acid' && !isPhysicalDamage(type);
}

export interface DamageReactions {
  vulnerable: boolean;
  resistant: boolean;
  immune: boolean;
  restored: boolean;
}

interface ListedDamageReactions {
  vulnerable: readonly string[];
  resistsNonMagicalPhysical: boolean;
  /** Resistant to these types outright (an Overseer Influence). */
  resistant?: readonly string[];
  restored: readonly string[];
}

export function listedDamageReactions(type: DamageType | '', magical: boolean, defenses?: ListedDamageReactions): DamageReactions {
  return {
    vulnerable: defenses?.vulnerable.includes(type) ?? false,
    resistant: !!type && (!!defenses?.resistsNonMagicalPhysical && isPhysicalDamage(type) && !magical || !!defenses?.resistant?.includes(type)),
    immune: false,
    restored: defenses?.restored.includes(type) ?? false,
  };
}

export function damageReactionText(reactions: DamageReactions) {
  if (reactions.immune) return '면역 · 피해 0';
  const multiplier = reactions.vulnerable && reactions.resistant ? '취약·저항 상쇄'
    : reactions.vulnerable ? '취약 · 피해 ×2' : reactions.resistant ? '저항 · 피해 절반(올림)' : '';
  return reactions.restored
    ? [multiplier, '적용량만큼 회복'].filter(Boolean).join(' · ')
    : multiplier || '보통 피해';
}

export function splitPcDamage(amount: number, toughness: number, directHealth: boolean) {
  const toughnessLoss = directHealth ? 0 : Math.min(amount, toughness);
  return { toughnessLoss, healthLoss: amount - toughnessLoss };
}

interface DirectDamage {
  roll: number;
  modifier: number;
  /** null: untyped damage — Armor applies in full and no type rule adds or ignores anything. */
  type: DamageType | null;
  critical: 1 | 2 | 3;
  weak: boolean;
  armor: number;
  extraArmorIgnore: number;
  reduction: number;
  reactions: DamageReactions;
  /** Added after the Critical Strike multiplier and before Armor (Wrathspawn “Savage Will”, p.58). */
  unmultiplied?: number;
}

/** Core pp.80–84. Calculate one selected die's direct attack damage. */
export function calculateDirectDamage(input: DirectDamage) {
  const { roll, modifier, type, critical, weak, armor, extraArmorIgnore, reduction, reactions, unmultiplied = 0 } = input;
  const base = Math.max(0, roll + modifier);
  const multiplier = Math.max(critical, weak ? 2 : 1);
  const piercing = type === 'Piercing' && critical > 1 ? 2 : 0;
  const beforeArmor = base * multiplier + piercing + unmultiplied;
  const armorIgnore = type && ignoresArmor(type) ? armor : Math.min(armor, extraArmorIgnore + (type === 'Bludgeoning' ? 1 : 0));
  const absorbed = Math.min(beforeArmor, armor - armorIgnore);
  const afterArmor = beforeArmor - absorbed;
  const reacted = reactions.immune ? 0
    : reactions.vulnerable === reactions.resistant ? afterArmor
      : reactions.vulnerable ? 2 * afterArmor : Math.ceil(afterArmor / 2);
  const reduced = Math.max(0, reacted - reduction);
  // Rulings q-damage-order: the Slashing bonus comes last, after reactions and damage reduction.
  const slashing = type === 'Slashing' && !reactions.immune && reduced <= 3 ? 1 : 0;
  const amount = reduced + slashing;

  return { base, multiplier, piercing, unmultiplied, beforeArmor, armorIgnore, absorbed, afterArmor, reacted, reduced, slashing, amount,
    restored: reactions.restored && !reactions.immune };
}
