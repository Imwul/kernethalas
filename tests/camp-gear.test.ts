import { describe, expect, it } from 'vitest';
import { attunedName, baseIntegrity, repairTargets, repairableGear, unattunedMagicItems } from '../src/lib/camp-gear';
import { defaultGearLocation, gearCheckRules, gearEffects, gearRulesFor } from '../src/lib/play-gear-effects';
import { applyGearEffect, type GearItem } from '../src/lib/play-inventory';

const item = (name: string, extra: Partial<GearItem> = {}): GearItem => ({ id: name, name, count: 1, location: 'pack', weight: 'normal', ...extra });

describe('camp gear links', () => {
  it('finds unattuned magic items with their property table and renames them once attuned', () => {
    const found = unattunedMagicItems([item('Ring · 미조율'), item('Boots · Rare · +10 Dodge'), item('Torch')]);
    expect(found.map(({ item: { name }, propertiesId }) => [name, propertiesId])).toEqual([['Ring · 미조율', 't-props-ring']]);
    expect(attunedName('Ring · 미조율 · 금빛', ['Rare', 'A', 'B'])).toBe('Ring · Rare · A · B · 금빛');
  });

  it('lists worn armor and the dice it can be repaired to', () => {
    expect(baseIntegrity('Plate')).toBe('D12');
    expect(baseIntegrity('Armor Mail · Rare · Armor +1')).toBe('D8');
    expect(repairableGear([item('Torch'), item('Plate', { integrity: 'D12' }), item('Mail', { integrity: 'D6' }),
      item('Old shield', { integrity: 'broken', count: 0 })]).map(({ item: { name } }) => name)).toEqual(['Mail', 'Old shield']);
    expect(repairTargets('D6')).toEqual(['D12', 'D10', 'D8']);
  });

  it('puts a repaired broken item back at one and renames ledger items', () => {
    const ledger = { items: [item('Shield', { integrity: 'broken', count: 0 })], entries: [] };
    const repaired = applyGearEffect(ledger, { kind: 'integrity', itemId: 'Shield', before: 'broken', after: 'D8' }, 'repair', 'r');
    expect('ledger' in repaired && repaired.ledger.items[0]).toMatchObject({ integrity: 'D8', count: 1 });
    const renamed = applyGearEffect({ items: [item('Ring · 미조율')], entries: [] }, { kind: 'rename', itemId: 'Ring · 미조율', before: 'Ring · 미조율', after: 'Ring · Rare' }, 'attune', 'a');
    expect('ledger' in renamed && renamed.ledger.items[0].name).toBe('Ring · Rare');
  });
});

describe('gear effects from the ledger', () => {
  it('switches rules on for carried, unbroken gear only', () => {
    const effects = gearEffects([item('Bedroll'), item('Third Eye of Emaricus'), item('Crowbar', { count: 0 })]);
    expect(effects).toMatchObject({ bedroll: true, thirdEye: true, crowbar: false, diary: false });
    expect(defaultGearLocation('Belt Lamp')).toBe('belt');
    expect(defaultGearLocation('Lamp')).toBe('pack');
  });
});

describe('worn magic properties', () => {
  it('reads skill bonuses, Advantage and maximum Sanity from equipped items only', () => {
    const rules = gearCheckRules([
      item('Ring · Rare · 세 Resistance가 모두 희귀도에 따라 +10 오른다 · 최대 Sanity +5', { location: 'equipped' }),
      item('Boots · Uncommon · Stealth Advantage', { location: 'equipped' }),
      item('Gloves · Epic · Stealth +20 · Parry할 때 공격 Skill +10 · 원하는 Skill +20', { location: 'equipped' }),
      item('Weapon Longsword · Uncommon · Initiative +10', { location: 'equipped' }),
      item('Belt · Rare · Endurance가 희귀도에 따라 +10 오른다'),
    ]);
    expect(gearRulesFor(rules, 'Endurance').fixed).toEqual([{ label: 'Ring', value: 10 }]);
    expect(gearRulesFor(rules, 'Stealth')).toEqual({ fixed: [{ label: 'Gloves', value: 20 }], advantage: ['Boots'] });
    expect(gearRulesFor(rules, 'Initiative').fixed).toEqual([{ label: 'Weapon Longsword', value: 10 }]);
    expect(gearRulesFor(rules, 'Parry').fixed).toEqual([{ label: 'Gloves', value: 10 }]);
    expect(rules.sanityMax).toBe(5);
    expect(rules.unassigned).toEqual(['Gloves · 원하는 Skill +20']);
  });
});
