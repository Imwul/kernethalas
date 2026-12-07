import { creatureById, type CreatureAction, type CreatureRecord } from '../content/entries/creatures';
import { calculateCreatureAdaptation } from './creature-adaptation';
import { creatureAttackDamage, creatureAttackPool, creaturePenetration } from './creature-combat';
import { calculateDirectDamage, listedDamageReactions, type DamageType } from './damage';
import { creatureDefenses } from '../content/creature-defenses';
import type { IncomingAttack } from '../components/DamageCalculator';
import type { PlaySlots } from './play-roll-history';

/**
 * The PC's Minions (Core p.93): summoned or dominated creatures that fight beside the PC until destroyed.
 * They are kept across places like the character record, heal fully once a room is cleared,
 * and each one holds the Sustained Aether of the ability that brought it until it is gone (p.74).
 */
export const PLAY_MINIONS_SLOT = 'pcMinions';
export const MINION_LIMIT = 12;

/** Mastery abilities that bring a Minion into play and the stat block each one raises (pp.24, 34, 36, 38, 200–203). */
export const SUMMONED_MINIONS: Readonly<Record<string, string>> = {
  'Summon Arcane Companion': 'cr-arcane-companion',
  'Summon Fire Elemental': 'cr-fire-elemental',
  'Summon Frost Elemental': 'cr-frost-elemental',
  'Raise Skeleton': 'cr-skeleton',
  'Raise Wight': 'cr-wight',
};
/** Mindbinder “Dominate” (p.44): the target becomes the PC's Minion. */
export const DOMINATE = 'Dominate';

