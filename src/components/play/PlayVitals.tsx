import { useState } from 'react';
import { usePlayCharacter } from '../../lib/play-character';
import { usePlayDraftState, usePlayRoll } from '../../lib/play-draft';
import { gearCount, type PaperChange } from '../../lib/play-inventory';
import { JournalRoll } from '../LootJournal';
import { StatusIcon } from '../StatusIcon';
import { XRef } from '../bits';

const ROWS = [
  { key: 'health', label: 'Health' },
  { key: 'toughness', label: 'Toughness' },
  { key: 'aether', label: 'Aether' },
] as const;
type VitalKey = (typeof ROWS)[number]['key'];

/**
 * Running Health, Toughness and Aether (pp.18, 81, 86). The place's records ("Toughness −3", "Health +1 (야영)")
 * move them by themselves; the −/+ buttons only line the app up with the paper sheet.
 */
export function PlayVitals() {
  const pc = usePlayCharacter();
  const commit = usePlayRoll();
  const [, setLog] = usePlayDraftState<PaperChange[]>('sheet-log', []);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [echoRoll, setEchoRoll] = useState<number | null>(null);
  if (!pc) return null;
  const { vitals, maxBonus, room } = pc;
  const tracked = ROWS.some(({ key }) => vitals[key] !== undefined || vitals[`${key}Max`] !== undefined);
  const field = (id: string, label: string, shown: number | undefined, save: (score: number | undefined) => void) => (
    <input inputMode="numeric" maxLength={3} value={typed[id] ?? (shown === undefined ? '' : String(shown))} aria-label={label}
      onBlur={() => setTyped(({ [id]: _, ...rest }) => rest)} onChange={(event) => {
        setTyped((previous) => ({ ...previous, [id]: event.target.value }));
        const raw = event.target.value.trim();
        if (!raw) save(undefined);
        else if (/^\d{1,3}$/.test(raw)) save(Number(raw));
      }} />
  );
  const signed = (value: number) => `${value > 0 ? '+' : '−'}${Math.abs(value)}`;
  const bonusText = (key: VitalKey) => {
    // Sustained abilities and Minions hold part of maximum Aether; name that apart from gear.
    const held = key === 'aether' ? pc.reservedAether : 0;
    const gear = maxBonus[key] + held;
    return [gear && `장비 ${signed(gear)}`, held && `유지 중 능력·소환수 −${held}`].filter(Boolean).join(' · ');
  };
  const echo = pc.gear.echo && vitals.health === 0;
  const useEcho = () => {
    if (echoRoll === null) return;
    commit(() => setLog((previous) => [...previous,
      { id: `echo-${crypto.randomUUID()}`, text: `Health +${echoRoll} (Echo of Resurgence)` },
      { id: `echo-item-${crypto.randomUUID()}`, text: 'Echo of Resurgence −1 (부서짐)', gear: gearCount('Echo of Resurgence', -1) }]));
    setEchoRoll(null);
  };

  return (
    <section className="play-exhaustion play-vitals" aria-labelledby="play-vitals-title">
      <div className="play-exhaustion-head">
        <h3 id="play-vitals-title">Health · Toughness · Aether</h3>
      </div>
      <div className="play-vitals-rows">
        {ROWS.map(({ key, label }) => {
          const value = vitals[key];
          const max = vitals[`${key}Max`];
          const ratio = value !== undefined && max ? Math.min(100, value / max * 100) : null;
          const change = room.vitals?.[key] ?? 0;
          return (
            <div className="play-vitals-row" key={key}>
              <span className="play-vitals-name">{label}</span>
              <div className="play-exhaustion-value" role="group" aria-label={`현재 ${label}`}>
                <button type="button" className="edge-btn" aria-label={`${label} 1 낮추기 (종이 값 맞추기)`} disabled={!value}
                  onClick={() => pc.setVital(key, (value ?? 0) - 1)}>−</button>
                {field(`${key}-current`, `현재 ${label}`, value, (score) => pc.setVital(key, score))}
                <button type="button" className="edge-btn" aria-label={`${label} 1 올리기 (종이 값 맞추기)`}
                  onClick={() => pc.setVital(key, (value ?? 0) + 1)}>+</button>
              </div>
              <label className="play-sanity-max"><span>최대</span>{field(`${key}-max`, `최대 ${label}`, max, (score) => pc.setVitalMax(key, score))}</label>
              {ratio !== null && <div className="play-character-xp-bar play-vitals-bar" aria-hidden="true"><span style={{ inlineSize: `${ratio}%` }} /></div>}
              {(bonusText(key) || change !== 0) && <p className="play-exhaustion-note">
                {[bonusText(key) && `최대치에 ${bonusText(key)} 포함`, change !== 0 && `이번 장소 기록 ${change > 0 ? '+' : '−'}${Math.abs(change)} 포함`]
                  .filter(Boolean).join(' · ')}
              </p>}
            </div>
          );
        })}
      </div>
      {(vitals.tempToughness ?? 0) > 0 && <p className="play-exhaustion-note">임시 Toughness {vitals.tempToughness} · 피해를 먼저 받습니다.</p>}
      {(vitals.tempSanity ?? 0) > 0 && <p className="play-exhaustion-note">임시 Sanity {vitals.tempSanity} · Sanity 손실을 먼저 받습니다.</p>}
      {!tracked && <p className="play-exhaustion-note">시트의 값을 한 번 적어 두면 피해·회복 기록이 자동으로 반영됩니다.</p>}
      {echo && <div className="play-alert is-danger" role="alert">
        <p className="play-alert-title status-label"><StatusIcon kind="death" />Health 0 · Echo of Resurgence</p>
        <p className="play-exhaustion-note">한 번의 일격으로 쓰러졌다면 그 피해를 무시하고 Health D10을 회복합니다. 장신구는 부서집니다.</p>
        <JournalRoll die="D10" label="Echo of Resurgence 회복" value={echoRoll} onValue={setEchoRoll}
          resultText={echoRoll === null ? undefined : `Health +${echoRoll}`} />
        <button type="button" className="btn primary" disabled={echoRoll === null} onClick={useEcho}>Echo of Resurgence 사용</button>
      </div>}
      <XRef id="damage-to-pc">피해 적용 순서</XRef>
    </section>
  );
}
