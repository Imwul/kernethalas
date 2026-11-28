import { createContext, useContext } from 'react';
import type { GearItem } from './play-inventory';

// Same normalisation as the ledger's gearKey, kept here so the ledger module can import this one.
const gearKey = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Gear whose rule the play desk applies by itself while it sits in the ledger (core p.212 common gear, pp.234–240 relics).
 * Only carried, unbroken items count; the player can still change any default it sets.
 */
export const CarriedGearContext = createContext<readonly GearItem[] | null>(null);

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