export type MinionHold = { id: string; name: string; reserved: number };
/** A creature that is not the PC answering an action's checks with its stat block (a Minion, or an enemy a Minion targets). */
export type NpcDefender = {
  id: string;
  name: string;
  creature: CreatureRecord;
  check: (stat: string) => { stat: string; value: number | null };
  /** Set when the defender is one of the PC's Minions: damage it takes can be applied to the roster. */
  minionId?: string;
  /** Level its stat block is adapted to (dominated creatures and enemies); null for a summoned Minion's printed block. */
  level?: number | null;
};
export type PlayMinion = {
  id: string;
  creatureId: string;
  /** Shown in the book's English with a number, e.g. "Skeleton 2". */
  label: string;
  /** Damage taken since the last full heal; current Health is the maximum minus this. */
  damage: number;
  /** The ability whose Sustained cost this Minion holds. */
  hold?: MinionHold;
  /** Dominated from an enemy: Level Adaptation applies to its stat block. */
  dominated?: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isLabel = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 60;

function isHold(value: unknown): value is MinionHold {
  if (!isRecord(value)) return false;
  const { id, name, reserved, ...rest } = value;
  return !Object.keys(rest).length && typeof id === 'string' && id.length > 0 && id.length <= 200 && isLabel(name)
    && Number.isSafeInteger(reserved) && (reserved as number) > 0 && (reserved as number) <= 999;
}

function isMinion(value: unknown): value is PlayMinion {
  if (!isRecord(value)) return false;
  const { id, creatureId, label, damage, hold, dominated, ...rest } = value;
  return !Object.keys(rest).length && typeof id === 'string' && id.length > 0 && id.length <= 80
    && typeof creatureId === 'string' && creatureById.has(creatureId) && isLabel(label)
    && Number.isSafeInteger(damage) && (damage as number) >= 0 && (damage as number) <= 9999
    && (hold === undefined || isHold(hold)) && (dominated === undefined || dominated === true);
}

export function isPlayMinions(value: unknown): value is PlayMinion[] {
  return Array.isArray(value) && value.length <= MINION_LIMIT && value.every(isMinion)
    && new Set(value.map(({ id }) => id)).size === value.length
    && new Set(value.map(({ label }) => label)).size === value.length;
}

const NO_MINIONS: PlayMinion[] = [];
export function readPlayMinions(slots: PlaySlots): PlayMinion[] {
  const stored = slots[PLAY_MINIONS_SLOT];
  return isPlayMinions(stored) ? stored : NO_MINIONS;
}

/** Maximum Aether the roster holds back while its Minions last. */
export function minionReservedAether(minions: readonly PlayMinion[]) {
  return minions.reduce((total, { hold }) => total + (hold?.reserved ?? 0), 0);
}

/** "Skeleton 1", "Skeleton 2", … numbered past every Minion of the same kind still in the roster. */
export function nextMinionLabel(minions: readonly PlayMinion[], creature: Pick<CreatureRecord, 'name'>) {
  const taken = new Set(minions.map(({ label }) => label));
  for (let number = 1; ; number += 1) {
    const label = `${creature.name} ${number}`;
    if (!taken.has(label)) return label;
  }
}

/** Gravecaller “Necrolord” (p.38): the PC's Undead Minions have +2 Health and deal +D6 Necrotic damage. */
export function necrolordApplies(creature: Pick<CreatureRecord, 'types'>, necrolord: boolean) {
  return necrolord && creature.types.includes('Undead');
}

export type MinionStats = {
  combatSkill: number | null;
  magicResistance: number | null;
  health: number | null;
  /** Level Adaptation damage bonuses (dominated creatures) and Necrolord's die, as damage pool bonuses. */
  damageBonuses: string[];
};

/** A summoned Minion keeps its printed stat block (p.93); a dominated creature keeps the one it was fought with. */
export function minionStats(minion: Pick<PlayMinion, 'dominated'>, creature: CreatureRecord, level: number | null, necrolord: boolean): MinionStats {
  const adaptation = calculateCreatureAdaptation(creature, minion.dominated ? level : null);
  const undead = necrolordApplies(creature, necrolord);
  const health = adaptation.stats.health.value;
  return {
    combatSkill: adaptation.stats.combatSkill.value,
    magicResistance: adaptation.stats.magicResistance.value,
    health: health === null ? null : health + (undead ? 2 : 0),
    damageBonuses: minion.dominated ? adaptation.damageBonuses : [],
  };
}

/**
 * A creature that is not the PC has no Skills. Checks the book names for the PC are made with the stat block's
 * nearest value (p.132 describes what each stat covers): Spellward → Magic Resistance, Dodge → Combat Skill,
 * Athletics/Acrobatics → Body, Resolve → Mind. The book does not spell this out, so the UI labels it editorial.
 */
const NPC_CHECKS: Record<string, keyof Pick<CreatureRecord, 'mind' | 'body' | 'endurance' | 'combatSkill' | 'magicResistance'>> = {
  'Magic Resistance': 'magicResistance', Spellward: 'magicResistance',
  'Combat Skill': 'combatSkill', Dodge: 'combatSkill',
  Body: 'body', Athletics: 'body', Acrobatics: 'body', Stealth: 'body', Thievery: 'body',
  Mind: 'mind', Resolve: 'mind', Perception: 'mind', Reason: 'mind',
  Endurance: 'endurance',
};
export const NPC_CHECK_LABELS: Record<string, string> = {
  magicResistance: 'Magic Resistance', combatSkill: 'Combat Skill', body: 'Body', mind: 'Mind', endurance: 'Endurance',
};

/** The stat a non-PC creature rolls for a named check and its value at this level (null when unknown). */
export function npcCheck(check: string, creature: CreatureRecord, level: number | null) {
  const key = NPC_CHECKS[check];
  if (!key) return { stat: check, value: null };
  const adapted = calculateCreatureAdaptation(creature, level).stats;
  const value = key === 'combatSkill' ? adapted.combatSkill.value : key === 'magicResistance' ? adapted.magicResistance.value
    : /^\d+$/.test(creature[key].trim()) ? Number(creature[key]) : null;
  return { stat: NPC_CHECK_LABELS[key], value };
}

/** One Minion's Physical action as an attack: its Damage Pool with Necrolord's Necrotic die beside the action's own. */
export function minionAttack(creature: CreatureRecord, action: CreatureAction, stats: MinionStats, necrolord: boolean): IncomingAttack[] {
  const undead = necrolordApplies(creature, necrolord);
  return creatureAttackDamage(creature, action).map((damage) => {
    const pool = creatureAttackPool(damage, stats.damageBonuses);
    const base = pool.dice ? [...pool.dice.matchAll(/(\d*)D\d+/gi)].flatMap(([, count]) => Array.from({ length: Number(count || 1) }, () => damage.type)) : [];
    if (!undead) return { name: action.name, when: damage.when, armorIgnore: creaturePenetration(creature), ...pool };
    const dice = pool.dice ? pool.dice.replace(/([+-]\d+)?$/, (fixed) => `+D6${fixed}`) : 'D6';
    return {
      name: action.name, when: damage.when, armorIgnore: creaturePenetration(creature), ...pool, dice,
      bonuses: [...pool.bonuses, '+D6 Necrotic (Necrolord)'], types: [...base, 'Necrotic' as DamageType],
    };
  });
}

/** Damage from an action that is not an attack lands without Armor (no Hit Location, p.80); the Minion's type still reacts. */
export function minionActionDamage(creature: CreatureRecord, amount: number, type: DamageType, magical: boolean) {
  const reactions = listedDamageReactions(type, magical, creatureDefenses(creature));
  return calculateDirectDamage({ roll: amount, modifier: 0, type, critical: 1, weak: false, armor: 0, extraArmorIgnore: 0, reduction: 0, reactions });
}
