import { DiceSlot } from './ui/DiceSlot';
import { useDiceTray } from '../lib/dice-tray';
import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { tableById } from '../content';
import { rollDie, type RollResult } from '../lib/dice';
import { forceOpeningBonus, lockpickDifficulty, LOCK_THRESHOLDS, NET_TRAP, TRAP_DAMAGE, trapInvestigation,
  type Detection, type DoorInvestigation, type LockOutcome as Outcome, type LockTarget, type TrapInvestigationProgress, type TrapMethod } from '../lib/lock-trap';
import { readOracleValue } from '../lib/oracle';
import { usePlayCharacter } from '../lib/play-character';
import { pcCheckModifiers } from '../lib/play-check-modifiers';
import { PlayDraftScope, usePlayDraftScope, usePlayDraftState, usePlayRoll, usePlayRollField, usePlayRollInput } from '../lib/play-draft';
import type { PlayRollDetails } from '../lib/play-roll-history';
import { matchingGear, type GearLedger } from '../lib/play-inventory';
import { useGearEffects } from '../lib/play-gear-effects';
import { skillBreakdown } from '../lib/play-skill';
import { XRef } from './bits';
import { PerkNote } from './PerkNote';
import { PhysicalSkillRoll, skillCheckSucceeded } from './PhysicalSkillRoll';
import { TensionTool, type TensionDie, type TensionResult } from './TensionTool';
import '../styles/lock-trap.css';
import { RollButton } from './RollButton';
import { PhysicalDiceRoll } from './PhysicalDiceRoll';
import { pcDamageSplit, pcDamageText, type PcDamageSplit } from '../lib/pc-damage';
import { NO_MASTERY_RULES, trapAvoidance } from '../lib/mastery-rules';
import { ChoiceButtons } from './ChoiceButtons';

/** Core p.212: Thieves’ Toolkit, required to disarm traps, gives +5 to Thievery. */
const TOOLKIT_BONUS = 5;

const TARGETS = { door: '문', container: '용기', environment: '환경 함정' } as const;

export interface PlayLockReport {
  text: string;
  opened: boolean;
  lockpicks: number;
  xp: number;
  pendingTension: PendingForce | null;
  investigation: DoorInvestigation;
  /** A triggered trap's damage and costs, as a line for the paper sheet (empty when there are none). */
  trapSheet: string;
}

type PendingForce = { attempt: string; scope: string };
interface OpeningResult { opened: boolean; pickFailures: number; forceFailures: number; pendingTension: PendingForce | null }
const EMPTY_OPENING_RESULT: OpeningResult = { opened: false, pickFailures: 0, forceFailures: 0, pendingTension: null };
type TrapReport = { text: string; xp: number; progress: TrapInvestigationProgress | null; sheet: string };
const EMPTY_TRAP_REPORT: TrapReport = { text: '', xp: 0, progress: null, sheet: '' };

interface EmbeddedLock {
  target: LockTarget;
  onReport: (result: PlayLockReport) => void;
  renderTension: (attempt: string) => ReactNode;
  tensionReady: (attempt: string) => boolean;
  nextTension?: TensionDie;
  resume?: DoorInvestigation;
  gearLedger?: GearLedger;
}

export function LockTrapTool({ embedded }: { embedded?: EmbeddedLock } = {}) {
  const id = useId();
  const [target, setTarget] = useState<LockTarget>('door');
  const [revision, setRevision] = useState(0);

  return (
    <section className="lock-trap-tool" aria-labelledby={`${id}-title`}>
      <div className="lock-trap-head">
        {embedded ? <h4 id={`${id}-title`}>{TARGETS[embedded.target]} 조사</h4> : <h2 id={`${id}-title`}>문·용기·함정 판정</h2>}
        {!embedded && <button type="button" className="btn ghost" onClick={() => setRevision(revision + 1)}>새 대상</button>}
      </div>
      {!embedded && <div className="seg lock-trap-targets" role="group" aria-label="조사할 대상">
        {(Object.keys(TARGETS) as LockTarget[]).map((value) => (
          <button key={value} type="button" aria-pressed={target === value} onClick={() => setTarget(value)}>{TARGETS[value]}</button>
        ))}
      </div>}
      <LockTrapCase key={`${embedded?.target ?? target}:${revision}`} target={embedded?.target ?? target} embedded={embedded} />
      <div className="lock-trap-links"><XRef id="locks-traps">자물쇠와 함정 규칙</XRef></div>
    </section>
  );
}

