import { usePlayDraft } from './play-draft';
import { activeItemEffects, isTimedItemEffect, ITEM_EFFECTS_SLOT, type TimedItemEffect } from './item-use';
import type { PlaySlots } from './play-roll-history';

const NONE: TimedItemEffect[] = [];

export function readItemEffects(slots: PlaySlots): TimedItemEffect[] {
  const stored = slots[ITEM_EFFECTS_SLOT];
  return Array.isArray(stored) ? stored.filter(isTimedItemEffect) : NONE;
}

export const placeNumber = (slots: PlaySlots) => Number(slots.roomNumber) || 1;

/** Lasting item effects: still-running ones for this place, and ways to add, change or end them. */
export function useItemEffects() {
  const draft = usePlayDraft();
  const all = draft ? readItemEffects(draft.slots) : NONE;
  const place = draft ? placeNumber(draft.slots) : 1;
  const write = (change: (previous: TimedItemEffect[]) => TimedItemEffect[]) =>
    draft?.write(draft.generation, ITEM_EFFECTS_SLOT, (previous: unknown) =>
      change(Array.isArray(previous) ? previous.filter(isTimedItemEffect) : []), NONE);
  return {
    place,
    active: activeItemEffects(all, place),
    add: (effect: TimedItemEffect) => write((previous) => [...previous, effect].slice(-100)),
    remove: (id: string) => write((previous) => previous.filter((effect) => effect.id !== id)),
    patch: (id: string, patch: Partial<TimedItemEffect>) => write((previous) =>
      previous.map((effect) => effect.id === id ? { ...effect, ...patch } : effect)),
    /** A new camp ends the effects that last until the next camp (Band of Knowledge). */
    endCampEffects: () => write((previous) => previous.filter((effect) => !effect.untilCamp || effect.startPlace === place)),
  };
}

/** Drops effects that ended before this place so the carried list stays short. */
export function carryItemEffects(slots: PlaySlots, nextPlace: number) {
  return activeItemEffects(readItemEffects(slots), nextPlace);
}
