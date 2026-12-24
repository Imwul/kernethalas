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
    expect(potionAging('Heal 물약 · 숙성')).toBe('aged');
    expect(potionAging('Heal 물약 · 효력 약화')).toBe('weak');
    expect(potionAging('Heal 물약 · 효력 상실')).toBe('inert');
    // Names saved by earlier versions still read.
    expect(potionAging('Heal 물약 (노화 19)')).toBe('aged');
    expect(potionAging('Heal 물약 · 기본 효과 D6+2 Wounds 즉시 회복 · 노화 숙성 — 지속 시간이 50% 늘고 효과가 2배가 된다')).toBe('aged');
    expect(itemUses(item('Heal 물약 (노화 8)'))[0].outcome({ main: 5 }, {}).lines).toEqual(['Wounds +3 (Heal 물약 · 효력 약화)']);
    const aged = only('Heal 물약 · 숙성');
    expect(aged.dice?.[0].dice).toBe('D6+2');
    expect(aged.summary).toBe('마시면 Wounds를 즉시 D6+2 회복한다 · 숙성 · 효과 2배, 지속 시간 1.5배');
    expect(aged.outcome({ main: 5 }, {}).lines).toEqual(['Wounds +10 (Heal 물약 · 숙성)']);
    expect(only('Aether 물약').outcome({}, {}).lines).toEqual(['Aether +5 (Aether 물약)']);
  });

  it('spoiled potions poison or explode instead', () => {
    const poison = only('Rest 물약 · 변질');
    expect(poison.check?.skill).toBe('Endurance');
    expect(poison.outcome({}, { passed: false }).addCondition).toEqual({ id: 'poisoned', level: 1 });
    const boom = only('Heal 물약 · 불안정');
    expect(boom.outcome({ main: 6 }, {}).damage).toEqual({ amount: 6, type: 'Force' });
  });

  it('timed potions last places and perfect aging keeps them for good', () => {
    const strength = only('Strength 물약').outcome({ main: 4 }, {});
    expect(strength.timed).toMatchObject({ places: 4, bonuses: [{ skill: 'Endurance', value: 10 }, { skill: 'Athletics', value: 10 }] });
    expect(only('Strength 물약 · 완전 강화').outcome({ main: 4 }, {}).timed?.places).toBeUndefined();
    expect(only('Strength 물약 · 숙성').outcome({ main: 4 }, {}).timed).toMatchObject({ places: 6, bonuses: [{ skill: 'Endurance', value: 20 }, { skill: 'Athletics', value: 20 }] });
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
    expect(only('자수정 반지').outcome({ main: 13 }, {}).lines).toEqual(['임시 Toughness +13 (자수정 반지)']);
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
    expect(heal.outcome({ main: 7 }, {}).lines).toEqual(['Wounds +7 (Ring)']);
    expect(heal.outcome({ main: 7 }, { half: true }).lines).toEqual(['Wounds +4 (Ring · Exhaustion으로 7의 절반)']);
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