function LockTrapCase({ target, embedded }: { target: LockTarget; embedded?: EmbeddedLock }) {
  const resume = embedded?.resume;
  const [detection, setDetection] = usePlayDraftState<Detection>('lock-detection', resume?.detection ?? '');
  const [touched, setTouched] = usePlayDraftState('lock-touched', resume?.touched ?? false);
  const [trapRaw, setTrapRaw] = usePlayDraftState('lock-trap-roll', resume?.trapRoll == null ? '' : String(resume.trapRoll));
  const [lockRaw, setLockRaw] = usePlayDraftState('lock-locked-roll', resume?.lockRoll == null ? '' : String(resume.lockRoll));
  const [disarmed, setDisarmed] = usePlayDraftState('lock-disarmed', resume?.trapResolved ?? false);
  const [openedUnlocked, setOpenedUnlocked] = usePlayDraftState('lock-opened-unlocked', false);
  const [investigation, setInvestigation] = usePlayDraftState('lock-investigation', 0);
  const [locks, setLocks] = usePlayDraftState('lock-check-revision', 0);
  const [trapReport, setTrapReport] = useState<TrapReport>(resume
    ? { text: resume.trapResolved ? '함정 처리 완료' : '', xp: 0, progress: resume.trap, sheet: '' } : EMPTY_TRAP_REPORT);
  const [openingReport, setOpeningReport] = useState<OpeningResult | null>(null);
  const trapInput = useRef<HTMLInputElement>(null);
  const trapDie = readOracleValue(trapRaw.trim(), 10);
  const lockDie = readOracleValue(lockRaw.trim(), 20);
  const environment = target === 'environment';
  const trap = trapInvestigation(target, detection, touched, trapDie);
  const locked = environment || lockDie === null ? null : lockDie >= LOCK_THRESHOLDS[target];
  const canOpen = trap === 'clear' || disarmed;
  const unlocked = !environment && canOpen && locked === false;
  const reportCallback = embedded?.onReport;
  const opened = unlocked && openedUnlocked || canOpen && locked === true && !!openingReport?.opened;
  const openingPending = canOpen && locked === true && openingReport === null;
  const opening = canOpen && locked === true && openingReport ? openingReport : EMPTY_OPENING_RESULT;
  const { pickFailures, forceFailures, pendingTension } = opening;
  const lockpicks = Math.max(0, pickFailures - (resume?.pickFailures ?? 0));
  const xp = ((trap === 'spotted' || trap === 'triggered') ? trapReport.xp : 0) + (opened && locked ? 10 : 0);
  const trapSheet = trap === 'spotted' || trap === 'triggered' ? trapReport.sheet : '';
  const text = [
    trap === 'spotted' || trap === 'triggered' ? trapReport.text || (trap === 'spotted' ? '함정 발견' : '함정 발동') : trap === 'clear' ? '함정 없음' : '',
    opened ? `${TARGETS[target]} 개방` : locked === true ? `${TARGETS[target]} 잠김` : locked === false ? `${TARGETS[target]} 잠기지 않음` : '',
  ].filter(Boolean).join(' · ');
  useEffect(() => {
    if (openingPending) return;
    reportCallback?.({ text, opened, lockpicks, xp, pendingTension, trapSheet, investigation: {
      detection, touched, trapRoll: trapDie, lockRoll: lockDie, trapResolved: disarmed,
      trap: trapReport.progress, pickFailures, forceFailures,
    } });
  }, [reportCallback, text, opened, lockpicks, xp, pendingTension, trapSheet, openingPending, detection, touched, trapDie, lockDie, disarmed, trapReport.progress, pickFailures, forceFailures]);

  const resetResponses = () => {
    setInvestigation((previous) => previous + 1);
    setTrapReport(EMPTY_TRAP_REPORT);
    setOpeningReport(null);
    setOpenedUnlocked(false);
  };
  const applyDetection = (value: Detection) => {
    setDetection(value);
    setTouched(false);
    setTrapRaw('');
    setDisarmed(false);
    resetResponses();
  };

  return (
    <>
      <section className="lock-trap-step" aria-label="대상 조사">
        <h3>조사</h3>
        {environment && <p>이벤트 등으로 환경 함정이 있는 장소에서 조사합니다.</p>}
        <div className="lock-trap-fields">
          {resume?.detection ? <p className="lock-trap-note">저장한 탐지 판정 · {resume.detection === 'success' ? '성공' : '실패'}</p> : <>
            <RollCheck label="탐지" skill="Perception" randomDifficulty onResult={applyDetection} />
            <div className="lock-trap-links"><XRef id="t-difficulty">탐지 난이도 D8</XRef></div>
          </>}
          {trap === 'choose' && (
            <div className="lock-trap-wide lock-trap-choices">
              <p>대상을 그대로 두거나 건드려 함정 여부를 확인할 수 있습니다.</p>
              <button type="button" className="btn ghost" onClick={() => {
                setTouched(true);
                requestAnimationFrame(() => { if (!trapInput.current?.closest('[data-roll-channel]')) trapInput.current?.focus(); });
              }}>대상 건드리기</button>
            </div>
          )}
          {!environment && (detection === 'success' || touched) && (resume?.trapRoll != null ?
            <p className="lock-trap-note">저장한 함정 여부 D10 · {resume.trapRoll}</p> : (
            <TrapRoll label="함정 여부 D10" sides={10} value={trapRaw} inputRef={trapInput} confirm={!!embedded} onChange={(value) => {
              setTrapRaw(value);
              setDisarmed(false);
              resetResponses();
            }} />
          ))}
          {!environment && (resume?.lockRoll != null ? <p className="lock-trap-note">저장한 잠김 여부 D20 · {resume.lockRoll}</p> : <TrapRoll label="잠김 여부 D20" sides={20} value={lockRaw} confirm={!!embedded} onChange={(raw) => {
            setLockRaw(raw);
            setLocks((previous) => previous + 1);
            setOpenedUnlocked(false);
            setOpeningReport(null);
          }} />)}
        </div>
        <p className="lock-trap-status" role="status">
          {trap === 'clear' && <span>함정 없음</span>}
          {trap === 'spotted' && <span>함정 발견</span>}
          {trap === 'triggered' && <span>함정 발동</span>}
          {locked !== null && <span>{TARGETS[target]} {locked ? '잠김' : '잠기지 않음'}</span>}
        </p>
      </section>
      {resume?.trapResolved && <p className="lock-trap-note">앞서 확인한 함정 처리를 마쳤습니다.</p>}
      {!resume?.trapResolved && (trap === 'spotted' || trap === 'triggered') && (
        <PlayDraftScope name={`trap-${investigation}`}>
          <TrapResponse key={`${trap}:${investigation}`} environment={environment} known={trap === 'spotted'} confirm={!!embedded}
            resume={resume?.trap} onDisarmed={setDisarmed} onReport={embedded ? setTrapReport : undefined} />
        </PlayDraftScope>
      )}
      {!environment && canOpen && locked === true && <PlayDraftScope name={`opening-${investigation}-${locks}`}>
        <LockResponse key={`${trap}:${investigation}:${locks}`} container={target === 'container'} embedded={embedded}
          onReport={embedded ? setOpeningReport : undefined} attemptKey={`${investigation}-${locks}`} />
      </PlayDraftScope>}
      {unlocked && <p className="lock-trap-note">{openedUnlocked ? `${TARGETS[target]} 열림` : '잠기지 않아 바로 열 수 있습니다.'}</p>}
      {embedded && unlocked && !openedUnlocked && <div className="lock-trap-links">
        <button type="button" className="btn ghost" onClick={() => setOpenedUnlocked(true)}>{TARGETS[target]} 열기</button>
      </div>}
      {!embedded && target === 'container' && unlocked && (
        <div className="lock-trap-links"><XRef id="t-deep-search">깊은 수색으로 찾은 용기를 열었을 때</XRef></div>
      )}
    </>
  );
}

