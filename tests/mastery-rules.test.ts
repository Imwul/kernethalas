import { describe, expect, it } from 'vitest';
import { campTotals } from '../src/lib/camp';
import { featureSheetBonuses } from '../src/lib/character-creation';
import { roomProgress } from '../src/lib/character-progress';
import { conditionImmunity, masteryAdvantage, masteryRules, pcDamageReactions, reactedDamage, trapAvoidance } from '../src/lib/mastery-rules';
import { pcDamageSplit, pcDamageText } from '../src/lib/pc-damage';
import { currentVitals, NO_ROOM_PROGRESS } from '../src/lib/play-character';

describe('Mastery rules the desk applies', () => {
  it('turns on a Feature with the Mastery and a Passive ability with its tier, Amulet included', () => {
    const rules = masteryRules({ masteries: [{ id: 'm-tracker', tier: 3 }], amulet: { id: 'm-bulwark', tier: 0 } });
    expect(rules.has('Survivor')).toBe(true);
    expect(rules.has('Conceal Camp')).toBe(true);
    expect(rules.has('Will to Survive')).toBe(false);
    expect(rules.has('Hard Training')).toBe(true);
    expect(rules.has('Bastion')).toBe(false);
  });

  it('gives Advantage to the listed checks and lets Hard to Hit swap Dodge for Acrobatics on traps', () => {
    const rules = masteryRules({ masteries: [{ id: 'm-tracker', tier: 1 }, { id: 'm-wraith', tier: 2 }] });
    expect(masteryAdvantage(rules, 'Perception')).toEqual(['Survivor']);
    expect(masteryAdvantage(rules, 'Resolve')).toEqual([]);
    const avoid = trapAvoidance(rules, 'Dodge');
    expect(avoid.options).toEqual(['Dodge', 'Acrobatics']);
    expect(avoid.bonus('Acrobatics')).toBe(20);
    expect(avoid.bonus('Dodge')).toBe(0);
    expect(trapAvoidance(rules, 'Athletics').options).toEqual(['Athletics']);
  });

  it('applies the PC’s own damage reactions', () => {
    const rules = masteryRules({ masteries: [{ id: 'm-bulwark', tier: 5 }, { id: 'm-flamecaster', tier: 1 }] });
    expect(pcDamageReactions(rules, 'Bludgeoning').reactions.immune).toBe(true);
    expect(pcDamageReactions(rules, 'Piercing').sources).toEqual(['Bastion · 저항']);
    expect(reactedDamage(7, pcDamageReactions(rules, 'Piercing').reactions)).toEqual({ damage: 4, healed: 0 });
    expect(reactedDamage(6, pcDamageReactions(rules, 'Fire').reactions)).toEqual({ damage: 0, healed: 6 });
    expect(conditionImmunity(masteryRules({ masteries: [{ id: 'm-abyssal-reaver', tier: 3 }] }), 'poisoned')).toBe('Demonic Pact');
  });
});

describe('out-of-combat damage to the PC', () => {
  it('takes Toughness (temporary first) before Health and re-entering the roll replaces the earlier split', () => {
    const pc = { vitals: { toughness: 3, tempToughness: 1 } };
    const first = pcDamageSplit(8, pc);
    expect(first).toEqual({ toughness: 4, health: 4 });
    expect(pcDamageText('Infernal 피해 8', first)).toBe('Infernal 피해 8 · Toughness −4 · Health −4');
    // After the first entry the desk shows Toughness 0; the refund puts the 4 it took back for the new roll.
    expect(pcDamageSplit(2, { vitals: { toughness: 0, tempToughness: 0 } }, 4)).toEqual({ toughness: 2, health: 0 });
    expect(pcDamageSplit(5, { vitals: {} })).toBeUndefined();
  });

  it('halves, ignores or heals by the PC’s reactions', () => {
    const mastery = masteryRules({ masteries: [{ id: 'm-bulwark', tier: 5 }, { id: 'm-flamecaster', tier: 1 }] });
    expect(pcDamageText('Piercing 피해 7', pcDamageSplit(7, { vitals: { toughness: 2 }, mastery }, 0, 'Piercing')))
      .toBe('Piercing 피해 7 · Bastion · 저항 → 4 · Toughness −2 · Health −2');
    expect(pcDamageText('Fire 피해 6', pcDamageSplit(6, { vitals: { toughness: 2 }, mastery }, 0, 'Fire')))
      .toBe('Fire 피해 6 · Fireheart · 회복 · Wounds +6');
    expect(pcDamageSplit(5, { vitals: { toughness: 2 }, mastery, halfHealing: true }, 0, 'Fire')?.healed).toBe(3);
    expect(pcDamageText('Fire 피해 6', pcDamageSplit(6, { vitals: { toughness: 2 }, gear: { phoenixGloves: true } }, 0, 'Fire')))
      .toBe('Fire 피해 6 · Gloves of the Blazing Phoenix · 저항 → 3 · Toughness −2 · Health −1');
  });
});

