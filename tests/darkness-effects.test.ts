import { describe, expect, it } from 'vitest';
import { pcDarkness } from '../src/lib/domain-influence';
import { darkenedDamage, pcDamageSplit, pcDamageText } from '../src/lib/pc-damage';
import { followUpSteps } from '../src/lib/exploration-follow-up';
import { pcCheckModifiers } from '../src/lib/play-check-modifiers';

type Character = Parameters<typeof pcCheckModifiers>[0];
const survivor = (rows: number[]) => ({
  character: {}, blinded: false, gear: {}, gearRules: { bonuses: [], advantages: [] },
  mastery: { has: () => false }, madness: { resolve: 0, scavenging: 0 }, darkness: pcDarkness(rows),
}) as unknown as Character;
const total = (character: Character, skill: string, fighting = false) =>
  pcCheckModifiers(character, skill, undefined, 0, fighting).fixed.reduce((sum, { value }) => sum + value, 0);

describe('active Growing Darkness on the PC (Core pp.120–122)', () => {
  it('lowers Spellward by 5 per 21–22 result', () => {
    expect(total(survivor([]), 'Spellward')).toBe(0);
    expect(total(survivor([21]), 'Spellward')).toBe(-5);
    expect(total(survivor([21, 21]), 'Spellward')).toBe(-10);
    expect(total(survivor([21]), 'Endurance')).toBe(0);
  });

  it('makes non-combat Skill checks Demanding once, and leaves combat checks and Resistances alone', () => {
    const dull = survivor([73, 73]);
    for (const skill of ['Acrobatics', 'Athletics', 'Dodge', 'Medicine', 'Perception', 'Reason', 'Scavenge', 'Stealth', 'Thievery']) {
      expect(total(dull, skill), skill).toBe(-10);
    }
    for (const skill of ['Bladed Weapons', 'Parry', 'Initiative', 'Resolve', 'Endurance', 'Spellward']) expect(total(dull, skill), skill).toBe(0);
    expect(total(dull, 'Dodge', true)).toBe(0);
    expect(total(dull, 'Athletics', true)).toBe(-10);
  });

  it('adds 1 to damage that lands, before Toughness and Health split it', () => {
    const pc = { vitals: { toughness: 3 }, darkness: pcDarkness([55]) };
    expect(darkenedDamage(4, pc)).toBe(5);
    expect(darkenedDamage(0, pc)).toBe(0);
    expect(pcDamageText('Slashing 피해 4', pcDamageSplit(4, pc, 0, 'Slashing')))
      .toBe('Slashing 피해 4 · 짙어지는 어둠 +1 → 5 · Toughness −3 · Health −2');
  });

  it('asks for Endurance after a Sanity loss only while 61–62 is active', () => {
    expect(pcDarkness([61]).sanityStrain).toBe(true);
    expect(pcDarkness([55]).sanityStrain).toBe(false);
  });

  it('no longer asks to write Spellward −5 on the sheet, since the check applies it', () => {
    expect(followUpSteps('darkness', 21)).toBeUndefined();
  });
});