function TrapRoll({ label, sides, value, inputRef, onChange, confirm = false }: {
  label: string;
  sides: number;
  value: string;
  inputRef?: Ref<HTMLInputElement>;
  onChange: (value: string) => void;
  confirm?: boolean;
}) {
  const id = useId();
  const key = `trap:${label}`;
  const [draft, setDraft] = usePlayRollInput(key, null);
  const [submittedInvalid, setSubmittedInvalid] = useState(false);
  const commitRoll = usePlayRoll();
  const input = usePlayRollField(key, label, `D${sides}`, readOracleValue(value, sides) !== null && !draft);
  const tray = useDiceTray();
  const field = confirm ? draft ?? value : value;
  const invalid = submittedInvalid || field.trim() !== '' && readOracleValue(field.trim(), sides) === null;
  const apply = (roll: number, source: PlayRollDetails['source']) => {
    commitRoll(() => onChange(String(roll)), { label, dice: `D${sides}`, value: String(roll), source, field: input['data-play-roll-field'] });
    setDraft(null);
    setSubmittedInvalid(false);
  };
  const contents = <>
    <input id={id} ref={inputRef} {...(confirm ? input : {})} inputMode="numeric" autoComplete="off"
      placeholder={`1–${sides}`} value={field} aria-invalid={invalid || undefined}
      aria-describedby={invalid ? `${id}-error` : undefined} onChange={(event) => {
        if (confirm) setDraft(event.target.value);
        else onChange(event.target.value);
        setSubmittedInvalid(false);
      }} />
    {confirm && <button type="submit" className="btn ghost" aria-label={`${label} 확인`}>확인</button>}
    <RollButton aria-label={`${label} 굴리기`} onClick={() => apply(rollDie(sides), 'app')} />
  </>;
  const entry = (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {confirm ? <form className="lock-trap-roll" data-play-roll noValidate onSubmit={(event) => {
        event.preventDefault();
        const roll = readOracleValue(field.trim(), sides);
        if (roll === null) setSubmittedInvalid(true);
        else apply(roll, 'manual');
      }}>{contents}</form> : <div className="lock-trap-roll">{contents}</div>}
      {invalid && <span id={`${id}-error`} className="field-err">{sides} 이하의 양의 정수를 입력하세요.</span>}
    </div>
  );
  if (!tray || !confirm) return entry;
  return <div className="dice-row"><span className="dice-row-name">{label}</span>
    <DiceSlot field={input} value={readOracleValue(value, sides) === null ? undefined : value}>{entry}</DiceSlot></div>;
}

