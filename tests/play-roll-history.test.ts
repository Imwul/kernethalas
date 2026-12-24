import { describe, expect, it } from 'vitest';
import { enemyActed, NEW_ROUND, pcReacted, type RoundTurns } from '../src/lib/enemy-turns';
import { getSlot, planRollCorrection, type PlayRollEntry, type PlaySlots } from '../src/lib/play-roll-history';

const TURNS = 'combat/place/enemy-turns';
const scope = (id: string) => `combat/place/target-${id}/`;

/** An enemy's action roll the way the desk commits it: the action, its revision and the turn record. */
function act(slots: PlaySlots, history: PlayRollEntry[], id: string, value: number) {
  const turns = (slots[TURNS] ?? {}) as Record<string, RoundTurns>;
  const revision = `${scope(id)}creature-action-revision`;
  const next = { ...slots, [`${scope(id)}creature-action`]: value, [revision]: Number(slots[revision] ?? 0) + 1,
    [TURNS]: { ...turns, fight: enemyActed(turns.fight ?? NEW_ROUND, id) } };
  const changes = Object.keys(next).filter((slot) => next[slot] !== slots[slot])
    .map((slot) => ({ slot, before: getSlot(slots, slot), after: getSlot(next, slot) }));
  history.push({ id: `${id}-${history.length}`, label: '행동', dice: 'D6', value: String(value), source: 'manual',
    scope: scope(id), stage: 'combat', cleared: [], changes });
  return next;
}
/** Defending is typed into the check itself, so it changes the turn record without a roll entry of its own. */
function defend(slots: PlaySlots, id: string) {
  const turns = slots[TURNS] as Record<string, RoundTurns>;
  const key = `${scope(id)}action-follow-up-${slots[`${scope(id)}creature-action-revision`]}/attack-0/enemy-attack:1`;
  return { ...slots, [TURNS]: { fight: pcReacted(turns.fight, key) } };
}
const turns = (slots: PlaySlots) => (slots[TURNS] as Record<string, RoundTurns>).fight;

describe('correcting an enemy action', () => {
  it('works after the PC defended against it, and gives the Reaction back', () => {
    const history: PlayRollEntry[] = [];
    const slots = defend(act({}, history, 'spider', 1), 'spider');
    const plan = planRollCorrection(slots, history, history[0].id)!;
    expect(plan.conflicts).toEqual([]);
    expect(plan.slots[`${scope('spider')}creature-action`]).toBeUndefined();
    expect(plan.slots[TURNS] === undefined || turns(plan.slots).reactions.length === 0).toBe(true);
  });

  it('leaves the other enemies’ turns as they were', () => {
    const history: PlayRollEntry[] = [];
    let slots: PlaySlots = defend(act({}, history, 'spider', 1), 'spider');
    slots = defend(act(slots, history, 'ant', 3), 'ant');
    const plan = planRollCorrection(slots, history, history[0].id)!;
    expect(plan.conflicts).toEqual([]);
    expect(plan.affected.map(({ id }) => id)).toEqual([history[0].id]);
    expect(plan.slots[`${scope('ant')}creature-action`]).toBe(3);
    expect(turns(plan.slots).acted).toEqual({ spider: 0, ant: 1 });
    expect(turns(plan.slots).reactions).toEqual([`${scope('ant')}action-follow-up-1/attack-0/enemy-attack:1`]);
  });
});
