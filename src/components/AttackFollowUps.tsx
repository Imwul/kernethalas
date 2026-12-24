import { createContext, useContext, type ReactNode } from 'react';
import { tableById } from '../content';
import {
  ATTACK_FOLLOW_UP_TABLES, attackFollowUpModifier, isAttackFollowUp,
  type AttackFollowUp, type AttackFollowUpKind, type AttackFollowUpStatus,
} from '../lib/attack-follow-ups';
import { PlayDraftScope, usePlayDraft, usePlayDraftScope, usePlayRoll } from '../lib/play-draft';
import { playAction } from '../lib/play-roll-history';
import { NO_SHEET_EFFECTS, SHEET_EFFECTS_SLOT, type SheetEffect } from '../lib/skill-effects';
import { BeltCheck } from './BeltCheck';
import { XRef } from './bits';
import { JournalRoll } from './LootJournal';
import '../styles/attack-follow-ups.css';

type EffectRecord = AttackFollowUp & { slot: string };
type AttackFollowUpContext = {
  targetId: string;
  readOnly: boolean;
  effects: EffectRecord[];
  read: (exchangeId: string, kind: AttackFollowUpKind) => AttackFollowUp | undefined;
  record: (exchangeId: string, effect: AttackFollowUp) => void;
  settle: (effect: EffectRecord, status: AttackFollowUpStatus) => void;
  /** Marks an effect as spent on one attack check. */
  use: (effect: EffectRecord, by: string) => void;
};
/** The attack check an outcome is rendered under (set by the check calculator). */
export const AttackCheckKey = createContext('');
const FollowUpContext = createContext<AttackFollowUpContext | null>(null);

export function AttackFollowUpProvider({ encounterId, targetId, readOnly = false, children }: {
  encounterId: string | null;
  targetId: string;
  readOnly?: boolean;
  children: ReactNode;
}) {
  const draft = usePlayDraft();
  const scope = usePlayDraftScope();
  if (!draft || !encounterId) return children;
  const prefix = `${scope}attack-effect:${encodeURIComponent(encounterId)}:`;
  const slots = Object.entries(draft.slots).filter(([slot]) => slot.startsWith(prefix));
  const effects = slots.flatMap(([slot, item]) => isAttackFollowUp(item) ? [{ ...item, slot }] : []);
  const key = (exchangeId: string, kind: AttackFollowUpKind) => `${prefix}${exchangeId}:${kind}`;
  return (
    <FollowUpContext.Provider value={{
      targetId, readOnly, effects,
      read(exchangeId, kind) {
        const item = draft.slots[key(exchangeId, kind)];
        return isAttackFollowUp(item) ? item : undefined;
      },
      record(exchangeId, effect) {
        if (readOnly) return;
        draft.write<AttackFollowUp | null>(draft.generation, key(exchangeId, effect.kind), (previous) => previous ?? effect, null);
        // PC fumble 5 (p.79): lose D8 Aether.
        if (effect.kind === 'pc-fumble' && effect.value === 5) draft.write<readonly SheetEffect[]>(draft.generation, SHEET_EFFECTS_SLOT,
          (previous) => [...previous, { id: crypto.randomUUID(), rule: 'attack-fumble:5' }], NO_SHEET_EFFECTS);
      },
      use({ slot }, by) {
        if (readOnly) return;
        draft.write<AttackFollowUp | null>(draft.generation, slot, (previous) => previous && !previous.status ? { ...previous, status: 'used', usedBy: by } : previous, null);
      },
      settle({ slot }, status) {
        if (readOnly) return;
        draft.write<AttackFollowUp | null>(draft.generation, slot, (previous) => previous && !previous.status ? { ...previous, status } : previous, null);
      },
    }}>{children}</FollowUpContext.Provider>
  );
}

export function useAttackFollowUps() {
  return useContext(FollowUpContext);
}

const LABELS: Record<AttackFollowUpKind, string> = {
  'pc-defense': 'PC 방어 동작',
  'enemy-defense': '적 방어 동작',
  'pc-fumble': 'PC 공격자 펌블',
  'enemy-fumble': '적 공격자 펌블',
};

export function AttackFollowUpRoll({ kind, exchangeId, side, targetName }: {
  kind: AttackFollowUpKind;
  exchangeId: string;
  side: 'pc' | 'enemy';
  targetName: string;
}) {
  const ledger = useAttackFollowUps();
  const origin = useContext(AttackCheckKey);
  if (!ledger) return null;
  const tableId = ATTACK_FOLLOW_UP_TABLES[kind];
  const record = ledger.read(exchangeId, kind);
  const row = record && tableById.get(tableId)?.rows.find(({ min }) => min === record.value);
  const label = LABELS[kind];
  return (
    <div className="attack-follow-up-roll">
      {record ? <fieldset className="loot-roll">
        <legend>{label} D10</legend>
        <div className="loot-roll-result" role="status"><span className="readout">{record.value}</span><span>{row?.ko}</span></div>
        {row?.next?.length ? <div className="checkcalc-follow-ups">{row.next.map(({ id }) => <XRef key={id} id={id} />)}</div> : null}
      </fieldset> : !ledger.readOnly && <JournalRoll tableId={tableId} label={label} value={null} once
        fieldKey={`attack-follow-up:${side}:${exchangeId}:${kind}`}
        onValue={(value) => ledger.record(exchangeId, { kind, value, targetId: ledger.targetId, targetName, ...(origin ? { origin } : {}) })} />}
      {/* PC fumble 4 (p.79): a Belt Check, or 1 Piercing without a Belt. */}
      {kind === 'pc-fumble' && record?.value === 4 && !ledger.readOnly && <PlayDraftScope name={`belt-${exchangeId}`}>
        <BeltCheck noBelt="piercing" applyId={`belt-fumble-${exchangeId}`} />
      </PlayDraftScope>}
      <XRef id={tableId}>전체 표 보기</XRef>
    </div>
  );
}

