import { creatureById, type CreatureRecord } from '../content/entries/creatures';
import { readCreatureLevel } from './creature-adaptation';
import { usePlayCharacter } from './play-character';
import { usePlayDraft, usePlayRoll } from './play-draft';
import { PLAY_EFFECT_CHANGES_SLOT } from './play-effects';
import type { PaperChange } from './play-inventory';
import {
  MINION_LIMIT, minionStats, nextMinionLabel, npcCheck, PLAY_MINIONS_SLOT, readPlayMinions,
  type MinionHold, type MinionStats, type NpcDefender, type PlayMinion,
} from './play-minions';
import { playAction } from './play-roll-history';

const NO_MINIONS: PlayMinion[] = [];
const NO_CHANGES: PaperChange[] = [];

export type FieldedMinion = PlayMinion & { creature: CreatureRecord; stats: MinionStats; max: number | null; health: number | null };

/** The PC's Minions with their stat blocks and current Health, and the writes that change them. */
export function usePlayMinions() {
  const play = usePlayDraft();
  const pc = usePlayCharacter();
  const commit = usePlayRoll();
  const stored = play ? readPlayMinions(play.slots) : NO_MINIONS;
  const level = readCreatureLevel(pc?.level ?? '');
  const necrolord = !!pc?.mastery.has('Necrolord');
  const minions: FieldedMinion[] = stored.flatMap((minion) => {
    const creature = creatureById.get(minion.creatureId);
    if (!creature) return [];
    const stats = minionStats(minion, creature, level, necrolord);
    return [{ ...minion, creature, stats, max: stats.health, health: stats.health === null ? null : Math.max(0, stats.health - minion.damage) }];
  });
  const write = (change: (previous: PlayMinion[]) => PlayMinion[]) => play?.write(play.generation, PLAY_MINIONS_SLOT, change, NO_MINIONS);
  const note = (text: string) => play?.write(play.generation, PLAY_EFFECT_CHANGES_SLOT,
    (previous: PaperChange[]) => [...previous, { id: `minion-${crypto.randomUUID()}`, text }], NO_CHANGES);
  /** Sustained Aether returns once the Minion is gone (p.74: “until the Ability stops working”). */
  const release = (minion: PlayMinion, reason: string) => {
    write((previous) => previous.filter(({ id }) => id !== minion.id));
    note(minion.hold ? `최대 Aether +${minion.hold.reserved} (${minion.label} ${reason} · ${minion.hold.name} 유지 끝)` : `${minion.label} ${reason}`);
  };
  const find = (id: string) => minions.find((minion) => minion.id === id);
  return {
    minions,
    alive: minions.filter(({ health }) => health === null || health > 0),
    necrolord,
    level,
    full: stored.length >= MINION_LIMIT,
    /** Adds a Minion; returns its label, or null when the roster is full or the stat block is unknown. */
    summon(creatureId: string, hold?: MinionHold, dominated = false) {
      const creature = creatureById.get(creatureId);
      if (!creature || !play || stored.length >= MINION_LIMIT) return null;
      const label = nextMinionLabel(stored, creature);
      write((previous) => previous.length >= MINION_LIMIT ? previous : [...previous,
        { id: crypto.randomUUID(), creatureId, label: nextMinionLabel(previous, creature), damage: 0,
          ...(hold ? { hold } : {}), ...(dominated ? { dominated: true as const } : {}) }]);
      return label;
    },
    /** Damage to a Minion; at 0 Health it is destroyed and its Sustained Aether returns. Returns the Health left. */
    damage(id: string, amount: number) {
      const minion = find(id);
      if (!minion || amount <= 0) return minion?.health ?? null;
      const left = minion.max === null ? null : Math.max(0, minion.max - minion.damage - amount);
      if (left === 0) release(minion, '파괴');
      else write((previous) => previous.map((item) => item.id === id ? { ...item, damage: Math.min(9999, item.damage + amount) } : item));
      return left;
    },
    heal(id: string, amount: number) {
      write((previous) => previous.map((item) => item.id === id ? { ...item, damage: Math.max(0, item.damage - amount) } : item));
    },
    /** Core p.93: Minions heal all their Health once a room has been cleared. */
    healAll() {
      write((previous) => previous.some(({ damage }) => damage > 0) ? previous.map((item) => item.damage ? { ...item, damage: 0 } : item) : previous);
    },
    destroy(id: string, reason = '파괴') {
      const minion = find(id);
      if (minion) commit(() => release(minion, reason), playAction(`${minion.label} ${reason}`));
    },
  };
}

/** Each living Minion as a defender against an enemy's action: its stat block answers the checks, its Health takes the damage. */
export function useMinionDefenders(): NpcDefender[] {
  const roster = usePlayMinions();
  return roster.alive.map((minion) => ({
    id: minion.id, name: minion.label, creature: minion.creature, minionId: minion.id, level: minion.dominated ? roster.level : null,
    check: (stat: string) => npcCheck(stat, minion.creature, minion.dominated ? roster.level : null),
  }));
}
