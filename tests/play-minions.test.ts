import { describe, expect, it } from 'vitest';
import { creatureById } from '../src/content/entries/creatures';
import {
  isPlayMinions, minionActionDamage, minionAttack, minionReservedAether, minionStats, nextMinionLabel, npcCheck, SUMMONED_MINIONS,
  type PlayMinion,
} from '../src/lib/play-minions';
import { targetAllocation } from '../src/lib/target-allocation';
import { masteryCatalog } from '../src/content/entries/masteries';

const creature = (id: string) => creatureById.get(id)!;
const skeleton: PlayMinion = { id: 'a', creatureId: 'cr-skeleton', label: 'Skeleton 1', damage: 0, hold: { id: 'm-gravecaller:1', name: 'Raise Skeleton', reserved: 2 } };

describe('PC Minions', () => {
  it('names every summon ability after a Mastery ability and a Minion stat block', () => {
    const abilities = new Set(masteryCatalog.flatMap(({ abilities }) => abilities.map(({ name }) => name)));
    for (const [name, id] of Object.entries(SUMMONED_MINIONS)) {
      expect(abilities.has(name), name).toBe(true);
      expect(creatureById.get(id)?.group, id).toBe('minion');
    }
  });

  it('numbers Minions of the same kind past the ones still in the roster', () => {
    expect(nextMinionLabel([], creature('cr-skeleton'))).toBe('Skeleton 1');
    expect(nextMinionLabel([skeleton], creature('cr-skeleton'))).toBe('Skeleton 2');
    expect(nextMinionLabel([{ ...skeleton, label: 'Skeleton 2' }], creature('cr-skeleton'))).toBe('Skeleton 1');
  });

  it('holds each Minion’s Sustained Aether until it is gone', () => {
    const wight: PlayMinion = { id: 'b', creatureId: 'cr-wight', label: 'Wight 1', damage: 0, hold: { id: 'm-gravecaller:4', name: 'Raise Wight', reserved: 4 } };
    expect(minionReservedAether([skeleton, { ...skeleton, id: 'c', label: 'Skeleton 2' }, wight])).toBe(8);
    expect(minionReservedAether([])).toBe(0);
  });

  it('validates the stored roster', () => {
    expect(isPlayMinions([skeleton])).toBe(true);
    expect(isPlayMinions([skeleton, skeleton])).toBe(false);
    expect(isPlayMinions([{ ...skeleton, creatureId: 'cr-unknown' }])).toBe(false);
    expect(isPlayMinions([{ ...skeleton, damage: -1 }])).toBe(false);
    expect(isPlayMinions([{ ...skeleton, extra: true }])).toBe(false);
  });

  it('gives Necrolord’s +2 Health and +D6 Necrotic to Undead Minions only', () => {
    expect(minionStats(skeleton, creature('cr-skeleton'), 5, false).health).toBe(4);
    expect(minionStats(skeleton, creature('cr-skeleton'), 5, true).health).toBe(6);
    expect(minionStats(skeleton, creature('cr-fire-elemental'), 5, true).health).toBe(12);
    const slash = creature('cr-skeleton').actions[0];
    const [plain] = minionAttack(creature('cr-skeleton'), slash, minionStats(skeleton, creature('cr-skeleton'), 1, false), false);
    expect(plain).toMatchObject({ dice: 'D4', type: 'Slashing' });
    const [undead] = minionAttack(creature('cr-skeleton'), slash, minionStats(skeleton, creature('cr-skeleton'), 1, true), true);
    expect(undead).toMatchObject({ dice: 'D4+D6', types: ['Slashing', 'Necrotic'] });
  });

  it('adapts a dominated creature to the PC’s level but not a summoned Minion', () => {
    const vexator = creature('cr-abyssal-vexator');
    expect(minionStats({ dominated: true }, vexator, 3, false).health).toBe(20);
    expect(minionStats({}, creature('cr-wight'), 9, false).combatSkill).toBe(40);
  });

  it('answers the PC’s check names with the nearest stat', () => {
    const wight = creature('cr-wight');
    expect(npcCheck('Spellward', wight, null)).toEqual({ stat: 'Magic Resistance', value: 60 });
    expect(npcCheck('Dodge', wight, null)).toEqual({ stat: 'Combat Skill', value: 40 });
    expect(npcCheck('Resolve', wight, null)).toEqual({ stat: 'Mind', value: 60 });
    expect(npcCheck('Endurance', wight, null)).toEqual({ stat: 'Endurance', value: 10 });
  });

  it('applies the Minion’s type to action damage (Undead are Restored by Necrotic, p.131)', () => {
    expect(minionActionDamage(creature('cr-skeleton'), 3, 'Necrotic', true)).toMatchObject({ restored: true, amount: 3 });
    expect(minionActionDamage(creature('cr-skeleton'), 3, 'Holy', true)).toMatchObject({ restored: false, amount: 6 });
    expect(minionActionDamage(creature('cr-fire-elemental'), 2, 'Fire', true)).toMatchObject({ restored: true });
  });

  it('spreads enemies over the PC first and names the Minions (p.93 example)', () => {
    const { counts } = targetAllocation(5, 1, 2, [], ['Skeleton 1', 'Skeleton 2']);
    expect(counts.map(({ name, count }) => [name, count])).toEqual([['PC', 2], ['Skeleton 1', 1], ['Skeleton 2', 1]]);
  });
});
