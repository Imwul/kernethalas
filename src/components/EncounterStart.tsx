import { CheckRow } from './ui/CheckRow';
import { DiceSlot } from './ui/DiceSlot';
import { usePlayMinions } from '../lib/use-play-minions';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { EdgeToggle } from './EdgeToggle';
import type { CreatureRecord } from '../content/entries/creatures';
import type { CheckResult, Edge } from '../lib/dice';
import { encounterCheck, encounterFear, encounterInitiativeModifier, encounterInteger, encounterOpposed } from '../lib/encounter-start';
import { readOracleValue } from '../lib/oracle';
import { pcCheckModifiers } from '../lib/play-check-modifiers';
import { usePlayDraft, usePlayDraftState, usePlayRoll, useLiveRollField } from '../lib/play-draft';
import { CHARACTER_LOG_SLOT, usePlayCharacter } from '../lib/play-character';
import type { PaperChange } from '../lib/play-inventory';
import { isSkillDouble, skillCriticalEffect } from '../lib/skill-criticals';
import { useRecordSkillCritical } from '../lib/skill-growth';
import { skillBreakdown } from '../lib/play-skill';
import { XRef } from './bits';
import { ChoiceButtons } from './ChoiceButtons';
import { PhysicalDiceRoll } from './PhysicalDiceRoll';
import { TogglePanel } from './TogglePanel';
import '../styles/encounter-start.css';

const sumTerms = (terms: readonly { value: number }[]) => terms.reduce((total, { value }) => total + value, 0);
type StartMode = 'initiative' | 'surprise' | 'ambushed';
type FearSheetRecord = { lineId: string; text: string };
type RollDraft = { roll: string; edge?: Edge; growthRecorded?: boolean };
const emptyRoll: RollDraft = { roll: '' };
const emptyCheck = { ...emptyRoll, skill: '' };
const labels = { pc: 'PC 측 선공', enemy: '적 측 선공', reroll: '동률 · 다시 굴림', undefined: '원문에 승자 명시 없음' } as const;

function changeCriticalRoll<T extends RollDraft>(draft: T, roll: string): T {
  const sameRoll = readOracleValue(roll.trim(), 100) === readOracleValue(draft.roll.trim(), 100);
  return { ...draft, roll, growthRecorded: sameRoll && draft.growthRecorded };
}

function CheckField({ label, value, set, roll = false, nonnegative = false, scored = true, className = '' }: {
  label: string; value: string; set: (value: string) => void; roll?: boolean; nonnegative?: boolean;
  /** A roll counts as done only once the score it is checked against can be read. */
  scored?: boolean;
  className?: string;
}) {
  const id = useId();
  const parsed = roll ? readOracleValue(value.trim(), 100) : encounterInteger(value);
  const invalid = value.trim() !== '' && (parsed === null || (nonnegative && parsed < 0));
  const field = useLiveRollField(`encounter:${label}`, label.replace(/ D100$/, ''), 'D100', parsed !== null && scored, true);
  const entry = (
    <div className={`field ${className}`.trim()}>
      {/* The row's name already says whose score or die this is, so on screen the column says only what it holds. */}
      <label htmlFor={id}>{className ? label : <><span className="sr-only">{label}</span><span aria-hidden="true">{roll ? 'D100' : '수치'}</span></>}</label>
      <input id={id} value={value} inputMode={roll || nonnegative ? 'numeric' : 'text'}
        {...(roll ? field : {})}
        onChange={(event) => set(event.target.value)} placeholder={roll ? '1–100' : undefined}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined} />
      {invalid && <p id={`${id}-error`} className="field-err">
        {roll ? '1–100 또는 00을 입력하세요.' : nonnegative ? '0 이상의 정수를 입력하세요.' : '정수를 입력하세요.'}
      </p>}
    </div>
  );
  return roll ? <DiceSlot field={field} value={parsed === null ? undefined : value.trim()}>{entry}</DiceSlot> : entry;
}

function EdgeField({ label, value, set }: { label: string; value: Edge; set: (value: Edge) => void }) {
  return <EdgeToggle label={<><span className="sr-only">{label}</span><span aria-hidden="true">유불리</span></>} value={value} onChange={set} />;
}

