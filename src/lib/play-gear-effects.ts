import { createContext, useContext } from 'react';
import type { GearEffect, GearItem } from './play-inventory';

// Same normalisation as the ledger's gearKey, kept here so the ledger module can import this one.
const gearKey = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Gear whose rule the play desk applies by itself while it sits in the ledger (core p.212 common gear, pp.234–240 relics).
 * Only carried, unbroken items count; the player can still change any default it sets.
 */
export const CarriedGearContext = createContext<readonly GearItem[] | null>(null);
/** Posts one gear effect to the ledger from outside the gear drawer (e.g. naming a ring's chosen skill). */
export const GearEffectContext = createContext<((effect: GearEffect, reason: string) => Promise<boolean>) | null>(null);

const GEAR_RULES = {
  bedroll: { names: ['bedroll', '침낭'], text: 'Bedroll · 야영 판정 +1' },
  crowbar: { names: ['crowbar', '쇠지렛대'], text: 'Crowbar · 문·용기 강제 개방 Athletics +10' },
  toolkit: { names: ["thieves' toolkit", 'thieves’ toolkit', 'thieves toolkit', '도둑 도구'], text: 'Thieves’ Toolkit · 함정 해제 가능, Thievery +5' },
  beltLamp: { names: ['belt lamp', '벨트 램프'], text: 'Belt Lamp · 손을 쓰지 않는 광원, 벨트 한 칸 차지, Lamp Oil 사용' },
  thirdEye: { names: ['third eye of emaricus'], text: 'Third Eye of Emaricus · Perception·Scavenge 유리, 기습당하지 않음' },
  borestian: { names: ['borestian stone'], text: 'Borestian Stone · 물약을 Medicine 판정 없이 감정' },
  diary: { names: ['blank diary', 'diary'], text: 'Blank Diary · Personal Goal 3개까지 진행' },
  echo: { names: ['echo of resurgence'], text: 'Echo of Resurgence · 치명적 일격 하나를 무시하고 Health D10 회복, 그 뒤 파괴' },
  vitalbane: { names: ['vitalbane cinch'], text: 'Vitalbane Cinch · Health +5, Hexmancer Tier 4 Drain Lifeforce' },
  diadem: { names: ['diadem of aetheric power'], text: 'Diadem of Aetheric Power · 최대 Aether +10, 피해 능력 +D4' },
  bandOfKnowledge: { names: ['band of knowledge'], text: 'Band of Knowledge · 야영 뒤 Skill 하나 +50 (다음 야영까지)' },
  phoenixGloves: { names: ['gloves of the blazing phoenix'], text: 'Gloves of the Blazing Phoenix · Fire Resistant, 야영당 1회 Summon Fire Elemental' },
  arcaneTempest: { names: ['ring of arcane tempest'], text: 'Ring of Arcane Tempest · 야영당 1회 방의 모든 적에게 2D10 Arcane' },
  aegis: { names: ['aegis of the eternal sentinel'], text: 'Aegis of the Eternal Sentinel · Parry +20, 방당 1회 한 근원의 피해 무시' },
} as const;

export type GearRule = keyof typeof GEAR_RULES;
export type GearEffects = Record<GearRule, boolean>;

/** The item's own name: the part before any " · " details the journal added. */
const baseName = (name: string) => gearKey(name.split(' · ')[0]);

export function carries(items: readonly GearItem[], names: readonly string[]) {
  return items.some((item) => item.count > 0 && item.integrity !== 'broken' && names.includes(baseName(item.name)));
}

export function gearEffects(items: readonly GearItem[] | null | undefined): GearEffects {
  const found = {} as GearEffects;
  for (const [rule, { names }] of Object.entries(GEAR_RULES) as [GearRule, (typeof GEAR_RULES)[GearRule]][]) {
    found[rule] = !!items && carries(items, names);
  }
  return found;
}

