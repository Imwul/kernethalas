import type { GearEffect, GearItem } from './play-inventory';

/** The Belt holds four items; a Belt Check rolls D4 and breaks the item in that slot (Core p.212). */
export const BELT_SLOTS = 4;

const key = (name: string) => name.split(' · ')[0].normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
// The Belt itself (bought, or a magic Belt from the loot tables) and the relic belt; a Belt Lamp only sits on one.
const BELT_NAMES = new Set(['belt', '벨트', 'vitalbane cinch']);

const usable = (item: GearItem) => item.count > 0 && item.integrity !== 'broken';

/** The items in the Belt's slots, in ledger order, one slot per item: a stack of two potions fills two slots. */
export function beltSlots(items: readonly GearItem[]): GearItem[] {
  return items.filter((item) => item.location === 'belt' && usable(item)).flatMap((item) => Array.from({ length: item.count }, () => item));
}

/** Whether the ledger shows a Belt: the Belt itself, or anything carried in its slots. */
export function wearsBelt(items: readonly GearItem[]) {
  return items.some((item) => usable(item) && BELT_NAMES.has(key(item.name))) || beltSlots(items).length > 0;
}

/** A Belt Check as it stood when the D4 was entered, so later ledger changes do not move it to another item. */
export type BeltHit = {
  slot: number;
  item: { id: string; name: string; weight: GearItem['weight'] } | null;
  /** A magic Belt's property 11 (Core p.226) keeps the item. */
  immune: boolean;
  /** The ledger shows no Belt but the paper sheet has one: the slot is read on paper. */
  paper?: true;
  /** What each slot held when the D4 was entered. */
  slots?: string[];
};

export function beltHit(items: readonly GearItem[], roll: number, immune = false): BeltHit {
  const slots = beltSlots(items);
  const item = slots[roll - 1];
  return { slot: roll, item: item ? { id: item.id, name: item.name, weight: item.weight } : null, immune: !!item && immune,
    slots: slots.slice(0, BELT_SLOTS).map(({ name }) => name) };
}

export const paperBeltHit = (roll: number): BeltHit => ({ slot: roll, item: null, immune: false, paper: true });

/** The sheet line of a Belt Check, and the ledger change when an item breaks; nothing to note when nothing breaks. */
export function beltHitChange(hit: BeltHit): { text: string; gear?: GearEffect } {
  if (hit.paper) return { text: `벨트 판정 D4 ${hit.slot} · 종이 시트 벨트 ${hit.slot}번 칸 아이템 파괴` };
  if (!hit.item || hit.immune) return { text: '' };
  return {
    text: `${hit.item.name} −1 (벨트 판정 D4 ${hit.slot} · ${hit.slot}번 칸 파괴)`,
    gear: { kind: 'count', name: hit.item.name, amount: -1, weight: hit.item.weight, itemId: hit.item.id },
  };
}