function TrapResponse({ environment, known, onDisarmed, onReport, confirm, resume }: {
  environment: boolean;
  known: boolean;
  onDisarmed: (resolved: boolean) => void;
  onReport?: (result: TrapReport) => void;
  confirm: boolean;
  resume?: TrapInvestigationProgress | null;
}) {
  const [kind, setKind] = usePlayDraftState('kind', resume?.kind == null ? '' : String(resume.kind));
  const [method, setMethod] = usePlayDraftState<TrapMethod>('method', resume?.method ?? '');
  const [result, setResult] = usePlayDraftState<Outcome | null>('result', resume?.result ?? null);
  const [avoided, setAvoided] = usePlayDraftState<Outcome | null>('avoided', resume?.avoided ?? null);
  const [attempt, setAttempt] = usePlayDraftState('check-attempt', 0);
  const roll = readOracleValue(kind.trim(), 10);
  const row = tableById.get('t-traps')?.rows.find((item) => item.min === roll);
  const triggered = !known || method === 'trigger' || result === 'failure';
  const [consequence, setConsequence] = useState('');
  // Wraith “Hard to Hit” may swap Dodge for Acrobatics, and “Spatial Awareness” adds +20 to Acrobatics against traps (p.56).
  const pc = usePlayCharacter();
  const avoidance = trapAvoidance(pc?.mastery ?? NO_MASTERY_RULES, row?.cols?.avoid ?? 'Skill');
  const [avoidChoice, setAvoidChoice] = usePlayDraftState('avoid-skill', '');
  const avoidSkill = avoidance.options.includes(avoidChoice) ? avoidChoice : avoidance.options[0];
  const avoidBonus = avoidance.bonus(avoidSkill);
  const avoidNote = [avoidSkill !== row?.cols?.avoid && 'Hard to Hit', avoidBonus && `Spatial Awareness +${avoidBonus}`].filter(Boolean).join(' · ');
  const xp = result === 'success' && method === 'disarm' ? 10 : 0;
  // The trap's name only: its description mentions numbers ("Exhaustion +1") the desk would otherwise read as changes.
  const name = row?.ko.split(' — ')[0] ?? '';
  const text = xp > 0 ? '함정 해제'
    : result === 'success' && method === 'bypass' ? '함정 우회'
      : avoided && row ? `함정 ${avoided === 'success' ? '회피 성공' : ['회피 실패', name, consequence].filter(Boolean).join(' · ')}` : '';
  const sheet = avoided === 'failure' && consequence ? `함정 · ${name} · ${consequence}` : '';
  useEffect(() => { onReport?.({ text, xp, sheet, progress: { kind: roll, method, result, avoided } }); }, [onReport, text, xp, sheet, roll, method, result, avoided]);
  const clearChoice = () => {
    setConsequence('');
    setAttempt((previous) => previous + 1);
    setResult(null);
    setAvoided(null);
    onDisarmed(false);
  };
  const applyResponse = (value: Outcome) => {
    setResult(value);
    onDisarmed(value === 'success' && method === 'disarm');
  };
  const applyAvoidance = (value: Outcome) => {
    setAvoided(value);
    onDisarmed(true);
  };

  return (
    <section className="lock-trap-step" aria-label="함정 처리">
      <h3>함정 처리</h3>
      <div className="lock-trap-fields">
        {resume?.kind != null ? <p className="lock-trap-note">저장한 함정 종류 D10 · {resume.kind}</p> : <TrapRoll label="함정 종류 D10" sides={10} value={kind} confirm={confirm} onChange={(value) => {
          setKind(value);
          setMethod('');
          clearChoice();
        }} />}
        <div className="lock-trap-links"><XRef id="t-traps">함정 표 열기</XRef></div>
      </div>
      {row && (
        <>
          <p className="lock-trap-note"><b>{row.cols?.avoid}</b> · {row.ko}</p>
          {known && (
            <ChoiceButtons className="lock-trap-select" label="함정 처리 방법" value={method} disabled={resume?.result != null}
              onChange={(next) => { setMethod(next); clearChoice(); }} options={[
                { value: 'disarm', label: '해제' },
                ...(environment ? [{ value: 'bypass' as const, label: '우회' }] : []),
                { value: 'trigger', label: '고의 발동' },
              ]} />
          )}
          {avoidance.options.length > 1 && (method === 'bypass' || triggered) && <ChoiceButtons className="lock-trap-select" label="회피 Skill" value={avoidSkill}
            disabled={avoided !== null || method === 'bypass' && result !== null} onChange={setAvoidChoice}
            options={avoidance.options.map((value) => ({ value, label: value === 'Acrobatics' ? 'Acrobatics (Hard to Hit)' : value }))} />}
          {(method === 'disarm' || method === 'bypass') && (
            <>
              {method === 'disarm'
                ? <p className="lock-trap-links">Thieves’ Toolkit을 사용해 Thievery +5로 판정 <XRef id="t-difficulty">해제 난이도 D8</XRef></p>
                : <p>{avoidSkill} +{20 + avoidBonus}으로 우회 판정{avoidNote && ` · ${avoidNote}`}</p>}
              <RollCheck key={attempt} slot={String(attempt)} label={method === 'disarm' ? '해제' : '우회'}
                skill={method === 'disarm' ? 'Thievery' : avoidSkill} randomDifficulty={method === 'disarm'}
                modifier={method === 'bypass' ? 20 + avoidBonus : TOOLKIT_BONUS} readOnly={result !== null} onResult={applyResponse} />
            </>
          )}
          {result === 'success' && method === 'disarm' && <p className="lock-trap-note" role="status">함정 해제 · XP +10</p>}
          {result === 'success' && method === 'bypass' && (
            <p className="lock-trap-note" role="status">우회 성공. 문을 조사하거나 출구로 이동할 수 있습니다. 수색이나 다른 물체를 건드리면 함정이 발동합니다. 같은 함정을 다시 우회할 때는 Effortless(+20)입니다.</p>
          )}
          {triggered && (
            <>
              <p>함정 발동 · {avoidSkill} {known ? '+20으로' : '탐지 보정 없이'} 회피 판정{avoidNote && ` · ${avoidNote}`}</p>
              <RollCheck key={`${attempt}-${avoidSkill}`} slot={String(attempt)} label="회피" skill={avoidSkill} modifier={(known ? 20 : 0) + avoidBonus}
                readOnly={avoided !== null} onResult={applyAvoidance} />
              {avoided && (
                <div className="lock-trap-note" role="status">
                  <p>{avoided === 'success' ? '회피 성공. 발동한 함정은 해제됩니다.' : '회피 실패. 위의 함정 효과를 적용한 뒤 함정은 해제됩니다.'}</p>
                  {avoided === 'failure' && row.next?.map(({ id: ref }) => <XRef key={ref} id={ref} />)}
                </div>
              )}
              {avoided === 'failure' && roll !== null && <PlayDraftScope name={`trap-consequence-${attempt}`}>
                <TrapConsequence kind={roll} onChange={setConsequence} />
              </PlayDraftScope>}
            </>
          )}
        </>
      )}
    </section>
  );
}

