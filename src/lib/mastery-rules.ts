import { masteryCatalog } from '../content/entries/masteries';
import type { DamageReactions, DamageType } from './damage';
import type { PlayCharacter } from './play-character';

/**
 * Passive Mastery rules the play desk applies by itself: a Mastery's Feature from the moment it is chosen
 * (Core p.21), or from the Amulet while it is worn (p.63), and a Passive ability once its tier is unlocked.
 * Each rule names the book's Feature or ability so the desk can say why a number changed.
 */
export interface MasteryRules {
  /** Feature or ability names in effect, e.g. 'Survivor', 'Bastion'. */
  names: ReadonlySet<string>;
  has(name: string): boolean;
}

export const NO_MASTERY_RULES: MasteryRules = { names: new Set(), has: () => false };

export function masteryRules(character: Pick<PlayCharacter, 'masteries' | 'amulet'> | null | undefined): MasteryRules {
  if (!character) return NO_MASTERY_RULES;
  const names = new Set<string>();
  const learned = [...(character.masteries ?? []), ...(character.amulet ? [character.amulet] : [])];
  for (const { id, tier } of learned) {
    const mastery = masteryCatalog.find((item) => item.id === id);
    if (!mastery) continue;
    names.add(mastery.feature.name);
    for (const ability of mastery.abilities) if (ability.tier <= tier) names.add(ability.name);
  }
  return { names, has: (name) => names.has(name) };
}

type CheckRule = { name: string; skills: readonly string[] };

/** Features that give Advantage on a check: Tracker “Survivor” (p.50), Zealot “Divine Guidance” (p.60). */
const ADVANTAGE_RULES: readonly CheckRule[] = [
  { name: 'Survivor', skills: ['Scavenge', 'Perception'] },
  { name: 'Divine Guidance', skills: ['Resolve'] },
];

export function masteryAdvantage(rules: MasteryRules, skill: string) {
  return ADVANTAGE_RULES.filter(({ name, skills }) => rules.has(name) && skills.includes(skill)).map(({ name }) => name);
}

/** Wraith “Hard to Hit” (p.56) lets Acrobatics stand in for Dodge to avoid a trap; “Spatial Awareness” adds +20 to it. */
export function trapAvoidance(rules: MasteryRules, skill: string) {
  const options = skill === 'Dodge' && rules.has('Hard to Hit') ? ['Dodge', 'Acrobatics'] : [skill];
  return { options, bonus: (chosen: string) => chosen === 'Acrobatics' && rules.has('Spatial Awareness') ? 20 : 0 };
}

type ReactionRule = { name: string; type: DamageType; reaction: keyof DamageReactions };

/**
 * How the PC takes a damage type: Bulwark “Bastion” (p.28), Flamecaster “Fireheart” (p.34),
 * Gravecaller “Necrolord” (p.38), Wrathspawn “Vicious Warrior” (p.58).
 */
const REACTION_RULES: readonly ReactionRule[] = [
  { name: 'Bastion', type: 'Bludgeoning', reaction: 'immune' },
  { name: 'Bastion', type: 'Piercing', reaction: 'resistant' },
  { name: 'Fireheart', type: 'Fire', reaction: 'restored' },
  { name: 'Necrolord', type: 'Necrotic', reaction: 'restored' },
  { name: 'Vicious Warrior', type: 'Slashing', reaction: 'resistant' },
];

/** The PC's own reactions to one damage type, with the Features or gear behind them. `extra` adds gear (Phoenix gloves). */
export function pcDamageReactions(rules: MasteryRules, type: DamageType | null, extra: readonly ReactionRule[] = []) {
  const reactions: DamageReactions = { vulnerable: false, resistant: false, immune: false, restored: false };
  const sources: string[] = [];
  if (!type) return { reactions, sources };
  for (const rule of [...REACTION_RULES.filter(({ name }) => rules.has(name)), ...extra]) {
    if (rule.type !== type) continue;
    reactions[rule.reaction] = true;
    sources.push(`${rule.name} · ${REACTION_KO[rule.reaction]}`);
  }
  return { reactions, sources };
}

const REACTION_KO: Record<keyof DamageReactions, string> = { vulnerable: '취약', resistant: '저항', immune: '면역', restored: '회복' };

/** Gloves of the Blazing Phoenix (p.236): Fire Resistant while worn. */
export const PHOENIX_GLOVES_REACTION: ReactionRule = { name: 'Gloves of the Blazing Phoenix', type: 'Fire', reaction: 'resistant' };

/** Abyssal Reaver “Demonic Pact” (p.22): immune to these conditions. */
export function conditionImmunity(rules: MasteryRules, condition: string) {
  return rules.has('Demonic Pact') && /^(frightened|poisoned)\b/i.test(condition) ? 'Demonic Pact' : null;
}

/**
 * Damage the PC takes after its own reactions (Core p.82): Immune ignores it, Resistant halves it (round up),
 * Restored heals as much instead. Vulnerable and Resistant together cancel out.
 */
export function reactedDamage(amount: number, reactions: DamageReactions) {
  if (reactions.immune) return { damage: 0, healed: 0 };
  const halved = reactions.resistant && !reactions.vulnerable ? Math.ceil(amount / 2) : amount;
  const doubled = reactions.vulnerable && !reactions.resistant ? halved * 2 : halved;
  return reactions.restored ? { damage: 0, healed: doubled } : { damage: doubled, healed: 0 };
}