/** One line per rule the ledger switches on, for the character tab. */
export function gearEffectLines(effects: GearEffects) {
  return (Object.keys(GEAR_RULES) as GearRule[]).filter((rule) => effects[rule]).map((rule) => GEAR_RULES[rule].text);
}

/** Where a new ledger item starts out: a Belt Lamp is attached to the Belt. */
export function defaultGearLocation(name: string) {
  return GEAR_RULES.beltLamp.names.some((known) => known === baseName(name)) ? 'belt' as const : 'pack' as const;
}

export function useCarriedGear() {
  return useContext(CarriedGearContext);
}

export function useGearEffects() {
  return gearEffects(useCarriedGear());
}

export type GearBonus = { skill: string; value: number; source: string };
export type GearCheckRules = {
  bonuses: GearBonus[];
  advantages: { skill: string; source: string }[];
  sanityMax: number;
  /** Maximum Health, Toughness and Aether changes from worn gear */
  maxima: { health: number; toughness: number; aether: number };
  /** Situational bonuses the matching tool applies when that situation comes up */
  situational: { doorForce: number; dodgeAfterDamage: number; enemyAttack: number; exhaustionLess: number; afterFightToughness: number;
    campHealth: number; campSanity: number; light: boolean; carry: number; keepTension: boolean;
    /** Belt property 11 (Core p.226): Belt Checks break nothing in its slots. */
    beltImmune: boolean };
  /** Equipped properties that need a choice the name does not record, e.g. "원하는 Skill +20" without its skill. */
  unassigned: { itemId: string; name: string; part: string; label: string }[];
};

