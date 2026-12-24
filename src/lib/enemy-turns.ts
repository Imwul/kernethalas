import { createContext } from 'react';

/**
 * Whose turn comes next (Core pp.75–76, 132–133): every enemy takes its own turn each round, Ruthlessness (X) adds X more,
 * and the PC takes one. The state only follows what was rolled, so the tray can point at the next die; nothing here
 * has to be confirmed by hand.
 */
export type RoundTurns = {
  /** Actions each enemy has rolled this round, by target id. */
  acted: Record<string, number>;
  /** The PC's attack has been resolved this round. */
  pcDone: boolean;
  /** The side that opened this round. */
  first?: 'pc' | 'enemy';
  /** Attack checks the PC has defended with a Reaction this round (each after the first takes −20). */
  reactions: string[];
};
export const NEW_ROUND: RoundTurns = { acted: {}, pcDone: false, reactions: [] };

export type TurnEnemy = { id: string; label: string; turns: number };

export const enemyTurnsPerRound = (traits: readonly string[]) =>
  1 + Number(traits.map((trait) => /^Ruthlessness \((\d+)\)$/i.exec(trait)?.[1]).find(Boolean) ?? 0);

export const enemyActed = (state: RoundTurns, id: string): RoundTurns => ({ ...state,
  first: state.first ?? 'enemy', acted: { ...state.acted, [id]: (state.acted[id] ?? 0) + 1 } });
export const enemyActionCleared = (state: RoundTurns, id: string): RoundTurns => ({ ...state,
  acted: { ...state.acted, [id]: Math.max(0, (state.acted[id] ?? 0) - 1) } });
export const pcActed = (state: RoundTurns): RoundTurns => state.pcDone ? state : { ...state, pcDone: true, first: state.first ?? 'pc' };
export const pcReacted = (state: RoundTurns, key: string): RoundTurns =>
  state.reactions.includes(key) ? state : { ...state, reactions: [...state.reactions, key] };

export type NextTurn = { side: 'pc' | 'enemy'; enemy?: TurnEnemy; newRound: boolean };

/** `current` is the enemy on screen: it finishes its own turns before the next enemy starts. */
export function nextTurn(state: RoundTurns, enemies: readonly TurnEnemy[], current: string): NextTurn {
  const waiting = enemies.filter(({ id, turns }) => (state.acted[id] ?? 0) < turns);
  const own = enemies.find(({ id }) => id === current);
  if (waiting.length) return { side: 'enemy', enemy: waiting.find(({ id }) => id === current) ?? waiting[0], newRound: false };
  if (!state.pcDone) return { side: 'pc', newRound: false };
  return state.first === 'pc' ? { side: 'pc', newRound: true } : { side: 'enemy', enemy: own ?? enemies[0], newRound: true };
}

export type EnemyTurns = {
  state: RoundTurns;
  enemies: readonly TurnEnemy[];
  /** The enemy this card shows. */
  current: string;
  update: (change: (state: RoundTurns) => RoundTurns) => void;
  /** Opens another enemy's card on a fresh action roll. */
  open: (id: string) => void;
};
export const EnemyTurnsContext = createContext<EnemyTurns | null>(null);
