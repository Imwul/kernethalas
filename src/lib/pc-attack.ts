import type { DamageType } from './damage';
import type { MasteryRules } from './mastery-rules';
import { UNARMED, UNARMED_SKILL, type PcWeapon } from './play-weapons';

/** One die in the PC's Damage Pool and where it came from. */
export type PoolDie = { die: string; type: DamageType; source: string };

export interface PcAttackPool {
  name: string;
  /** Every die and the fixed total, e.g. 'D6+D4+D6+1'. */
  dice: string;
  /** Damage type of each die, in roll order (two dice of '2D4' are listed twice). */
  types: DamageType[];
  mod: number;
  /** The weapon's own type: the damage picked from a die of another type takes that die's type. */
  type: DamageType;
  armorIgnore: number;
  bonuses: string[];
  when?: string;
  /** Attack score changes the same choices make (Dedication +10, dual wielding −40). */
  attackBonuses: { label: string; value: number }[];
}

/** Sustained Mastery abilities that put a die of their own type into the Damage Pool while they last. */
const SUSTAINED_POOL: Record<string, PoolDie & { weaponOnly: boolean }> = {
  'm-abyssal-reaver:2': { die: 'D6', type: 'Infernal', source: 'Hellish Weapon', weaponOnly: true },
  'm-stormbrand:1': { die: 'D4', type: 'Lightning', source: 'Infuse Weapon', weaponOnly: true },
  'm-zealot:1': { die: 'D4', type: 'Holy', source: 'Holy Weapon', weaponOnly: true },
};

export interface PcAttackChoices {
  weapon?: PcWeapon;
  /** No weapon carried and the main Skill is Unarmed Combat & Fist Weapons. */
  unarmed: boolean;
  rules: MasteryRules;
  /** Ability ids of sustained effects running now (Aether still reserved). */
  sustained: readonly string[];
  /** Weapon Master “Dedication”: the weapon name chosen once (p.54). */
  dedication?: string;
  /** Two One-Handed weapons (Core p.84): +1 damage and −40 to attacks, unless Stormbrand “Dual Wielder”. */
  dualWield: boolean;
  /** A Versatile weapon held in both hands: +1 damage (p.207). Two weapons or a shield leave no hand for it. */
  bothHands?: boolean;
  /** Icon Caller “Strength Icon” is standing (p.42): +2D4 Bludgeoning to every friendly Damage Pool. */
  strengthIcon: boolean;
}

/**
 * The PC's weapon attack: its Damage Pool with each die's type, and the attack score changes that come with it.
 * Core p.81: one die of the pool counts, the player picks it. Masteries: Stonefists (p.26), Dedication and
 * One With Your Weapon (p.54), Hellish Weapon (p.22), Infuse Weapon and Dual Wielder (p.48), Holy Weapon (p.60).
 */
export function pcAttackPool(choice: PcAttackChoices): PcAttackPool | undefined {
  const { weapon, unarmed, rules } = choice;
  if (!weapon && !unarmed) return undefined;
  const stonefists = rules.has('Stonefists');
  const baseType: DamageType = weapon?.type ?? 'Bludgeoning';
  const dice: PoolDie[] = [{ die: weapon || stonefists ? 'D6' : 'D4', type: baseType, source: weapon?.name ?? UNARMED }];
  const notes: string[] = [...(weapon?.damageNotes ?? [])];
  if (!weapon && stonefists) notes.push('Stonefists · D6');
  if (weapon?.skill === UNARMED_SKILL && stonefists) dice.push({ die: 'D4', type: 'Bludgeoning', source: 'Stonefists' });
  const dedicated = !!weapon && rules.has('Dedication') && !!choice.dedication && choice.dedication === weapon.base;
  if (dedicated) dice.push({ die: 'D4', type: baseType, source: 'Dedication' });
  for (const id of choice.sustained) {
    const extra = SUSTAINED_POOL[id];
    if (extra && (!extra.weaponOnly || weapon)) dice.push(extra);
  }
  if (choice.strengthIcon && rules.has('Strength Icon')) {
    dice.push({ die: 'D4', type: 'Bludgeoning', source: 'Strength Icon' }, { die: 'D4', type: 'Bludgeoning', source: 'Strength Icon' });
  }
  // One With Your Weapon: everything the weapon deals is Psychic, which ignores Armor.
  const psychic = !!weapon && rules.has('One With Your Weapon');
  const pool = psychic ? dice.map((item) => ({ ...item, type: 'Psychic' as const })) : dice;
  if (psychic) notes.push(`One With Your Weapon · ${baseType} 대신 Psychic`);
  const extras = pool.slice(1).map(({ die, type, source }) => `${source} +${die} ${type}`);
  const dual = choice.dualWield && !!weapon;
  const versatile = !!choice.bothHands && !!weapon?.versatile && !dual;
  const mod = (weapon?.damageBonus ?? 0) + (dual ? 1 : 0) + (versatile ? 1 : 0);
  if (versatile) notes.push('Versatile 양손 +1');
  if (dual) notes.push('쌍수 피해 +1');
  const attackBonuses = [
    ...(dedicated ? [{ label: 'Dedication', value: 10 }] : []),
    ...(dual && !rules.has('Dual Wielder') ? [{ label: '쌍수', value: -40 }] : []),
  ];
  if (dual && rules.has('Dual Wielder')) notes.push('Dual Wielder · 쌍수 −40 없음');
  const fixed = mod > 0 ? `+${mod}` : '';
  return {
    name: weapon?.name ?? UNARMED,
    dice: pool.map(({ die }) => die).join('+') + fixed,
    types: pool.map(({ type }) => type),
    mod,
    type: psychic ? 'Psychic' : baseType,
    armorIgnore: 0,
    bonuses: [],
    when: [...notes, ...extras].join(' · ') || undefined,
    attackBonuses,
  };
}