type TrapRoll = RollResult & { split?: PcDamageSplit };

/** A failed avoidance: the trap's damage (dice added together, no Armor) and, for the net, the Exhaustion of getting free. */
function TrapConsequence({ kind, onChange }: { kind: number; onChange: (text: string) => void }) {
  const pc = usePlayCharacter();
  const damage = TRAP_DAMAGE[kind];
  const [hit, setHit] = usePlayDraftState<TrapRoll | null>('damage', null);
  const [net, setNet] = usePlayDraftState<RollResult | null>('net-attempts', null);
  const damageText = hit && damage ? pcDamageText(`${damage.type} 피해 ${hit.total}`, hit.split) : '';
  const netText = net ? `그물 탈출 ${net.total}회 시도 · Exhaustion +${net.total}` : '';
  const text = [netText, damageText].filter(Boolean).join(' · ');
  useEffect(() => { onChange(text); }, [onChange, text]);
  if (!damage) return null;
  return (
    <div className="lock-trap-consequence">
      {kind === NET_TRAP && <>
        <PhysicalDiceRoll label="그물이 끊어질 때까지 시도 횟수" dice="D6" value={net ?? undefined} onValue={setNet}
          resultText={({ total }) => `Exhaustion +${total}`} />
        <p className="lock-trap-note">다른 캐릭터가 도와 빠져나오면 Exhaustion이 오르지 않습니다. 그때는 이 굴림을 비워 두세요.</p>
      </>}
      <PhysicalDiceRoll label={damage.when ? `${damage.when} 받는 피해` : '받는 피해'} dice={damage.dice} value={hit ?? undefined}
        resultText={({ total }) => `${damage.type} 피해 ${total} · Armor 무시`}
        onValue={(next) => {
          const split = pcDamageSplit(next.total, pc, hit?.split?.toughness ?? 0, damage.type);
          setHit(split ? { ...next, split } : next);
        }} />
    </div>
  );
}

