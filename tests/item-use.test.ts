import { describe, expect, it } from 'vitest';
import { activeItemEffects, itemEffectLines, itemUses, potionAging } from '../src/lib/item-use';
import type { GearItem } from '../src/lib/play-inventory';

const item = (name: string, extra: Partial<GearItem> = {}): GearItem => ({ id: name, name, count: 1, location: 'pack', weight: 'light', ...extra });
const only = (name: string, extra?: Partial<GearItem>) => {
  const uses = itemUses(item(name, extra));
  expect(uses).toHaveLength(1);
  return uses[0];
};

describe('potions', () => {
  it('reads the aging and scales the effect', () => {
    expect(potionAging('Heal 물약 · 기본 효과 D6+2 Wounds 즉시 회복 · 노화 숙성 — 지속 시간이 50% 늘고 효과가 2배가 된다')).toBe('aged');
    expect(potionAging('Heal 물약 · 노화 효력 일부 상실 — 지속 시간이 절반으로 줄고 효과 절반만 난다')).toBe('weak');
    expect(potionAging('Heal 물약 · 노화 효력 상실 — 마셔도 효과가 없다')).toBe('inert');
    const aged = only('Heal 물약 · 노화 숙성 — 효과 2배');
    expect(aged.dice?.[0].dice).toBe('D6+2');
    expect(aged.outcome({ main: 5 }, {}).lines).toEqual(['Health +10 (Heal 물약)']);
    expect(only('Heal 물약 · 노화 효력 일부 상실 — 절반').outcome({ main: 5 }, {}).lines).toEqual(['Health +2 (Heal 물약)']);
    expect(only('Aether 물약').outcome({}, {}).lines).toEqual(['Aether +5 (Aether 물약)']);
  });

  it('spoiled potions poison or explode instead', () => {
    const poison = only('Rest 물약 · 노화 독으로 변함 — Endurance 실패 시 Poisoned (1)');
    expect(poison.check?.skill).toBe('Endurance');
    expect(poison.outcome({}, { passed: false }).addCondition).toEqual({ id: 'poisoned', level: 1 });
    const boom = only('Heal 물약 · 노화 불안정 — 여는 순간 폭발');
    expect(boom.outcome({ main: 6 }, {}).damage).toEqual({ amount: 6, type: 'Force' });
  });

  it('timed potions last places and perfect aging keeps them for good', () => {
    const strength = only('Strength 물약').outcome({ main: 4 }, {});
    expect(strength.timed).toMatchObject({ places: 4, bonuses: [{ skill: 'Endurance', value: 10 }, { skill: 'Athletics', value: 10 }] });
    expect(only('Strength 물약 · 노화 완전 강화 — 효과가 영구히 유지된다').outcome({ main: 4 }, {}).timed?.places).toBeUndefined();
    expect(only('Antidote 물약').outcome({}, {}).removeConditions).toEqual(['poisoned']);
  });
});

describe('relics, fragments and magic item abilities', () => {
  it('raises maximums and skills permanently', () => {
    expect(only('Draught of Vitality').outcome({ main: 3 }, {}).maxRaise).toEqual({ health: 3 });
    expect(only('Vial of Potency — Spellward').outcome({}, {}).skills).toEqual({ Spellward: 5 });
    expect(only('Gloomheart Seed').outcome({}, {}).abilityPoints).toBe(1);
    expect(only('Heart Fragment of Amal-Tul').outcome({ main: 4 }, {}).lines).toEqual(['XP +200 (Heart Fragment of Amal-Tul)', 'Sanity −4 (Heart Fragment of Amal-Tul)']);
  });

  it('fragments give temporary pools and lasting effects', () => {
    expect(only('자수정 반지').outcome({ main: 13 }, {}).temp).toEqual({ toughness: 13 });
    expect(only('검은 액체').outcome({}, {}).timed).toMatchObject({ places: 4, sanityImmune: true });
    const bandage = only('저주 붕대').outcome({ main: 2 }, {}).timed!;
    const effect = { ...bandage, id: 'b', name: '저주 붕대', startPlace: 5 };
    expect(itemEffectLines([effect], 5)).toEqual([]);
    expect(itemEffectLines([effect], 6)[0].text).toBe('Toughness +2 (저주 붕대)');
    expect(itemEffectLines([effect], 8)[0].text).toBe('Health −1 (저주 붕대)');
    expect(activeItemEffects([{ ...effect, untilPlace: 6 }], 7)).toEqual([]);
  });

  it('turns worn once-per-rest properties into uses with their dice', () => {
    const [heal] = itemUses(item('Ring · Rare · 휴식당 1회 D10 Wounds 회복', { location: 'equipped' }));
    expect(heal).toMatchObject({ per: 'rest', consumes: false });
    expect(heal.outcome({ main: 7 }, {}).lines).toEqual(['Health +7 (Ring)']);
    expect(itemUses(item('Ring · Rare · 휴식당 1회 D10 Wounds 회복'))).toEqual([]);
    expect(only('Band of Knowledge').outcome({}, { skill: 'Stealth' }).timed).toMatchObject({ untilCamp: true, bonuses: [{ skill: 'Stealth', value: 50 }] });
  });
});

describe('magic and relic weapons', async () => {
  const { carriedWeapons } = await import('../src/lib/play-weapons');
  it('reads the base weapon and its properties', () => {
    const weapons = carriedWeapons([
      item('Weapon Longsword · Rare · 무기와 같은 유형 피해 +1 · 이 무기 Speed +10', { weight: 'normal' }),
      item('Gloves · Uncommon · 무기 공격 피해 +1', { location: 'equipped' }),
      item('Wyrmfang', { weight: 'normal' }),
      item('Longsword', { weight: 'normal' }),
    ]);
    const magic = weapons.find(({ name }) => name === 'Weapon Longsword')!;
    const plain = weapons.find(({ name }) => name === 'Longsword')!;
    expect(magic.damageBonus).toBe(plain.damageBonus + 1);
    expect(magic.speed).toBe(plain.speed + 10);
    expect(plain.damageNotes).toContain('장갑 +1');
    expect(weapons.find(({ name }) => name === 'Wyrmfang')?.damageNotes).toContain('피해 풀 +D6 Lightning');
  });
});
