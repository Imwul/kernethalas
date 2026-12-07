import { createContext, useContext, useState } from 'react';
import {
  applyGearEffect, availableQuickUses, GEAR_LOCATIONS, matchingGear, type GearLedger, type PaperChange,
} from '../../lib/play-inventory';
import '../../styles/play-ledger-apply.css';

type LedgerResult = { ledger: GearLedger } | { error: string };
export type GearLedgerAccess = {
  ledger: GearLedger;
  change: (operation: (ledger: GearLedger) => LedgerResult) => Promise<boolean>;
  /** The place's ledger id: each posted change is tied to it so it is never posted twice. */
  roomId: string;
  openGear: () => void;
};

export const GearLedgerContext = createContext<GearLedgerAccess | null>(null);

type Row = PaperChange & { gear: NonNullable<PaperChange['gear']> };

/**
 * The gear changes a tool just produced (camp, loot, armor wear, trade, events), posted to the gear ledger where
 * they happened. Changes that need a choice (several matching items, an earlier quick use) point to the gear drawer.
 */
export function PlayLedgerApply({ items, label = '장비 장부에 반영' }: { items: readonly PaperChange[]; label?: string }) {
  const access = useContext(GearLedgerContext);
  const [targets, setTargets] = useState<Record<string, string>>({});
  if (!access) return null;
  const { ledger, change, roomId, openGear } = access;
  const rows = items.filter((item): item is Row => !!item.gear && !(item.gear.kind === 'count' && item.gear.name === '광원'));
  if (!rows.length) return null;
  const posted = new Set(ledger.entries.map(({ source }) => source));
  const state = rows.map((row) => {
    const source = `${roomId}/${row.id}`;
    const matches = row.gear.kind === 'count' ? matchingGear(ledger, row.gear.name) : [];
    // A change that names its row (a Belt Check's slot) needs no choice between items of the same name.
    const pinned = row.gear.kind === 'count' ? row.gear.itemId : undefined;
    const chosen = matches.find(({ id }) => targets[row.id] === id) ?? (pinned ? matches.find(({ id }) => id === pinned) : undefined);
    const target = chosen ?? (matches.length === 1 ? matches[0] : undefined);
    // Uses already taken from the belt this place: linking them is the gear drawer's job, so nothing is debited twice.
    const quickUsed = row.gear.kind === 'count' && row.gear.amount < 0 && target
      ? availableQuickUses(ledger, roomId, target.id, -row.gear.amount).length > 0 : false;
    // Spending something the ledger never recorded leaves nothing to take from.
    const missing = row.gear.kind === 'count' && row.gear.amount < 0 && matches.length === 0;
    return { row, source, matches, target, done: posted.has(source), needsChoice: matches.length > 1 && !chosen, quickUsed, missing };
  });
  const ready = state.filter(({ done, needsChoice, quickUsed, missing }) => !done && !needsChoice && !quickUsed && !missing);
  const apply = (list: typeof state) => change((old) => {
    let current = old;
    let applied = 0;
    for (const { row, source, target } of list) {
      const result = applyGearEffect(current, row.gear, row.text, source, target?.id);
      if ('ledger' in result) { current = result.ledger; applied += 1; }
    }
    return applied ? { ledger: current } : { error: '반영할 수 있는 변경이 없습니다. 장비 장부에서 확인하세요.' };
  });
  const left = state.filter(({ done, missing }) => !done && !missing).length;

  return (
    <section className="play-ledger-apply" aria-label={label}>
      <div className="play-ledger-apply-head">
        <h4>{label}</h4>
        {left === 0 ? <span className="play-ledger-apply-done">모두 반영됨</span>
          : ready.length > 1 && <button type="button" className="btn primary" onClick={() => void apply(ready)}>모두 반영 · {ready.length}건</button>}
      </div>
      <ul>
        {state.map((item) => {
          const { row, matches, done, needsChoice, quickUsed, target, missing } = item;
          return <li key={row.id}>
            <span className="play-ledger-apply-text">{row.text}
              {!done && row.gear.kind === 'count' && target && <small>{target.count} → {target.count + row.gear.amount}</small>}</span>
            {done ? <span className="play-ledger-apply-done">반영됨</span>
              : missing ? <span className="play-ledger-apply-done">장부에 없음</span>
              : quickUsed ? <button type="button" className="btn ghost" onClick={openGear}>빠른 사용과 연결</button>
                : <span className="play-ledger-apply-actions">
                  {matches.length > 1 && !(row.gear.kind === 'count' && row.gear.itemId && target?.id === row.gear.itemId) && <select aria-label={`${row.text}에 해당하는 품목`} value={targets[row.id] ?? ''}
                    onChange={(event) => setTargets((old) => ({ ...old, [row.id]: event.target.value }))}>
                    <option value="">품목 선택</option>
                    {matches.map((match) => <option key={match.id} value={match.id}>{match.name} · {GEAR_LOCATIONS[match.location]} · {match.count}</option>)}
                  </select>}
                  <button type="button" className="btn ghost" disabled={needsChoice} aria-label={`장부에 반영 ${row.text}`}
                    onClick={() => void apply([item])}>반영</button>
                </span>}
          </li>;
        })}
      </ul>
    </section>
  );
}
