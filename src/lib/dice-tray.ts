import { createContext, useContext, useSyncExternalStore } from 'react';

/**
 * On the play desk every die is typed in one place, the tray at the bottom. A card only shows a slot for each of its dice
 * (components/ui/DiceSlot): which die, whether it is the one the tray is waiting for, and the result.
 * Tools on other pages, and the ledgers in the side drawer, have no tray and keep their own fields.
 */
export const DiceTray = createContext(false);

export function useDiceTray() {
  return useContext(DiceTray);
}

/** Asks the tray to take this field next, whether it is still waiting or already has a result to correct. */
export const PICK_DIE_EVENT = 'kn-pick-die';

export function pickDie(field: string) {
  document.dispatchEvent(new CustomEvent<string>(PICK_DIE_EVENT, { detail: field }));
}

let target: string | null = null;
const listeners = new Set<() => void>();

/** Called by the tray: the field its box writes to. */
export function setTrayTarget(field: string | null) {
  if (field === target) return;
  target = field;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useIsTrayTarget(field: string) {
  return useSyncExternalStore(subscribe, () => target === field, () => false);
}

/** What the tray shows now (a roll or a step), so the "이럴 땐?" questions can put the matching ones first. */
let shown = '';
const shownListeners = new Set<() => void>();

export function setTrayShown(label: string, kind: 'roll' | 'step' | '' = 'roll') {
  const next = label ? `${kind}\u0000${label}` : '';
  if (next === shown) return;
  shown = next;
  shownListeners.forEach((listener) => listener());
}

/** The label the tray shows, and whether it is a roll or a step. */
export function useTrayShown() {
  const value = useSyncExternalStore((listener) => {
    shownListeners.add(listener);
    return () => { shownListeners.delete(listener); };
  }, () => shown, () => '');
  const [kind, label = ''] = value.split('\u0000');
  return { label, step: kind === 'step' };
}
