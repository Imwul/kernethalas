import { createContext, useContext } from 'react';
import { usePlayDraft, usePlayDraftState, usePlayRoll } from './play-draft';
import { playAction } from './play-roll-history';

/**
 * The enemy's Health on the play desk, kept as the damage each exchange put on it (keyed by the exchange's draft
 * scope), so correcting a die corrects the total and undoing a roll takes its damage back. Optional: a player who keeps
 * the enemy's Health on paper can leave it. At 0 the enemy counts as defeated, and the fight can end from the tray.
 */
export const ENEMY_TAKEN_SLOT = 'enemy-taken';

export interface EnemyHealth {
  name: string;
  max: number;
  left: number;
  /** Damage (negative: healing) each exchange put on the enemy. */
  taken: Readonly<Record<string, number>>;
  apply: (key: string, amount: number) => void;
}

export const EnemyHealthContext = createContext<EnemyHealth | null>(null);

export function useEnemyHealth() {
  return useContext(EnemyHealthContext);
}

export function enemyHealthLeft(max: number, taken: Readonly<Record<string, number>>) {
  const total = Object.values(taken).reduce((sum, amount) => sum + amount, 0);
  return Math.max(0, Math.min(max, max - total));
}

/** Read in the target's own draft scope (the combat card and the enemy panel share it). */
export function useEnemyHealthState(name: string, max: number | null, onDefeated?: () => void): EnemyHealth | null {
  const draft = usePlayDraft();
  const commit = usePlayRoll();
  const [taken, setTaken] = usePlayDraftState<Record<string, number>>(ENEMY_TAKEN_SLOT, {});
  if (!draft || max === null || max <= 0) return null;
  return {
    name, max, taken, left: enemyHealthLeft(max, taken),
    apply(key, amount) {
      const next = { ...taken, [key]: amount };
      commit(() => {
        setTaken(next);
        if (enemyHealthLeft(max, next) === 0) onDefeated?.();
      }, playAction(amount >= 0 ? `${name} Health −${amount}` : `${name} Health +${-amount}`));
    },
  };
}

export function useEnemyHealthLeft(max: number | null) {
  const [taken] = usePlayDraftState<Record<string, number>>(ENEMY_TAKEN_SLOT, {});
  return max === null || !Object.keys(taken).length ? null : enemyHealthLeft(max, taken);
}
