import { createContext } from 'react';
import type { CreatureRecord } from '../content/entries/creatures';

/**
 * Domain-wide changes to the creatures fought there: the Overseer's Influence (core p.100, every creature but the
 * Overseer) and the Growing Darkness results that strengthen a creature type (pp.120–122). The creature record is
 * rewritten once, so every combat tool reads the same numbers.
 */
export type DomainCombat = {
  /** Influence rolls in force: the domain's own and any extra ones from Growing Darkness 81–100. */
  influences: { roll: number; damageType?: string }[];
  /** Growing Darkness rows (by their first number) still active in this domain. */
  darkness: number[];
  /** The domain's Overseer, which its own Influence does not affect. */
  overseerId?: string;
};

export const DomainCombatContext = createContext<DomainCombat | null>(null);

export const DOMAIN_TRAIT = 'Domain: ';
export const CRIT_IMMUNE_TRAIT = `${DOMAIN_TRAIT}Critical Strike 면역 (Tough)`;
export const FRENZIED_TRAIT = `${DOMAIN_TRAIT}주는 피해 +1 (Frenzied)`;
export const CORRUPTING_TRAIT = `${DOMAIN_TRAIT}한 번에 5 이상 피해를 주면 대상은 Resolve, 실패 시 Sanity −1 (Corrupting)`;
/** Dice of extra Health from the Vital Influence, from its trait. */
export const vitalDice = (creature: Pick<CreatureRecord, 'traits'>) =>
  creature.traits.map((trait) => /^Domain: Health \+(\d+)D6 \(Vital/.exec(trait)?.[1]).find(Boolean);

const DARKNESS_TYPES: Record<number, string> = { 1: 'Animal', 13: 'Elemental', 23: 'Astral', 35: 'Plant', 51: 'Demon', 59: 'Undead', 65: 'Humanoid', 77: 'Construct' };

/**
 * What this domain's active Growing Darkness does to the PC (pp.120–122): Spellward −5 (21–22), every damage +1 (55–56),
 * an Endurance check after each Sanity loss (61–62) and Demanding non-combat Skill checks (73–74). The first two add up
 * when rolled again; the last two are either on or off.
 */
export function pcDarkness(rows: readonly number[]) {
  const count = (row: number) => rows.filter((active) => active === row).length;
  return { spellward: 5 * count(21), damage: count(55), sanityStrain: rows.includes(61), dull: rows.includes(73) };
}

const plus = (value: string, amount: number) => /^\d+$/.test(value.trim()) ? String(Number(value) + amount) : value;

function withPenetrating(traits: string[], amount: number) {
  const index = traits.findIndex((trait) => /^Penetrating \(\d+\)$/i.test(trait));
  if (index < 0) return [...traits, `Penetrating (${amount})`];
  const current = Number(/\((\d+)\)/.exec(traits[index])![1]);
  return traits.map((trait, i) => i === index ? `Penetrating (${current + amount})` : trait);
}

/** The creature as it fights in this domain, with each applied change named in a `Domain:` trait. */
export function fieldedCreature(creature: CreatureRecord, domain: DomainCombat | null, level: number | null): CreatureRecord {
  // The PC's own Minions are not the domain's creatures.
  if (!domain || creature.group === 'minion') return creature;
  let { combatSkill, magicResistance, mind } = creature;
  let traits = [...creature.traits];
  const notes: string[] = [];
  const influenced = creature.id !== domain.overseerId;
  for (const { roll, damageType } of influenced ? domain.influences : []) {
    switch (roll) {
      case 1: notes.push(CRIT_IMMUNE_TRAIT); break;
      case 2: {
        const dice = level === null ? 0 : Math.floor(level / 5);
        notes.push(`${DOMAIN_TRAIT}Health +${dice ? `${dice}D6` : '0'} (Vital · 레벨 5마다 D6)`);
        break;
      }
      case 3: notes.push(FRENZIED_TRAIT); break;
      case 4: combatSkill = plus(combatSkill, 10); notes.push(`${DOMAIN_TRAIT}Combat Skill +10 (Skilled)`); break;
      case 5: magicResistance = plus(magicResistance, 10); notes.push(`${DOMAIN_TRAIT}Magic Resistance +10 (Magebane)`); break;
      case 6:
        if (damageType) {
          traits.push(`Resistant to ${damageType} damage`);
          notes.push(`${DOMAIN_TRAIT}${damageType} 피해에 Resistant (Resistant)`);
        }
        break;
      case 7: notes.push(CORRUPTING_TRAIT); break;
      case 8: notes.push(`${DOMAIN_TRAIT}처치될 때 Arcane 피해 1 (Unstable)`); break;
      case 9: mind = plus(mind, 20); notes.push(`${DOMAIN_TRAIT}Mind +20 (Alert)`); break;
      case 10: traits = withPenetrating(traits, 1); notes.push(`${DOMAIN_TRAIT}Penetrating +1 (Piercing)`); break;
    }
  }
  for (const row of domain.darkness) {
    const type = DARKNESS_TYPES[row];
    if (type && creature.types.includes(type)) {
      combatSkill = plus(combatSkill, 10);
      notes.push(`${DOMAIN_TRAIT}Combat Skill +10 (짙어지는 어둠 ${row}–${row + 1} · ${type})`);
    }
  }
  if (!notes.length && traits.length === creature.traits.length) return creature;
  return { ...creature, combatSkill, magicResistance, mind, traits: [...traits, ...notes] };
}

/** Pack (p.132): +5 Combat Skill for each other living Pack creature of the same kind in the room. */
export const packBonus = (creature: Pick<CreatureRecord, 'traits'>, others: number) => creature.traits.includes('Pack') ? 5 * others : 0;
export function withPack(creature: CreatureRecord, others: number): CreatureRecord {
  const bonus = packBonus(creature, others);
  return bonus ? { ...creature, combatSkill: plus(creature.combatSkill, bonus) } : creature;
}

export const domainNotes = (creature: Pick<CreatureRecord, 'traits'>) =>
  creature.traits.filter((trait) => trait.startsWith(DOMAIN_TRAIT)).map((trait) => trait.slice(DOMAIN_TRAIT.length));