function CriticalEffect({ skill, check }: { skill: 'Initiative' | 'Stealth'; check: CheckResult | null }) {
  if (!check || !isSkillDouble(check.outcome)) return null;
  const effect = skillCriticalEffect(skill, check.outcome);
  return effect ? <p className="encounter-note">PC {check.outcome === 'critical' ? '대성공' : '대실패'} · {effect}</p> : null;
}

/** Writes the fear check's Sanity change to the sheet: a plain failure at once, a critical or fumble with its D4. */
function FearRecord({ source, loss, outcome, record, onRecord }: {
  source: string;
  loss: number;
  outcome: CheckResult['outcome'];
  record: FearSheetRecord | null;
  onRecord: (text: string) => void;
}) {
  const commit = usePlayRoll();
  if (record) return <p className="encounter-note" role="status">{record.text} · 기록함</p>;
  if (outcome === 'success') return null;
  if (outcome === 'failure') return <button type="button" className="btn primary" data-play-next=""
    onClick={() => commit(() => onRecord(`Sanity −${loss} (${source} · Resolve 실패)`))}>Sanity −{loss} 기록</button>;
  const critical = outcome === 'critical';
  return <PhysicalDiceRoll label={critical ? 'Resolve 대성공 · Sanity 회복' : `Resolve 대실패 · Sanity ${loss} 추가 손실`} dice={critical ? 'D4+1' : 'D4'}
    onValue={({ total }) => onRecord(critical ? `Sanity +${total} (${source} · Resolve 대성공)` : `Sanity −${loss + total} (${source} · Resolve 대실패)`)} />;
}

function EncounterCriticalRecord({ skill, check, recorded, onRecord }: {
  skill: 'Stealth' | 'Perception' | 'Resolve';
  check: CheckResult | null;
  recorded?: boolean;
  onRecord: () => void;
}) {
  const play = usePlayDraft();
  if (!play || !check || !isSkillDouble(check.outcome)) return null;
  return (
    <button className="btn ghost" type="button" disabled={recorded} onClick={onRecord}>
      {skill === 'Resolve'
        ? `Resolve 더블 저널에 ${recorded ? '기록됨' : '기록'}`
        : `${skill} 야영 성장 ${recorded ? '표시됨' : '표시'}`}
    </button>
  );
}