function RollCheck({ label, skill, randomDifficulty, modifier, slot = 'main', readOnly, onResult }: {
  label: string;
  skill: string;
  randomDifficulty?: boolean;
  modifier?: number;
  slot?: string;
  readOnly?: boolean;
  onResult: (result: Outcome) => void;
}) {
  return (
    <div className="lock-trap-physical lock-trap-wide">
      <PhysicalSkillRoll label={`${label} 판정`} skill={skill} randomDifficulty={randomDifficulty} modifier={modifier}
        slot={slot === 'main' ? `check-${label}` : `check-${label}-${slot}`} readOnly={readOnly}
        onResult={(result) => onResult(skillCheckSucceeded(result) ? 'success' : 'failure')} />
    </div>
  );
}

function LockResponse({ container, embedded, onReport, attemptKey }: {
  container: boolean;
  embedded?: EmbeddedLock;
  onReport?: (result: OpeningResult) => void;
  attemptKey: string;
}) {
  const scope = usePlayDraftScope();
  const [method, setMethod] = usePlayDraftState('method', 'pick');
  const [opened, setOpened] = usePlayDraftState('opened', false);
  const [pickFailures, setPickFailures] = usePlayDraftState('pick-failures', embedded?.resume?.pickFailures ?? 0);
  const [forceFailures, setForceFailures] = usePlayDraftState('force-failures', embedded?.resume?.forceFailures ?? 0);
  const carriesCrowbar = useGearEffects().crowbar;
  // A worn ring property: Athletics +20 when breaking down a door (not a container).
  const wearer = usePlayCharacter();
  const doorRing = container ? 0 : wearer?.gearRules.situational.doorForce ?? 0;
  const forceBonus = (failures: number) => forceOpeningBonus(failures, crowbar) + doorRing;
  const [crowbar, setCrowbar] = usePlayDraftState('crowbar', carriesCrowbar);
  const [forceResult, setForceResult] = usePlayDraftState<Outcome | null>('force-result', null);
  const [standaloneTension, setStandaloneTension] = usePlayDraftState<Record<number, TensionResult>>('force-tension', {});
  const openingMethod = useRef<HTMLButtonElement>(null);
  const tensionHeading = useRef<HTMLHeadingElement>(null);
  const attempt = `${attemptKey}-${forceFailures + 1}`;
  const tension = standaloneTension[forceFailures] ?? null;
  const tensionReady = !forceResult || (embedded ? embedded.tensionReady(attempt) : tension !== null);
  const openedReport = opened && tensionReady;
  const completedForceFailures = forceFailures + (forceResult === 'failure' && tensionReady ? 1 : 0);
  useEffect(() => {
    onReport?.({ opened: openedReport, pickFailures, forceFailures: completedForceFailures,
      pendingTension: tensionReady ? null : { attempt, scope } });
  }, [onReport, openedReport, pickFailures, completedForceFailures, tensionReady, attempt, scope]);
  const applyPick = (value: Outcome) => {
    if (value === 'success') setOpened(true);
    else setPickFailures((previous) => previous + 1);
  };
  const applyForce = (value: Outcome) => {
    setForceResult(value);
    if (value === 'success') setOpened(true);
    if (!document.activeElement?.closest('.play-dock')) {
      requestAnimationFrame(() => tensionHeading.current?.focus({ preventScroll: true }));
    }
  };

  return (
    <section className="lock-trap-step" aria-label="잠긴 대상 열기">
      <h3>잠긴 대상 열기</h3>
      {openedReport && <p className="lock-trap-note" role="status">개방 성공 · XP +10</p>}
      {openedReport && container && <PerkNote perk="Lucky Find">용기를 열 때마다 D20₵을 얻습니다.</PerkNote>}
      {!embedded && openedReport && container && (
        <div className="lock-trap-links"><XRef id="t-deep-search">깊은 수색으로 찾은 용기 보상</XRef></div>
      )}
      {embedded && !container && !opened && (!forceResult || tensionReady) && <OpeningComparison
        pickBonus={lockpickDifficulty(pickFailures)} forceBonus={forceBonus(completedForceFailures)}
        crowbar={crowbar} nextTension={embedded.nextTension} ledger={embedded.gearLedger} />}
      {!opened && !forceResult && (
        <ChoiceButtons className="lock-trap-select" label="개방 방법" value={method} focusRef={openingMethod} onChange={setMethod} options={[
          { value: 'pick', label: '자물쇠 따기' }, { value: 'force', label: '강제 개방' },
        ]} />
      )}
      {method === 'pick' && (
        <>
          {!opened && <p>Lockpick을 사용해 Thievery +{lockpickDifficulty(pickFailures)}로 판정합니다. Thieves’ Toolkit의 +{TOOLKIT_BONUS}가 자물쇠 따기에도 붙는지는 원문에 명시되어 있지 않습니다.</p>}
          {pickFailures > 0 && <p className="lock-trap-note" role="status">Lockpick 파손 {pickFailures}개 · 재시도 난이도 한 단계 완화(최대 +30)</p>}
          <RollCheck label="자물쇠 따기" skill="Thievery" modifier={lockpickDifficulty(pickFailures)} readOnly={opened} onResult={applyPick} />
        </>
      )}
      {!opened && method === 'force' && !forceResult && (
        <>
          <label className="lock-trap-check"><input type="checkbox" checked={crowbar} onChange={(event) => setCrowbar(event.target.checked)} /> Crowbar 사용 (+10)</label>
          <p role="status">{forceFailures + 1}번째 시도 · Athletics +{forceBonus(forceFailures)}{doorRing > 0 && ` (착용 반지 문 부수기 +${doorRing} 포함)`}</p>
        </>
      )}
      {method === 'force' && <RollCheck key={attempt} slot={attempt} label="강제 개방" skill="Athletics"
        modifier={forceBonus(forceFailures)} readOnly={forceResult !== null} onResult={applyForce} />}
      {forceResult && (
        <section className="lock-trap-step" aria-label="강제 개방 시도의 긴장 주사위">
          <h4 ref={tensionHeading} tabIndex={-1}>{forceFailures + 1}번째 시도의 긴장 주사위</h4>
          {forceResult === 'failure' && (
            <p>강제 개방 실패. 긴장 주사위 처리 후 Athletics +{forceOpeningBonus(forceFailures + 1, crowbar)}로 재시도할 수 있습니다.</p>
          )}
          {embedded ? embedded.renderTension(attempt) : <TensionTool key={attempt}
            initialSides={standaloneTension[forceFailures - 1]?.nextDie} value={tension}
            onResult={(result) => setStandaloneTension((previous) => ({ ...previous, [forceFailures]: result }))} />}
          {forceResult === 'failure' && tensionReady && (
            <div className="lock-trap-links">
              <button type="button" className="btn ghost" onClick={() => {
                setForceFailures(forceFailures + 1);
                setForceResult(null);
                requestAnimationFrame(() => openingMethod.current?.focus());
              }}>다음 시도</button>
            </div>
          )}
        </section>
      )}
    </section>
  );
}

