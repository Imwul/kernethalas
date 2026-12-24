import { describe, expect, test } from 'vitest';
import { armorStats, wornArmorAt, wornArmorBonuses } from '../src/lib/armor';
import type { GearItem } from '../src/lib/play-inventory';
import { skillSheetEffect, sheetEffectRule } from '../src/lib/skill-effects';

const worn = (name: string, extra: Partial<GearItem> = {}): GearItem => ({ id: name, name, count: 1, location: 'equipped', weight: 'normal', ...extra });

describe('worn armor', () => {
  test('reads each piece from the armor tables by its ledger name', () => {
    expect(armorStats('Plate')).toMatchObject({ slot: 'Torso', armor: 3, integrity: 'D12' });
    expect(armorStats('Light Vambraces')).toEqual({ slot: 'Vambraces', armor: 1, integrity: 'D6', skills: [] });
    expect(armorStats('Heavy Helmet · Rare · Dodge +20')).toMatchObject({ slot: 'Helmet', armor: 3, skills: [{ skill: 'Perception', value: -15 }] });
    expect(armorStats('Full Shield')).toMatchObject({ slot: 'Shield', armor: 0, skills: [{ skill: 'Parry', value: 15 }] });
    expect(armorStats('Longsword')).toBeNull();
  });

  test('only worn, unbroken pieces change skills, and Hard Training ignores Maneuverability', () => {
    const items = [worn('Hide Scale'), worn('Light Helmet'), worn('Wall Shield', { location: 'pack' }), worn('Medium Helmet', { integrity: 'broken' })];
    expect(wornArmorBonuses(items)).toEqual([
      ...['Acrobatics', 'Dodge', 'Stealth'].map((skill) => ({ skill, value: -10, source: 'Hide Scale' })),
      { skill: 'Perception', value: -5, source: 'Light Helmet' },
    ]);
    expect(wornArmorBonuses(items, true)).toEqual([{ skill: 'Perception', value: -5, source: 'Light Helmet' }]);
  });

  test('covers the PC Hit Locations, and an empty ledger leaves the Armor unknown', () => {
    const items = [worn('Mail'), worn('Heavy Greaves')];
    expect(wornArmorAt(items, 'Abdomen')).toEqual({ armor: 2, source: 'Mail' });
    expect(wornArmorAt(items, 'Left Leg')).toEqual({ armor: 3, source: 'Heavy Greaves' });
    expect(wornArmorAt(items, 'Head')).toEqual({ armor: 0, source: undefined });
    expect(wornArmorAt([], 'Head')).toBeNull();
    expect(wornArmorAt(null, 'Head')).toBeNull();
  });
});

describe('critical and fumble effects on the sheet', () => {
  test('only effects that change tracked values wait for a die', () => {
    expect(skillSheetEffect('Endurance', 'fumble')).toBe('endurance:fumble');
    expect(skillSheetEffect('Stealth', 'fumble')).toBeNull();
    expect(skillSheetEffect('Resolve', 'failure')).toBeNull();
  });

  test('write their change with the PC’s own Toughness and Aether', () => {
    const pc = { vitals: { toughness: 2, aether: 0 } };
    expect(sheetEffectRule('resolve:critical').text(4, pc)).toBe('Sanity +4 (Resolve 대성공)');
    expect(sheetEffectRule('acrobatics:fumble').text(5, pc)).toBe('Bludgeoning 피해 5 (Acrobatics 대실패) · Toughness −2 · Health −3');
    expect(sheetEffectRule('attack-fumble:5').text(6, { vitals: { toughness: 2, aether: 9 } })).toBe('Aether −6 (PC 공격자 펌블)');
    expect(sheetEffectRule('attack-fumble:5').text(6, pc)).toBe('Piercing 피해 1 (PC 공격자 펌블 · Aether 없음) · Toughness −1 · Health −0');
  });
});
