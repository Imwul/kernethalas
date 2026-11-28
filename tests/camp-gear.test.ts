import { describe, expect, it } from 'vitest';
import { attunedName, baseIntegrity, repairTargets, repairableGear, unattunedMagicItems } from '../src/lib/camp-gear';
import { defaultGearLocation, gearEffects } from '../src/lib/play-gear-effects';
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
