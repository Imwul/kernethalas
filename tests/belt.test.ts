import { describe, expect, it } from 'vitest';
import { beltHit, beltHitChange, beltSlots, paperBeltHit, wearsBelt } from '../src/lib/belt';
import { applyGearEffect, type GearItem, type GearLedger } from '../src/lib/play-inventory';
import { gearCheckRules } from '../src/lib/play-gear-effects';

const item = (id: string, name: string, count: number, location: GearItem['location'] = 'belt'): GearItem =>
  ({ id, name, count, location, weight: 'light' });

describe('Belt Checks (Core p.212)', () => {
  const potionInPack = item('p0', 'Healing Potion', 3, 'pack');
  const items = [item('b0', 'Belt', 1, 'equipped'), potionInPack, item('p1', 'Healing Potion', 2), item('a1', 'Antidote', 1), item('e0', 'Empty Vial', 0)];

  it('fills one slot per item on the Belt, in ledger order, skipping used-up rows', () => {
    expect(beltSlots(items).map(({ name }) => name)).toEqual(['Healing Potion', 'Healing Potion', 'Antidote']);
  });

  it('knows a Belt from the Belt item or from anything carried in its slots', () => {
    expect(wearsBelt(items)).toBe(true);
    expect(wearsBelt([item('b', 'Belt · Rare · Endurance +10', 1, 'equipped')])).toBe(true);
    expect(wearsBelt([item('l', 'Belt Lamp', 1, 'pack')])).toBe(false);
    expect(wearsBelt([potionInPack])).toBe(false);
    expect(wearsBelt([item('p', 'Healing Potion', 1)])).toBe(true);
  });

  it('breaks the item in the rolled slot and leaves an empty slot alone', () => {
    const third = beltHit(items, 3);
    expect(third).toEqual({ slot: 3, item: { id: 'a1', name: 'Antidote', weight: 'light' }, immune: false,
      slots: ['Healing Potion', 'Healing Potion', 'Antidote'] });
    expect(beltHitChange(third).text).toBe('Antidote −1 (벨트 판정 D4 3 · 3번 칸 파괴)');
    expect(beltHitChange(beltHit(items, 4))).toEqual({ text: '' });
    expect(beltHitChange(beltHit(items, 1, true))).toEqual({ text: '' });
    expect(beltHitChange(paperBeltHit(2)).text).toBe('벨트 판정 D4 2 · 종이 시트 벨트 2번 칸 아이템 파괴');
  });

  it('takes the potion from the Belt, not the one of the same name in the pack', () => {
    const { text, gear } = beltHitChange(beltHit(items, 2));
    if (!gear) throw new Error('expected a broken item');
    const ledger: GearLedger = { items, entries: [] };
    const applied = applyGearEffect(ledger, gear, text, 'room/belt');
    if (!('ledger' in applied)) throw new Error(applied.error);
    expect(applied.ledger.items.find(({ id }) => id === 'p1')?.count).toBe(1);
    expect(applied.ledger.items.find(({ id }) => id === 'p0')?.count).toBe(3);
  });

  it('reads the Belt property that protects its slots', () => {
    const worn = item('b1', 'Belt · Rare · 벨트 칸의 아이템이 벨트 판정 피해에 면역.', 1, 'equipped');
    expect(gearCheckRules([worn]).situational.beltImmune).toBe(true);
    expect(gearCheckRules([{ ...worn, location: 'pack' }]).situational.beltImmune).toBe(false);
  });
});