describe('sheet changes from Masteries', () => {
  it('adds permanent Feature bonuses and Mastery camp activities', () => {
    expect(featureSheetBonuses(['m-bulwark', 'm-umbra-phantom'])).toMatchObject({ skills: { Endurance: 10, Spellward: 10 }, sanity: 5 });
    const plan = campTotals({ quantities: { pray: 1, components: 3 }, hasRation: true, sleep: false, bedroll: false, darkness: false, extraCheck: 2 });
    expect(plan.check).toBe(2 - 1 - 4);
    expect(plan.exhaustion).toBe(2);
    expect(plan.spent['Crafting Supplies']).toBe(3);
    expect(plan.produced['Ritual Components']).toBe(3);
  });

  it('counts temporary Toughness gained in the place before Toughness', () => {
    const room = roomProgress([{ id: 'a', text: "임시 Toughness +1 (Conqueror's Vitality)" }, { id: 'b', text: 'Toughness −2 · Health −0' }]);
    expect(room.vitals).toMatchObject({ toughness: -2 });
    const now = currentVitals({ vitals: { toughness: 5, toughnessMax: 10, health: 8 } }, { ...NO_ROOM_PROGRESS, ...room });
    expect(now).toMatchObject({ toughness: 4, tempToughness: 0 });
  });
});

import { calculateDirectDamage } from '../src/lib/damage';
import { pcAttackPool } from '../src/lib/pc-attack';
import type { PcWeapon } from '../src/lib/play-weapons';

const sword: PcWeapon = { name: 'Longsword', base: 'Longsword', skill: 'Bladed Weapons', type: 'Slashing', speed: 0,
  damageBonus: 0, damageNotes: [], attackBonus: 0, quick: false, twoHanded: false };

describe('the PC attack Damage Pool', () => {
  it('lists each die with its type: Dedication, sustained weapon effects and Strength Icon', () => {
    const rules = masteryRules({ masteries: [{ id: 'm-weapon-master', tier: 1 }, { id: 'm-abyssal-reaver', tier: 2 }], amulet: { id: 'm-icon-caller', tier: 5 } });
    const pool = pcAttackPool({ weapon: sword, unarmed: false, rules, sustained: ['m-abyssal-reaver:2'], dedication: 'Longsword', dualWield: false, strengthIcon: true })!;
    expect(pool.dice).toBe('D6+D4+D6+D4+D4');
    expect(pool.types).toEqual(['Slashing', 'Slashing', 'Infernal', 'Bludgeoning', 'Bludgeoning']);
    expect(pool.attackBonuses).toEqual([{ label: 'Dedication', value: 10 }]);
  });

  it('dual wields at −40 with +1 damage unless Dual Wielder, and One With Your Weapon turns it Psychic', () => {
    const plain = pcAttackPool({ weapon: sword, unarmed: false, rules: masteryRules({}), sustained: [], dualWield: true, strengthIcon: false })!;
    expect(plain.dice).toBe('D6+1');
    expect(plain.attackBonuses).toEqual([{ label: '쌍수', value: -40 }]);
    const storm = pcAttackPool({ weapon: sword, unarmed: false, rules: masteryRules({ masteries: [{ id: 'm-stormbrand', tier: 1 }] }),
      sustained: ['m-stormbrand:1'], dualWield: true, strengthIcon: false })!;
    expect(storm.attackBonuses).toEqual([]);
    expect(storm.types).toEqual(['Slashing', 'Lightning']);
    const one = pcAttackPool({ weapon: sword, unarmed: false, rules: masteryRules({ masteries: [{ id: 'm-weapon-master', tier: 5 }] }),
      sustained: [], dualWield: false, strengthIcon: false })!;
    expect(one.type).toBe('Psychic');
    expect(pcAttackPool({ unarmed: true, rules: masteryRules({ masteries: [{ id: 'm-brawler', tier: 1 }] }), sustained: [], dualWield: false, strengthIcon: false })!.dice).toBe('D6');
  });

  it('adds Savage Will after the Critical Strike multiplier', () => {
    const result = calculateDirectDamage({ roll: 4, modifier: 0, type: 'Slashing', critical: 2, weak: false, armor: 0, extraArmorIgnore: 0,
      reduction: 0, reactions: { vulnerable: false, resistant: false, immune: false, restored: false }, unmultiplied: 3 });
    expect(result.amount).toBe(11);
  });
});
