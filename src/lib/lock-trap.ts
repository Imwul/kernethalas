import type { DamageType } from './damage';

export type LockTarget = 'door' | 'container' | 'environment';
export type Detection = '' | 'success' | 'failure';
export type LockOutcome = Exclude<Detection, ''>;
export type TrapMethod = '' | 'disarm' | 'bypass' | 'trigger';

export interface TrapInvestigationProgress {
  kind: number | null;
  method: TrapMethod;
  result: LockOutcome | null;
  avoided: LockOutcome | null;
}

export interface DoorInvestigation {
  detection: Detection;
  touched: boolean;
  trapRoll: number | null;
  lockRoll: number | null;
  trapResolved: boolean;
  trap: TrapInvestigationProgress | null;
  pickFailures: number;
  forceFailures: number;
}

export const EMPTY_DOOR_INVESTIGATION: DoorInvestigation = {
  detection: '', touched: false, trapRoll: null, lockRoll: null, trapResolved: false, trap: null,
  pickFailures: 0, forceFailures: 0,
};

export const LOCK_THRESHOLDS = { door: 12, container: 10 } as const;
export const TRAP_THRESHOLD = 7;

/** Core pp.117–119. Environment here means a place with a known trap. */
export function trapInvestigation(target: LockTarget, detection: Detection, touched: boolean, trapDie: number | null) {
  if (!detection) return 'detect';
  if (target === 'environment') return detection === 'success' ? 'spotted' : 'triggered';
  if (detection === 'failure' && !touched) return 'choose';
  if (trapDie === null) return 'roll';
  if (trapDie < TRAP_THRESHOLD) return 'clear';
  return detection === 'success' ? 'spotted' : 'triggered';
}

export function forceOpeningBonus(previousFailures: number, crowbar: boolean) {
  return 20 * previousFailures + (crowbar ? 10 : 0);
}

export function lockpickDifficulty(previousFailures: number) {
  return Math.min(10 * previousFailures, 30);
}

/**
 * Core p.119: damage each trap deals when its avoidance check fails. Out of combat the dice are added together
 * (p.10) and Armor does not apply (p.80). `when` names a further condition the player settles first.
 */
export const TRAP_DAMAGE: Partial<Record<number, { dice: string; type: DamageType; when?: string }>> = {
  1: { dice: '2D6', type: 'Piercing' },
  2: { dice: '2D6', type: 'Piercing' },
  3: { dice: '2D8', type: 'Bludgeoning', when: '그물이 끊어질 때' },
  4: { dice: '2D4', type: 'Piercing' },
  5: { dice: '3D4', type: 'Piercing' },
  6: { dice: 'D12', type: 'Slashing' },
  7: { dice: '2D4+4', type: 'Poison', when: 'Endurance 판정에 실패했을 때' },
  8: { dice: '2D6', type: 'Fire' },
  10: { dice: '3D4', type: 'Bludgeoning' },
};
/** Trap 3 (net): it breaks after D6 attempts to get free, each one +1 Exhaustion unless someone helps. */
export const NET_TRAP = 3;