/**
 * What the start of the encounter leaves for the PC's first attack (Core p.76): +20 after a won surprise, Advantage
 * after an Initiative critical, and the lost first turn after an Initiative fumble.
 */
export type OpeningAttack = { bonus: number; advantage: boolean; loseTurn: boolean; usedBy?: string; use: (by: string) => void };
export const OpeningAttackContext = createContext<OpeningAttack | null>(null);
/** "20|a|l": the three parts as one value, so the encounter start can report it without a new object each render. */
export function readOpeningCode(code: string | undefined) {
  const [bonus, advantage, loseTurn] = (code ?? '').split('|');
  return { bonus: Number(bonus) || 0, advantage: advantage === 'a', loseTurn: loseTurn === 'l' };
}

/**
 * Defensive Move and Fumble results that change a later check (Core pp.78, 85) and are waiting for this one: the
 * attacker's next attack or the defender's next defense against the same opponent. They go into the check by
 * themselves and are spent when it resolves.
 */
export function useCarriedAttackEffects(checkKey: string, attacker: 'pc' | 'enemy', active: boolean) {
  const ledger = useAttackFollowUps();
  const waiting = !active || !ledger || ledger.readOnly ? [] : ledger.effects.flatMap((effect) => {
    const modifier = attackFollowUpModifier(effect);
    const open = !effect.status || (effect.status === 'used' && effect.usedBy === checkKey);
    if (!modifier || !open || effect.targetId !== ledger.targetId || effect.origin === checkKey) return [];
    const side = modifier.check === 'attack' && modifier.actor === attacker ? 'attack' as const
      : modifier.check === 'defense' && modifier.actor !== attacker ? 'defense' as const : null;
    return side ? [{ effect, modifier, side, label: `${LABELS[effect.kind]} ${effect.value}` }] : [];
  });
  const terms = (side: 'attack' | 'defense') => waiting.flatMap((item) =>
    item.side === side && 'skill' in item.modifier ? [{ label: item.label, value: item.modifier.skill }] : []);
  const advantage = waiting.filter((item) => item.side === 'attack' && 'advantage' in item.modifier).map(({ label }) => label);
  return {
    attack: terms('attack'), defense: terms('defense'), advantage,
    spend(sides: { attack: boolean; defense: boolean }) {
      for (const { effect, side } of waiting) if (!effect.status && sides[side]) ledger?.use(effect, checkKey);
    },
    pending: waiting.some(({ effect }) => !effect.status),
  };
}

export type PendingAttackEffect = {
  effect: EffectRecord;
  side?: 'attacker' | 'defender';
  selected: boolean;
  blocked?: boolean;
};

export function AttackPendingEffects({ entries, onToggle }: {
  entries: PendingAttackEffect[];
  onToggle: (slot: string) => void;
}) {
  const ledger = useAttackFollowUps();
  const commit = usePlayRoll();
  if (!ledger || !entries.length) return null;
  return (
    <section className="attack-pending" aria-label="처리 대기 중인 전투 효과">
      <h4>아직 처리할 효과</h4>
      <ul>
        {entries.map(({ effect, side, selected, blocked }) => {
          const { kind, value, slot, targetName } = effect;
          const term = attackFollowUpModifier(effect);
          const row = tableById.get(ATTACK_FOLLOW_UP_TABLES[kind])?.rows.find(({ min }) => min === value);
          return <li key={slot}>
            <strong>{LABELS[kind]} <span className="readout readout-inline">{value}</span> · {targetName}</strong>
            <p>{row?.ko}</p>
            {blocked && <p>유리와 불리가 함께 적용됩니다. 시트에서 확인 후 선택하세요.</p>}
            <div className="checkcalc-follow-ups">
              {side && term && <button className="btn ghost" type="button" aria-pressed={selected} disabled={blocked}
                onClick={() => onToggle(slot)}>{side === 'attacker' ? '공격' : '방어'}에 적용</button>}
              <button className="btn ghost" type="button"
                onClick={() => commit(() => ledger.settle(effect, 'noted'), playAction(`${LABELS[kind]} · 직접 처리`))}>직접 처리함</button>
              <button className="btn ghost" type="button"
                onClick={() => commit(() => ledger.settle(effect, 'skip'), playAction(`${LABELS[kind]} · 건너뛰기`))}>건너뛰기</button>
            </div>
          </li>;
        })}
      </ul>
    </section>
  );
}
