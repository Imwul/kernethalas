import { describe, expect, test } from 'vitest';
import { creatures } from '../src/content/entries/creatures';
import { wearsShield } from '../src/lib/armor';
import { magicGear } from '../src/lib/camp-gear';
import { startingGearToLedger } from '../src/lib/character-creation';
import { fieldedCreature, pcDarkness, withPack } from '../src/lib/domain-influence';
import { enemyActed, enemyTurnsPerRound, NEW_ROUND, nextTurn, pcActed, pcReacted, type RoundTurns } from '../src/lib/enemy-turns';
import { followUpSteps, type FollowAnswers } from '../src/lib/exploration-follow-up';
import { masteryRules } from '../src/lib/mastery-rules';
import { scavengeAllowance } from '../src/lib/paper-map';
import { pcAttackPool } from '../src/lib/pc-attack';
import { pcCheckModifiers } from '../src/lib/play-check-modifiers';
import type { usePlayCharacter } from '../src/lib/play-character';
import { gearCheckRules } from '../src/lib/play-gear-effects';
import { undoStartingGear, type GearItem } from '../src/lib/play-inventory';
import { carriedWeapons } from '../src/lib/play-weapons';

const visible = (kind: 'event' | 'darkness', row: number, answers: FollowAnswers) =>
  followUpSteps(kind, row)!.filter((step) => !step.when || step.when(answers));
const lines = (kind: 'event' | 'darkness', row: number, answers: FollowAnswers) => visible(kind, row, answers)
  .flatMap((step) => step.kind === 'paper' ? [typeof step.text === 'function' ? step.text(answers) : step.text] : []);
const checks = (kind: 'event' | 'darkness', row: number, answers: FollowAnswers) =>
  visible(kind, row, answers).flatMap((step) => step.kind === 'check' ? [step.skill] : []);
const item = (name: string, extra: Partial<GearItem> = {}): GearItem => ({ id: name, name, count: 1, location: 'equipped', weight: 'normal', ...extra });

describe('Sanity losses call for Resolve first (Core p.92)', () => {
  test.each([
    [46, { take: 'no' }, 'ignored'], [46, { take: 'yes', check: 'failure' }, 'failed'], [51, { response: 'defile' }, 'defile'],
    [54, { check: 'failure' }, 'sanity'], [60, { check: 'failure' }, 'sanity'], [77, { check: 'failure' }, 'sanity'], [87, { check: 'failure' }, 'sanity'],
  ] as [number, FollowAnswers, string][])('event %i loses Sanity only when Resolve fails', (row, answers, id) => {
    expect(checks('event', row, answers)).toContain('Resolve');
    expect(lines('event', row, answers)).not.toContain('Sanity −1');
    expect(lines('event', row, { ...answers, [`${id}-resolve`]: 'success' })).not.toContain('Sanity −1');
    expect(lines('event', row, { ...answers, [`${id}-resolve`]: 'failure' })).toContain('Sanity −1');
  });

  test('the losses the book exempts stay automatic', () => {
    expect(checks('event', 47, { take: 'yes', check: 'failure' })).toEqual(['Reason']);
    expect(checks('darkness', 7, { take: 'yes' })).toEqual([]);
    expect(lines('darkness', 7, { take: 'yes' })).toEqual(['Sanity −1']);
  });

  test('Growing Darkness 33 takes the Health at once and the Sanity after one Resolve', () => {
    expect(lines('darkness', 33, { count: 3 })).toEqual(['Health −3']);
    expect(lines('darkness', 33, { count: 3, 'sanity-resolve': 'failure' })).toEqual(['Health −3', 'Sanity −3']);
    expect(checks('darkness', 33, { count: 0 })).toEqual([]);
  });

  test('the curse of event 70 costs nothing in its own room', () => {
    expect(lines('event', 70, { check: 'failure' }).join()).not.toMatch(/Sanity\s*[−-]\s*\d/);
  });
});

describe('the round decides whose turn is next (Core pp.75–76, 132–133)', () => {
  const enemies = [{ id: 'a', label: 'A', turns: 2 }, { id: 'b', label: 'B', turns: 1 }];
  const run = (state: RoundTurns, ...steps: string[]) => steps.reduce((now, step) => step === 'pc' ? pcActed(now) : enemyActed(now, step), state);
  test('Ruthlessness adds turns', () => {
    expect(enemyTurnsPerRound(['Ruthlessness (2)', 'Swift'])).toBe(3);
    expect(enemyTurnsPerRound(['Swift'])).toBe(1);
  });
  test('every enemy finishes its turns before the PC, and the round starts over with whoever began it', () => {
    expect(nextTurn(run(NEW_ROUND, 'a'), enemies, 'a')).toMatchObject({ side: 'enemy', enemy: { id: 'a' }, newRound: false });
    expect(nextTurn(run(NEW_ROUND, 'a', 'a'), enemies, 'a')).toMatchObject({ side: 'enemy', enemy: { id: 'b' }, newRound: false });
    expect(nextTurn(run(NEW_ROUND, 'a', 'a', 'b'), enemies, 'b')).toEqual({ side: 'pc', newRound: false });
    expect(nextTurn(run(NEW_ROUND, 'a', 'a', 'b', 'pc'), enemies, 'b')).toMatchObject({ side: 'enemy', newRound: true });
    expect(nextTurn(run(NEW_ROUND, 'pc'), enemies, 'b')).toMatchObject({ side: 'enemy', enemy: { id: 'b' }, newRound: false });
    expect(nextTurn(run(NEW_ROUND, 'pc', 'b', 'a', 'a'), enemies, 'a')).toEqual({ side: 'pc', newRound: true });
  });
  test('one defense counts as one Reaction', () => {
    expect(pcReacted(pcReacted(NEW_ROUND, 'x'), 'x').reactions).toEqual(['x']);
  });
});