function OpeningComparison({ ledger, pickBonus, forceBonus, crowbar, nextTension }: {
  ledger?: GearLedger; pickBonus: number; forceBonus: number; crowbar: boolean; nextTension?: TensionDie;
}) {
  const pc = usePlayCharacter();
  const score = (skill: 'Thievery' | 'Athletics', bonus: number) => {
    const rules = pcCheckModifiers(pc, skill);
    const value = skillBreakdown(pc?.skill(skill) ?? '', [], [{ label: '개방 보정', value: bonus }, ...rules.fixed]);
    return `${skill}${bonus ? ` +${bonus}` : ''} · ${value ? `기준 ${value.total}` : '종이 시트 수치 입력'}${rules.edge === 'disadvantage' ? ' · 불리' : ''}`;
  };
  const stock = (name: string) => {
    const known = ledger ? matchingGear(ledger, name) : [];
    return known.length ? `${name} 장부 ${known.reduce((total, item) => total + item.count, 0)}개` : `${name} 장부 미기록`;
  };
  return (
    <section className="lock-opening-comparison" aria-label="잠긴 문 선택지 비교">
      <dl>
        <div><dt>자물쇠 따기</dt><dd>{score('Thievery', pickBonus)}</dd><dd>{stock('Lockpick')} · 필요 1개 · 실패 시 파손</dd></div>
        <div><dt>강제 개방</dt><dd>{score('Athletics', forceBonus)}</dd><dd>시도마다 긴장 주사위{nextTension ? ` D${nextTension}` : ''} · 실패 후 +20</dd>
          {!crowbar && <dd>{stock('Crowbar')} · 사용하면 +10</dd>}</div>
        <div><dt>나중에 열기</dt><dd>현재 조사 기록을 저장 · 추가 굴림 없음</dd></div>
      </dl>
    </section>
  );
}