export function EncounterStart({ creature, onResolved, quickWeapon = false, notes }: {
  creature?: Pick<CreatureRecord, 'name' | 'mind' | 'traits'>;
  /** The PC carries a Quick weapon: Initiative +10 starts on. */
  quickWeapon?: boolean;
  /** Where a double's effect and its growth mark go, so they stay in sight when this step folds. */
  notes?: HTMLElement | null;
  /** Called with the turn order once it is settled (and any fear check is done), or null while it is open. */
  onResolved?: (summary: string | null, fold: boolean, pcFirst: boolean, opening: string) => void;
}) {
  const commit = usePlayRoll();
  const play = usePlayDraft();
  const record = useRecordSkillCritical();
  const knownFear = encounterFear(creature?.traits ?? []);
  const knownAlert = creature?.traits.includes('Alert') ?? false;
  const [mode, setMode] = usePlayDraftState<StartMode>('start-mode', 'initiative');
  const [alert, setAlert] = usePlayDraftState('start-alert', false);
  const [fear, setFear] = usePlayDraftState('start-fear', 0);
  const [mindOverride, setMind] = usePlayDraftState<string | null>('start-mind', null);
  const pc = usePlayCharacter();
  const [resolve, setResolve] = usePlayDraftState('start-resolve', { ...emptyCheck, skill: pc?.skill('Resolve') ?? '' });
  const [stealth, setStealth] = usePlayDraftState('start-stealth', { ...emptyCheck, skill: pc?.skill('Stealth') ?? '' });
  const [perception, setPerception] = usePlayDraftState('start-perception', { ...emptyCheck, skill: pc?.skill('Perception') ?? '' });
  const [surpriseEnemy, setSurpriseEnemy] = usePlayDraftState('start-enemy-surprise', emptyRoll);
  const [initiativeEnemy, setInitiativeEnemy] = usePlayDraftState('start-enemy-initiative', emptyRoll);
  // The roster's Minions count until the player types another number (Companions are not tracked).
  const alive = usePlayMinions().alive.length;
  const [typedFollowers, setFollowers] = usePlayDraftState('start-followers', '');
  const followers = typedFollowers === '' && alive ? String(alive) : typedFollowers;
  const [quick, setQuick] = usePlayDraftState('start-quick', quickWeapon);

  const mind = mindOverride ?? creature?.mind ?? '';
  const alertActive = knownAlert || alert;
  const livingShadow = pc?.hasPerk('Living Shadow') ?? false;
  // Living Shadow and the Third Eye of Emaricus both mean the PC is never surprised.
  const neverSurprised = livingShadow || (pc?.gear.thirdEye ?? false);
  const automaticSurprise = livingShadow && !alertActive;
  const activeMode = automaticSurprise ? 'shadow'
    : (mode === 'surprise' && alertActive || mode === 'ambushed' && neverSurprised) ? 'initiative' : mode;
  const fearLoss = Math.max(knownFear, fear);
  const enemyMind = encounterInteger(mind);
  const resolveRules = pcCheckModifiers(pc, 'Resolve');
  const stealthRules = pcCheckModifiers(pc, 'Stealth');
  const initiativeRules = pcCheckModifiers(pc, 'Initiative');
  const resolveTarget = skillBreakdown(resolve.skill, [], resolveRules.fixed)?.total ?? null;
  const resolveEdge = resolve.edge ?? resolveRules.edge;
  const stealthEdge = stealth.edge ?? stealthRules.edge;
  const initiativeEdge = perception.edge ?? initiativeRules.edge;
  const resolveCheck = encounterCheck(resolve.roll, resolveTarget, resolveEdge);
  const fearFumble = `Sanity ${fearLoss} + D4 손실`;
  const followerCount = followers.trim() ? encounterInteger(followers) : 0;
  const stealthSkill = encounterInteger(stealth.skill);
  const stealthTarget = stealthSkill === null || followerCount === null || followerCount < 0
    ? null : stealthSkill - followerCount * 10 + sumTerms(stealthRules.fixed);
  const surprisePC = encounterCheck(stealth.roll, stealthTarget, stealthEdge);
  const enemySurpriseCheck = encounterCheck(surpriseEnemy.roll, enemyMind, surpriseEnemy.edge ?? 'none');
  const surprise = activeMode === 'surprise' && surprisePC && enemySurpriseCheck
    ? encounterOpposed(surprisePC, enemySurpriseCheck) : null;
  const failedSurprise = surprise?.winner === 'enemy';
  const perceptionSkill = encounterInteger(perception.skill);
  const initiativeModifier = encounterInitiativeModifier(failedSurprise, quick);
  const initiativeTarget = perceptionSkill === null ? null : perceptionSkill + initiativeModifier + sumTerms(initiativeRules.fixed);
  const showInitiative = activeMode === 'initiative' || failedSurprise;
  const initiativePC = encounterCheck(perception.roll, initiativeTarget, initiativeEdge);
  const enemyInitiativeCheck = encounterCheck(initiativeEnemy.roll, enemyMind, initiativeEnemy.edge ?? 'none');
  const initiative = showInitiative && initiativePC && enemyInitiativeCheck ? encounterOpposed(initiativePC, enemyInitiativeCheck) : null;
  const order = automaticSurprise || surprise?.winner === 'pc' ? '기습 성공 · PC 측 선공'
    : activeMode === 'ambushed' ? labels.enemy
      : initiative?.winner === 'pc' || initiative?.winner === 'enemy' ? labels[initiative.winner] : null;
  // A fear check waits for its Resolve roll before the step counts as done.
  // In play its Sanity change must reach the sheet too, so the step stays open for it.
  const [fearRecord, setFearRecord] = usePlayDraftState<FearSheetRecord | null>('start-fear-record', null);
  const fearOpen = fearLoss > 0 && (!resolveCheck || !!play && resolveCheck.outcome !== 'success' && !fearRecord);
  const writeLines = (update: (previous: PaperChange[]) => PaperChange[]) => play?.write(play.generation, CHARACTER_LOG_SLOT, update, []);
  // A corrected roll takes back what the earlier one recorded.
  const changeResolve = (next: typeof resolve) => {
    if (fearRecord && next.roll !== resolve.roll) {
      writeLines((previous) => previous.filter(({ id }) => id !== fearRecord.lineId));
      setFearRecord(null);
    }
    setResolve(next);
  };
  const settled = order && !fearOpen ? order : null;
  // A double leaves an effect to read and a growth mark to make: with nowhere else to show them, the step stays open.
  const doubled = notes === undefined && [fearLoss > 0 ? resolveCheck : null, activeMode === 'surprise' ? surprisePC : null, showInitiative ? initiativePC : null]
    .some((check) => check && isSkillDouble(check.outcome));
  // Typing "4" on the way to "45" already reads as a roll, so the step folds only once focus has left its fields.
  const [editing, setEditing] = useState(false);
  const fold = !!settled && !doubled && !editing;
  const pcFirst = !!settled && !editing && settled.endsWith(labels.pc);
  // What the PC's first attack inherits (Core p.76): surprise +20, Initiative critical Advantage, Initiative fumble loses the turn.
  const initiativeDouble = settled && showInitiative && initiative && initiativePC ? initiativePC.outcome : null;
  const opening = !settled ? '' : [automaticSurprise || surprise?.winner === 'pc' ? 20 : 0,
    initiativeDouble === 'critical' ? 'a' : '', initiativeDouble === 'fumble' ? 'l' : ''].join('|');
  useEffect(() => { onResolved?.(settled, fold, pcFirst, opening); }, [onResolved, settled, fold, pcFirst, opening]);

  const double = (effect: ReactNode, recorded: boolean | undefined, mark: ReactNode) => notes
    ? !recorded && createPortal(<div className="encounter-double">{effect}{mark}</div>, notes) : mark;
  const mindField = <CheckField label="적 최고 Mind" value={mind} set={setMind} />;
  const traitOptions = <>
    {creature && <p className="encounter-note">{creature.name} 기본 Mind {creature.mind}. 적이 여럿이면 가장 높은 Mind를 사용하세요.</p>}
    <div className="encounter-traits">
      <label className="encounter-option">
        <input type="checkbox" checked={alertActive} disabled={knownAlert} onChange={(event) => {
          setAlert(event.target.checked);
          if (event.target.checked && mode === 'surprise') setMode('initiative');
        }} /> 조우에 Alert 적 있음
      </label>
      <ChoiceButtons label="조우의 공포 특성" value={fearLoss} onChange={setFear} options={[
        { value: 0, label: '없음', disabled: knownFear > 0 },
        { value: 2, label: 'Frightening', disabled: knownFear > 2 },
        { value: 4, label: 'Horrifying' },
      ]} />
    </div>
  </>;

  return (
    <section className="encounter-start" aria-label="조우 시작 계산기"
      onFocus={() => setEditing(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setEditing(false); }}>
      <ChoiceButtons className="choice-inline" label="조우 시작 방식" value={activeMode} disabled={automaticSurprise}
        onChange={(next) => setMode(next as StartMode)} options={[
          ...(automaticSurprise ? [{ value: 'shadow', label: 'Living Shadow · 자동 기습' }] : []),
          { value: 'initiative', label: 'Initiative부터' },
          { value: 'surprise', label: 'PC가 기습 시도', disabled: alertActive },
          { value: 'ambushed', label: '적에게 기습당함', disabled: neverSurprised },
        ]} />
      {neverSurprised && <p className="encounter-note encounter-perk">
        {livingShadow ? 'Living Shadow Perk' : 'Third Eye of Emaricus'} · 기습당하지 않습니다.</p>}
      {alertActive && <p className="encounter-note"><XRef id="creature-traits">Alert</XRef> 적은 기습할 수 없습니다.</p>}
      {/* On the play desk the chosen enemies already set these; they open only to be changed. */}
      {!play && traitOptions}

      {fearLoss > 0 && (
        <div className="encounter-check" role="group" aria-label="Resolve · 조우당 1회">
          <h4>Resolve · 조우당 1회</h4>
          <p className="encounter-note">실패하면 Sanity {fearLoss} 손실. 공포 특성이 여럿이면 가장 큰 손실을 적용합니다.</p>
          <CheckRow name="PC" note="Resolve" label="PC Resolve 판정">
            <CheckField label="PC Resolve" value={resolve.skill} set={(skill) => setResolve({ ...resolve, skill })} />
            <EdgeField label="Resolve 유불리" value={resolveEdge} set={(edge) => setResolve({ ...resolve, edge })} />
            <CheckField label="Resolve D100" value={resolve.roll} roll scored={resolveTarget !== null}
              set={(roll) => changeResolve(changeCriticalRoll(resolve, roll))} />
          </CheckRow>
          {resolveRules.fixed.length > 0 && <p className="encounter-note">광기 적용 후 Resolve {resolveTarget ?? '—'}.</p>}
          {resolveCheck && (
            <p className="encounter-outcome" role="status" aria-label="Resolve 결과">
              {resolveCheck.outcome === 'critical' ? '대성공 · Sanity D4+1 회복'
                : resolveCheck.outcome === 'success' ? '성공 · Sanity 유지'
                  : resolveCheck.outcome === 'fumble' ? `대실패 · ${fearFumble}`
                    : `실패 · Sanity ${fearLoss} 손실`}
            </p>
          )}
          {play && resolveCheck && <FearRecord source={fearLoss === 4 ? 'Horrifying' : 'Frightening'} loss={fearLoss} outcome={resolveCheck.outcome}
            record={fearRecord} onRecord={(text) => {
              const lineId = `fear-${crypto.randomUUID()}`;
              writeLines((previous) => [...previous, { id: lineId, text }]);
              setFearRecord({ lineId, text });
            }} />}
          {resolveCheck && double(null, resolve.growthRecorded, <EncounterCriticalRecord skill="Resolve" check={resolveCheck} recorded={resolve.growthRecorded} onRecord={() => commit(() => {
            setResolve({ ...resolve, growthRecorded: true });
            record('Resolve', resolveCheck, 'Resolve', resolveCheck.outcome === 'fumble' ? fearFumble : undefined);
          })} />)}
        </div>
      )}

      {automaticSurprise && <div className="verdict" role="status" aria-label="기습 결과">
        <b>기습 성공 · PC 측 선공</b>
        <p className="encounter-note">Living Shadow로 자동 기습 · PC 측 첫 공격 +20.</p>
      </div>}
      {activeMode === 'ambushed' && (
        <div className="verdict" role="status" aria-label="기습 결과">
          <b>적 측 선공</b>
          <p className="encounter-note">적의 기습에 붙는 수치 보너스는 코어북에 명시되어 있지 않습니다.</p>
        </div>
      )}
      {activeMode === 'surprise' && (
        <div className="encounter-check" role="group" aria-label="기습 · Stealth 대 Mind">
          <h4>기습 · Stealth 대 Mind</h4>
          <CheckRow name="PC" note="최저 Stealth" label="PC 기습 판정">
            <CheckField label="PC 최저 Stealth" value={stealth.skill} set={(skill) => setStealth({ ...stealth, skill })} />
            <EdgeField label="PC 기습 유불리" value={stealthEdge} set={(edge) => setStealth({ ...stealth, edge })} />
            <CheckField label="PC 기습 D100" value={stealth.roll} roll scored={stealthTarget !== null}
              set={(roll) => setStealth(changeCriticalRoll(stealth, roll))} />
            <CheckField className="check-row-extra" label="솔로 동료 수" value={followers} set={setFollowers} nonnegative />
          </CheckRow>
          <CheckRow name="적" note="최고 Mind" label="적 기습 판정">
            {mindField}
            <EdgeField label="적 기습 유불리" value={surpriseEnemy.edge ?? 'none'} set={(edge) => setSurpriseEnemy({ ...surpriseEnemy, edge })} />
            <CheckField label="적 기습 D100" value={surpriseEnemy.roll} roll scored={enemyMind !== null}
              set={(roll) => setSurpriseEnemy({ ...surpriseEnemy, roll })} />
          </CheckRow>
          <p className="encounter-note">PC가 혼자이고 동료가 있으면 동료마다 Stealth −10.{stealthTarget !== null && ` 적용 Skill ${stealthTarget}.`}</p>
          {surprise && (
            <div className="verdict" role="status" aria-label="기습 결과">
              <b>{surprise.winner === 'pc' ? '기습 성공 · PC 측 선공'
                : failedSurprise ? '기습 실패 · Initiative 판정으로' : labels[surprise.winner]}</b>
              <p className="encounter-note">{surprise.reason}</p>
              {surprise.winner === 'pc' && <p className="encounter-note">PC 측 첫 공격 +20.</p>}
              {failedSurprise && <p className="encounter-note">다음 Initiative의 Perception −20.</p>}
              {!notes && <CriticalEffect skill="Stealth" check={surprisePC} />}
            </div>
          )}
          {surprise && surprisePC && double(<CriticalEffect skill="Stealth" check={surprisePC} />, stealth.growthRecorded, <EncounterCriticalRecord skill="Stealth" check={surprisePC} recorded={stealth.growthRecorded} onRecord={() => commit(() => {
            setStealth({ ...stealth, growthRecorded: true });
            record('Stealth', surprisePC);
          })} />)}
        </div>
      )}
      {showInitiative && (
        <div className="encounter-check" role="group" aria-label="Initiative · Perception 대 Mind">
          <h4>Initiative · Perception 대 Mind</h4>
          <CheckRow name="PC" note="최고 Perception" label="PC Initiative 판정">
            <CheckField label="PC 최고 Perception" value={perception.skill} set={(skill) => setPerception({ ...perception, skill })} />
            <EdgeField label="PC Initiative 유불리" value={initiativeEdge} set={(edge) => setPerception({ ...perception, edge })} />
            <CheckField label="PC Initiative D100" value={perception.roll} roll scored={initiativeTarget !== null}
              set={(roll) => setPerception(changeCriticalRoll(perception, roll))} />
            <label className="encounter-option">
              <input type="checkbox" checked={quick} onChange={(event) => setQuick(event.target.checked)} /> Quick 무기 +10
            </label>
          </CheckRow>
          <CheckRow name="적" note="최고 Mind" label="적 Initiative 판정">
            {failedSurprise ? <span className="check-row-score">{enemyMind}</span> : mindField}
            <EdgeField label="적 Initiative 유불리" value={initiativeEnemy.edge ?? 'none'} set={(edge) => setInitiativeEnemy({ ...initiativeEnemy, edge })} />
            <CheckField label="적 Initiative D100" value={initiativeEnemy.roll} roll scored={enemyMind !== null}
              set={(roll) => setInitiativeEnemy({ ...initiativeEnemy, roll })} />
          </CheckRow>
          {initiativeRules.notes.length > 0 && <p className="encounter-note">{initiativeRules.notes.join(' / ')}</p>}
          {initiativeTarget !== null && (quick || failedSurprise || initiativeRules.fixed.length > 0) && <p className="encounter-note">보정된 Perception {initiativeTarget}.</p>}
          {initiative && (
            <div className="verdict" role="status" aria-label="Initiative 결과">
              <b>{labels[initiative.winner]}</b>
              <p className="encounter-note">{initiative.reason}</p>
              {!notes && <CriticalEffect skill="Initiative" check={initiativePC} />}
            </div>
          )}
          {initiative && initiativePC && double(<CriticalEffect skill="Initiative" check={initiativePC} />, perception.growthRecorded, <EncounterCriticalRecord skill="Perception" check={initiativePC} recorded={perception.growthRecorded} onRecord={() => commit(() => {
            setPerception({ ...perception, growthRecorded: true });
            record('Perception', initiativePC, 'Initiative');
          })} />)}
        </div>
      )}
      <div className="encounter-foot">
      {play && <TogglePanel className="encounter-adjust" label="조우 보정" badge={[alertActive, fearLoss > 0].filter(Boolean).length || undefined}>{traitOptions}</TogglePanel>}
      <div className="encounter-links">
        <XRef id="surprise">기습</XRef>
        <XRef id="initiative">Initiative</XRef>
        {fearLoss > 0 && <XRef id="frightening-horrifying">공포 특성</XRef>}
        {fearLoss > 0 && <XRef id="p-sanity">Sanity 손실 처리</XRef>}
      </div>
      </div>
    </section>
  );
}