const RESISTANCES = ['Endurance', 'Resolve', 'Spellward'];
// Magic properties are written into the ledger name by the loot journal and camp attunement (core pp.225–229).
const RESISTANCE_RISE = /^(Endurance|Resolve|Spellward)가 희귀도에 따라 \+(\d+) 오른다$/;
const ALL_RESISTANCES = /^세 Resistance가 모두 희귀도에 따라 \+(\d+) 오른다$/;
const FLAT_BONUS = /^([A-Z][A-Za-z&' ]*[a-z]) \+(\d+)$/;
const CHOSEN_SKILL = /^원하는 Skill \+(\d+)$/;
const ADVANTAGE = /^([A-Z][A-Za-z]+)(?: 판정)? Advantage$/;
const MAXIMUM = /최대 (Health|Toughness|Aether|Sanity) ([+−-])(\d+)(?!\s*[dD]\d)/g;
const DOOR_FORCE = /^문을 부술 때 Athletics \+(\d+)$/;
const DODGE_AFTER_DAMAGE = /^피해를 주면 다음 턴까지 Dodge \+(\d+)$/;
const ENEMY_ATTACK = /^나를 공격하는 적 Combat Skill −(\d+)$/;
const PARRY_ATTACK = /^Parry할 때 공격 Skill \+(\d+)$/;
// Core p.239: relics with flat check rules.
const RELIC_BONUSES: Record<string, { bonuses?: [string, number][]; advantages?: string[]; maxima?: Partial<Record<'health' | 'aether', number>> }> = {
  'aegis of the eternal sentinel': { bonuses: [['Parry', 20]] },
  'vitalbane cinch': { maxima: { health: 5 } },
  'diadem of aetheric power': { maxima: { aether: 10 } },
};

/** Check rules from worn gear: only items in the 착용 (equipped) slot apply. */
export function gearCheckRules(items: readonly GearItem[] | null | undefined): GearCheckRules {
  const rules: GearCheckRules = { bonuses: [], advantages: [], sanityMax: 0, maxima: { health: 0, toughness: 0, aether: 0 },
    situational: { doorForce: 0, dodgeAfterDamage: 0, enemyAttack: 0, exhaustionLess: 0, afterFightToughness: 0, campHealth: 0, campSanity: 0,
      light: false, carry: 0, keepTension: false, beltImmune: false }, unassigned: [] };
  for (const item of items ?? []) {
    if (item.count < 1 || item.integrity === 'broken' || item.location !== 'equipped') continue;
    const parts = item.name.split(' · ').map((part) => part.trim().replace(/\.$/, ''));
    const source = parts[0];
    const relic = RELIC_BONUSES[gearKey(source)];
    for (const [skill, value] of relic?.bonuses ?? []) rules.bonuses.push({ skill, value, source });
    for (const skill of relic?.advantages ?? []) rules.advantages.push({ skill, source });
    for (const [key, value] of Object.entries(relic?.maxima ?? {}) as ['health' | 'aether', number][]) rules.maxima[key] += value;
    for (const part of parts.slice(1)) {
      let match: RegExpExecArray | null;
      const maxima = [...part.matchAll(MAXIMUM)];
      for (const found of maxima) {
        const amount = (found[2] === '+' ? 1 : -1) * Number(found[3]);
        if (found[1] === 'Sanity') rules.sanityMax += amount;
        else rules.maxima[found[1].toLowerCase() as 'health' | 'toughness' | 'aether'] += amount;
      }
      if (maxima.length) continue;
      if ((match = RESISTANCE_RISE.exec(part))) rules.bonuses.push({ skill: match[1], value: Number(match[2]), source });
      else if ((match = ALL_RESISTANCES.exec(part))) {
        for (const skill of RESISTANCES) rules.bonuses.push({ skill, value: Number(match[1]), source });
      } else if ((match = FLAT_BONUS.exec(part))) rules.bonuses.push({ skill: match[1], value: Number(match[2]), source });
      else if ((match = ADVANTAGE.exec(part))) rules.advantages.push({ skill: match[1], source });
      else if ((match = DOOR_FORCE.exec(part))) rules.situational.doorForce += Number(match[1]);
      else if ((match = DODGE_AFTER_DAMAGE.exec(part))) rules.situational.dodgeAfterDamage += Number(match[1]);
      else if ((match = ENEMY_ATTACK.exec(part))) rules.situational.enemyAttack -= Number(match[1]);
      else if (/^Exhaustion을 얻을 때마다 1 적게/.test(part)) rules.situational.exhaustionLess += 1;
      else if (/^전투 조우 승리 후 D6: 1–3이면 Toughness D4 회복/.test(part)) rules.situational.afterFightToughness += 1;
      else if (/^야영 후 회복하는 Health \+D4/.test(part)) rules.situational.campHealth += 1;
      else if (/^야영 후 회복하는 Sanity \+D4/.test(part)) rules.situational.campSanity += 1;
      else if (/^광원 역할/.test(part)) rules.situational.light = true;
      else if ((match = /^소지 한도 \+(\d+)/.exec(part))) rules.situational.carry += Number(match[1]);
      else if (/^Breather 때 Tension Die를 낮추지 않음/.test(part)) rules.situational.keepTension = true;
      else if (/^벨트 칸의 아이템이 벨트 판정 피해에 면역/.test(part)) rules.situational.beltImmune = true;
      else if ((match = PARRY_ATTACK.exec(part))) rules.bonuses.push({ skill: 'Parry', value: Number(match[1]), source });
      else if (CHOSEN_SKILL.test(part)) rules.unassigned.push({ itemId: item.id, name: item.name, part, label: `${source} · ${part}` });
    }
  }
  return rules;
}

/** Initiative is a Perception check, so Perception gear counts too; Initiative-only gear (a weapon property) adds on top. */
export function gearRulesFor(rules: GearCheckRules, skill: string) {
  const names = skill === 'Initiative' ? ['Perception', 'Initiative'] : [skill];
  return {
    fixed: rules.bonuses.filter((bonus) => names.includes(bonus.skill)).map(({ value, source }) => ({ label: source, value })),
    advantage: rules.advantages.filter((rule) => names.includes(rule.skill)).map(({ source }) => source),
  };
}

/** The maximum changes from worn gear, in the shape the character progress uses. */
export function gearMaxBonus(rules: GearCheckRules) {
  return { ...rules.maxima, sanity: rules.sanityMax };
}
