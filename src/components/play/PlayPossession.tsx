import { useContext, useState } from 'react';
import { magicGear } from '../../lib/camp-gear';
import type { CheckOutcome } from '../../lib/dice';
import { GearEffectContext, useCarriedGear } from '../../lib/play-gear-effects';
import { usePlayRoll } from '../../lib/play-draft';
import { playAction } from '../../lib/play-roll-history';
import { usePlayCharacter } from '../../lib/play-character';
import { XRef } from '../bits';
import { PhysicalSkillRoll } from '../PhysicalSkillRoll';

const OFF_LEDGER = '장부에 없는 마법 아이템';

/**
 * Event 70's curse (Core p.112): each new room costs 1 Sanity, and like any Sanity loss Resolve can hold it off (p.92).
 * Destroying a magic item ends it.
 */
export function PlayPossession({ asks, locked, onResolve, onRelease }: {
  /** This place is a new room, so the curse asks for its check. */
  asks: boolean;
  locked: boolean;
  onResolve: (outcome: CheckOutcome) => void;
  onRelease: (item: string) => void;
}) {
  const pc = usePlayCharacter();
  const commit = usePlayRoll();
  const postEffect = useContext(GearEffectContext);
  const carried = useCarriedGear();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const items = magicGear(carried ?? []);
  const release = async (name: string, itemId?: string) => {
    if (itemId && postEffect && !await postEffect({ kind: 'count', name, amount: -1, itemId }, '빙의 해제 · 마법 아이템 파괴')) {
      setError('장비 장부에서 빼지 못했습니다. 장비 탭에서 확인하세요.');
      return;
    }
    commit(() => {
      pc?.update({ possessed: undefined });
      onRelease(name.split(' · ')[0]);
    }, playAction('빙의 해제'));
  };
  return (
    <section className="play-explore-step play-possession" aria-label="빙의">
      <h3>빙의</h3>
      <p className="play-explore-note">새 방에 들어갈 때마다 Resolve를 굴리고, 실패하면 Sanity 1을 잃습니다. 마법 아이템 하나를 파괴하면 풀립니다. <XRef id="q-resolve-when">판정 규칙</XRef></p>
      {asks && <PhysicalSkillRoll label="빙의 Resolve 판정" skill="Resolve" slot="entry-possession-check" readOnly={locked}
        onResult={(result) => onResolve(result.outcome)} />}
      <button type="button" className="btn ghost play-explore-action-btn" aria-expanded={open} onClick={() => setOpen(!open)}>마법 아이템을 파괴해 풀기</button>
      {open && <div className="play-explore-next" role="group" aria-label="파괴할 마법 아이템">
        {items.map((item) => <button key={item.id} type="button" className="btn ghost" onClick={() => { void release(item.name, item.id); }}>
          {item.name.split(' · ')[0]} 파괴</button>)}
        <button type="button" className="btn ghost" onClick={() => { void release(OFF_LEDGER); }}>{OFF_LEDGER} 파괴</button>
      </div>}
      {error && <p className="field-err" role="alert">{error}</p>}
    </section>
  );
}
