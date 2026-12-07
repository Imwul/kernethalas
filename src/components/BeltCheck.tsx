import { useEffect } from 'react';
import { BELT_SLOTS, beltHit, beltHitChange, beltSlots, paperBeltHit, wearsBelt, type BeltHit } from '../lib/belt';
import type { RollResult } from '../lib/dice';
import { CHARACTER_LOG_SLOT, usePlayCharacter } from '../lib/play-character';
import { usePlayDraft, usePlayDraftState, usePlayRoll } from '../lib/play-draft';
import { useCarriedGear } from '../lib/play-gear-effects';
import type { GearEffect, PaperChange } from '../lib/play-inventory';
import { playAction } from '../lib/play-roll-history';
import { pcDamageSplit, pcDamageText } from '../lib/pc-damage';
import { XRef } from './bits';
import { PhysicalDiceRoll } from './PhysicalDiceRoll';
import { PlayLedgerApply } from './play/PlayLedgerApply';
import '../styles/belt-check.css';

const NO_GEAR: never[] = [];
export type BeltCheckReport = { text: string; gear?: GearEffect; pending?: boolean };

/**
 * A Belt Check (Core p.212) against the gear ledger: the Belt's slots in ledger order, a D4, and the item it breaks.
 * `noBelt` is what a missing Belt costs: the PC fumble's 1 Piercing (p.79), or nothing.
 * `applyId` posts the broken item to the ledger right here; without it the change is reported through `onReport`.
 */
export function BeltCheck({ noBelt, applyId, onReport }: {
  noBelt: 'piercing' | 'none';
  applyId?: string;
  onReport?: (report: BeltCheckReport) => void;
}) {
  // Outside the play desk there is no ledger: the roll names a slot on the paper sheet.
  const carried = useCarriedGear();
  const items = carried ?? NO_GEAR;
  const pc = usePlayCharacter();
  const play = usePlayDraft();
  const commit = usePlayRoll();
  const [roll, setRoll] = usePlayDraftState<RollResult | null>('belt-roll', null);
  const [hit, setHit] = usePlayDraftState<BeltHit | null>('belt-hit', null);
  const [paperBelt, setPaperBelt] = usePlayDraftState('belt-on-paper', false);
  const [hurt, setHurt] = usePlayDraftState<string | null>('belt-damage', null);
  const ledgerBelt = wearsBelt(items);
  const slots = beltSlots(items);
  // Once the D4 is in, the result stays as it was rolled, even after the broken item leaves the ledger.
  const rolls = !!hit || ledgerBelt || paperBelt || !carried;
  const showSlots = hit ? !hit.paper : ledgerBelt;
  const change = hit ? beltHitChange(hit) : null;
  const damageText = hurt ?? pcDamageText('Piercing 피해 1', !rolls && noBelt === 'piercing' ? pcDamageSplit(1, pc, 0, 'Piercing') : undefined);

  const report: BeltCheckReport = !rolls ? { text: '' } : change ? { text: change.text, ...(change.gear ? { gear: change.gear } : {}) }
    : { text: '', pending: true };
  const reportKey = JSON.stringify(report);
  useEffect(() => { onReport?.(JSON.parse(reportKey) as BeltCheckReport); }, [onReport, reportKey]);

  return (
    <section className="belt-check" aria-label="벨트 판정">
      {showSlots ? <ol className="belt-slots" aria-label="장부의 벨트 칸">
        {Array.from({ length: BELT_SLOTS }, (_, index) => {
          // Once rolled, the slots stay as they were, even after the broken item leaves the ledger.
          const name = hit?.slots ? hit.slots[index] : slots[index]?.name;
          return <li key={index} data-hit={hit?.slot === index + 1 || undefined}>
            <span className="belt-slot-no">{index + 1}</span>
            <span className={name ? 'belt-slot-item' : 'belt-slot-item belt-slot-empty'}>{name ?? '비어 있음'}</span>
          </li>;
        })}
      </ol> : carried && !hit && <div className="belt-missing">
        <p>장부에 Belt가 없습니다. {noBelt === 'piercing' ? '벨트가 없으면 대신 1 Piercing 피해를 받습니다.' : '부서질 벨트 아이템이 없습니다.'}</p>
        <button type="button" className="btn ghost" aria-pressed={paperBelt} disabled={!!hurt} onClick={() => setPaperBelt(!paperBelt)}>
          종이 시트에는 Belt가 있음</button>
      </div>}
      {!hit && slots.length > BELT_SLOTS && <p className="belt-note">장부의 벨트 품목이 {BELT_SLOTS}칸을 넘습니다. 앞의 {BELT_SLOTS}개만 칸으로 셉니다.</p>}
      {rolls && <PhysicalDiceRoll label="벨트 판정" dice="D4" value={roll ?? undefined} onValue={(next) => {
        setRoll(next);
        setHit(ledgerBelt ? beltHit(items, next.total, !!pc?.gearRules.situational.beltImmune) : paperBeltHit(next.total));
      }} />}
      {hit && <p className="belt-result" role="status">{hit.paper ? `종이 시트 벨트 ${hit.slot}번 칸의 아이템이 부서집니다.`
        : !hit.item ? `${hit.slot}번 칸이 비어 있어 부서진 아이템이 없습니다.`
          : hit.immune ? <><strong>{hit.item.name}</strong> · 벨트 속성으로 면역</>
            : <><strong>{hit.item.name}</strong> 파괴 · {hit.slot}번 칸</>}</p>}
      {applyId && change?.gear && <PlayLedgerApply items={[{ id: applyId, text: change.text, gear: change.gear }]} label="벨트 판정을 장비 장부에 반영" />}
      {!rolls && noBelt === 'piercing' && <div className="belt-damage">
        <p className="belt-result" role="status">{damageText}</p>
        {play && pc && <button type="button" className="btn ghost" disabled={!!hurt} onClick={() => commit(() => {
          play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) =>
            [...previous, { id: `belt-fumble-${crypto.randomUUID()}`, text: `${damageText} (PC 펌블 · 벨트 없음)` }], []);
          setHurt(damageText);
        }, playAction('PC 펌블 · 벨트 없음 1 Piercing'))}>{hurt ? '캐릭터에 반영됨' : '캐릭터에 피해 반영'}</button>}
      </div>}
      <XRef id="belt">벨트와 벨트 판정</XRef>
    </section>
  );
}
