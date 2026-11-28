import { describe, expect, it } from 'vitest';
import { journalPropertyText, journalRarity, journalRow, potionGearName, potionJournalLine, propertyCount } from '../src/lib/loot-journal';

describe('loot journal summaries', () => {
  it('shows the potion effect and an aging modifier together, except when aging replaces the effect', () => {
    const heal = journalRow('t-potions', 7)!;
    expect(potionJournalLine(heal, journalRow('t-potion-aging', 12)!, false)).toBe('Heal 물약 · 마시면 Health를 즉시 D6+2 회복한다');
    expect(potionJournalLine(heal, journalRow('t-potion-aging', 9)!, false)).toContain('효력 약화 · 효력이 일부 빠졌다');
    expect(potionJournalLine(heal, journalRow('t-potion-aging', 2)!, true)).toMatch(/^Heal 물약 \(마심\) · 변질 · 독으로 변했다/);
    expect(potionJournalLine(heal, journalRow('t-potion-aging', 6)!, false)).not.toContain('Health를 즉시');
    expect(potionGearName(heal, journalRow('t-potion-aging', 19)!)).toBe('Heal 물약 · 숙성');
    expect(potionGearName(heal, journalRow('t-potion-aging', 12)!)).toBe('Heal 물약');
  });

  it('takes the property count from rarity and selects the corresponding formula without changing other text', () => {
    const uncommon = journalRarity(journalRow('t-item-rarity', 5))!;
    const rare = journalRarity(journalRow('t-item-rarity', 6))!;
    const epic = journalRarity(journalRow('t-item-rarity', 10))!;
    expect([uncommon, rare, epic].map(propertyCount)).toEqual([1, 2, 3]);
    expect(journalPropertyText(journalRow('t-props-armor', 16)!, rare)).toContain('D10+3 Wounds');
    expect(journalPropertyText(journalRow('t-props-weapon', 9)!, epic)).toContain('+3D6');
    expect(journalPropertyText(journalRow('t-props-weapon', 8)!, rare, { subject: 'Undead' })).toContain('추가 피해 +2 (Undead)');
    expect(journalPropertyText(journalRow('t-props-boots', 19)!, uncommon)).toContain('Unarmed/Fist');
    expect(journalPropertyText(journalRow('t-props-gloves', 20)!, uncommon, { fixedD10: 7 })).toBe('최대 Toughness +7');
  });
});
