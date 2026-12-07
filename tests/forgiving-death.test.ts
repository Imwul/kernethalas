import { describe, expect, it } from 'vitest';
import { masteryCatalog } from '../src/content/entries/masteries';
import {
  forgivingColumns, forgivingLossCount, forgivingLossTotal, forgivingLostNames, forgivingRecord, toggleForgivingLoss,
} from '../src/lib/forgiving-death';
import { abilityPoints, isPlayCharacter, type PlayCharacter } from '../src/lib/play-character';
import { sanityChange, vitalChange } from '../src/lib/character-progress';

const [first, second, third] = masteryCatalog;
const ability = (id: string, tier: number) => masteryCatalog.find((mastery) => mastery.id === id)!.abilities[tier - 1].name;

describe('Forgiving Death (Core p.87, optional)', () => {
  const character: PlayCharacter = {
    level: 5, masteries: [{ id: first.id, tier: 3 }, { id: second.id, tier: 1 }], amulet: { id: third.id, tier: 2 }, madness: [3, 1],
  };

  it('offers only abilities above Tier 1, highest first, Amulet included', () => {
    const columns = forgivingColumns(character);
    expect(columns.map(({ id, amulet }) => [id, amulet])).toEqual([[first.id, false], [third.id, true]]);
    expect(columns[0].abilities).toEqual([{ tier: 3, name: ability(first.id, 3) }, { tier: 2, name: ability(first.id, 2) }]);
    expect(forgivingLossCount(character)).toBe(2);
    // Every Mastery at Tier 1 keeps its one ability, so nothing is lost.
    expect(forgivingLossCount({ masteries: [{ id: first.id, tier: 1 }] })).toBe(0);
    expect(forgivingLossCount({ masteries: [{ id: first.id, tier: 2 }] })).toBe(1);
  });

  it('gives up an ability with every higher Tier, and keeps it with every lower one', () => {
    const [column] = forgivingColumns(character);
    const lower = toggleForgivingLoss({}, column, 2);
    expect(lower).toEqual({ [first.id]: 2 });
    expect(toggleForgivingLoss(lower, column, 2)).toEqual({ [first.id]: 1 });
    expect(toggleForgivingLoss({ [first.id]: 1 }, column, 3)).toEqual({});
    expect(forgivingLossTotal({ [first.id]: 1, [third.id]: 1 })).toBe(2);
  });

  it('lowers the Tiers, forfeits their Ability Points and lifts a Madness death', () => {
    const losses = { [first.id]: 1, [third.id]: 1 };
    expect(forgivingLostNames(character, losses)).toEqual([ability(first.id, 3), ability(third.id, 2)]);
    const patch = forgivingRecord(character, losses);
    expect(patch).toEqual({
      masteries: [{ id: first.id, tier: 2 }, { id: second.id, tier: 1 }], amulet: { id: third.id, tier: 1 }, forfeitedPoints: 2, madness: [3],
    });
    const after = { ...character, ...patch };
    expect(isPlayCharacter(after)).toBe(true);
    // The two points stay spent: the survivor cannot buy the abilities back.
    expect(abilityPoints(character).left).toBe(0);
    expect(abilityPoints(after).left).toBe(0);
  });

  it('writes a sheet line the desk does not read as a second Sanity or Health change', () => {
    const line = '관대한 죽음 (선택 규칙) · Sanity 9까지 회복 (2D6 7) · Health 5까지 회복 (2D6 5) · Toughness 전부 회복 (6)';
    expect(sanityChange(line)).toBe(0);
    expect(vitalChange(line, 'health')).toBe(0);
    expect(vitalChange(line, 'toughness')).toBe(0);
  });
});