describe('traits that change the numbers', () => {
  const byType = (type: string) => creatures.find(({ types, group }) => types.includes(type) && group === 'creature')!;
  test.each([[1, 'Animal'], [13, 'Elemental'], [23, 'Astral'], [35, 'Plant'], [51, 'Demon'], [59, 'Undead'], [65, 'Humanoid'], [77, 'Construct']] as const)(
    'Growing Darkness %i gives %s creatures +10 Combat Skill', (row, type) => {
      const creature = byType(type);
      expect(Number(fieldedCreature(creature, { influences: [], darkness: [row] }, 1).combatSkill)).toBe(Number(creature.combatSkill) + 10);
    });
  test('Pack adds 5 for each other one standing', () => {
    const rats = creatures.find(({ traits }) => traits.includes('Pack'))!;
    expect(Number(withPack(rats, 2).combatSkill)).toBe(Number(rats.combatSkill) + 10);
    expect(withPack(byType('Plant'), 2)).toBe(byType('Plant'));
  });
  test('Versatile needs both hands and Defensive needs a shield (p.207)', () => {
    const [sword] = carriedWeapons([item('Longsword')]);
    const pool = (bothHands: boolean, dualWield = false) => pcAttackPool({ weapon: sword, unarmed: false, rules: masteryRules({}), sustained: [], dualWield, strengthIcon: false, bothHands });
    expect(pool(false)?.dice).toBe('D6');
    expect(pool(true)?.dice).toBe('D6+1');
    expect(pool(true, true)?.dice).toBe('D6+1'); // the second weapon's +1 only
    expect(carriedWeapons([item('Shortsword')])[0].defensive).toBe(true);
    expect(wearsShield([item('Full Shield')])).toBe(true);
    expect(wearsShield([item('Full Shield', { location: 'pack' })])).toBe(false);
  });
});

describe('light, searches and the dead', () => {
  test('Blinded hampers Skills other than Reason, and Resistances are not Skills (pp.20, 88)', () => {
    const pc = { blinded: true, character: {}, gear: {}, gearRules: gearCheckRules([]), mastery: masteryRules({}), madness: { resolve: 0, scavenging: 0 }, darkness: pcDarkness([]) } as unknown as ReturnType<typeof usePlayCharacter>;
    for (const skill of ['Dodge', 'Perception', 'Bladed Weapons', 'Scavenge']) expect(pcCheckModifiers(pc, skill).edge).toBe('disadvantage');
    for (const skill of ['Reason', 'Resolve', 'Endurance', 'Spellward']) expect(pcCheckModifiers(pc, skill).edge).toBe('none');
  });
  test('a room is scavenged once, twice after event 40 and three times after event 55', () => {
    expect([undefined, 40, 55, 60].map(scavengeAllowance)).toEqual([1, 2, 3, 1]);
  });
  test('magic items are told apart from plain gear', () => {
    expect(magicGear([item('Ring · 미조율'), item('Boots · Rare · +10 Dodge'), item('Longsword'), item('Ring · Rare', { count: 0 })]).map(({ name }) => name))
      .toEqual(['Ring · 미조율', 'Boots · Rare · +10 Dodge']);
  });
  test('a new survivor starts with the kit only, and undoing brings the old gear back', () => {
    const old = [item('Plate', { integrity: 'D6' }), item('Torch', { count: 4 })];
    const kit = [{ name: 'Torch', count: 1, location: 'pack', weight: 'light' }] as Parameters<typeof startingGearToLedger>[1];
    const made = startingGearToLedger({ items: old, entries: [] }, kit, 'creation:x', true);
    expect('ledger' in made && made.ledger.items.map(({ name, count }) => [name, count])).toEqual([['Torch', 1]]);
    const undone = 'ledger' in made ? undoStartingGear(made.ledger, 'creation:x') : made;
    expect('ledger' in undone && undone.ledger.entries).toEqual([]);
    expect('ledger' in undone && [...undone.ledger.items].sort((a, b) => a.name.localeCompare(b.name))).toEqual(old);
  });
});
