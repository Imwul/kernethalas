import { CheckRow } from './ui/CheckRow';
import { DiceSlot } from './ui/DiceSlot';
import { useDiceTray } from '../lib/dice-tray';
import { useContext, useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { EdgeToggle } from './EdgeToggle';
import { pcCheckModifiers } from '../lib/play-check-modifiers';
import { procById } from '../content';
import { d100FromValue, resolveCheck, resolveOpposed, type Edge } from '../lib/dice';
import { resolvePhysicalAttack, type AttackDefenseMode, type PhysicalAttackResult } from '../lib/attack-defense';
import { readOracleValue } from '../lib/oracle';
import { usePlayCharacter } from '../lib/play-character';
import { usePlayDraft, usePlayDraftScope, usePlayDraftState, usePlayRoll, type usePlayRollField, useLiveRollField } from '../lib/play-draft';
import { AttackCheckKey, OpeningAttackContext, useCarriedAttackEffects } from './AttackFollowUps';
import { EnemyTurnsContext, pcActed, pcReacted } from '../lib/enemy-turns';
import { isSkillDouble } from '../lib/skill-criticals';
import { isGrowthSkill, useRecordSkillCritical } from '../lib/skill-growth';
import { formatSkillBreakdown, skillBreakdown, type SkillModifier, type SkillTerm } from '../lib/play-skill';
import { XRef } from './bits';
import { SkillAdjustments } from './play/SkillAdjustments';
import { UNARMED_SKILL } from '../lib/play-weapons';
import { TogglePanel } from './TogglePanel';
import { ChoiceButtons } from './ChoiceButtons';

interface SideState {
  skill: string;
  rollv: string;
  edge: Edge;
  growthSkill?: string;
  growthRecorded?: boolean;
  modifiers?: SkillModifier[];
  attackSkillKind?: 'base' | 'adjusted';
}

interface CreatureAttack {
  name: string;
  combatSkill: number | null;
  /** Which side attacks is set by the combat card (PC attack or the enemy's action), not here. */
  attacking: boolean;
  /**
   * What follows the result in the same view: hit location, damage, defense and fumble rolls. `exchangeId` changes
   * whenever the dice or the outcome change, so entering new rolls starts a new exchange.
   */
  renderOutcome: (outcome: { result: PhysicalAttackResult; exchangeId: string }) => ReactNode;
  /** The PC's weapon: its Speed lowers the defender's Combat Skill, Simple adds +10 (Core pp.79, 209). */
  weapon?: { name: string; speed: number; attackBonus: number; skill: string; bonuses?: { label: string; value: number }[] };
  /** The PC parries with this weapon Skill and gains these (Weapon Master “Dedication” +10). */
  parry?: { skill: string; bonuses: { label: string; value: number }[] };
  /** Savage (p.133): the attack cannot be parried, only dodged. */
  dodgeOnly?: boolean;
  /** Dual wielding: one free Parry Reaction per round (Core p.84). */
  freeParry?: boolean;
  /** The PC aims at a Hit Location: Disadvantage on the attack (Core p.80). */
  aimDisadvantage?: boolean;
}

type SideId = 'a' | 'b' | 'pc-attack' | 'pc-defense' | 'enemy-attack' | 'enemy-defense';

const NO_REACTIONS: readonly string[] = [];
const CHECK_LABELS = { critical: '대성공', success: '성공', failure: '실패', fumble: '대실패(펌블)' } as const;
const WEAPON_SKILLS = ['Bladed Weapons', 'Bludgeoning Weapons', 'Shafted Weapons', 'Unarmed Combat & Fist Weapons'] as const;
const DEFENSE_SKILLS = ['Dodge', ...WEAPON_SKILLS] as const;
const ATTACK_LABELS = {
  hit: '공격자 명중',
  'critical-hit': 'Critical Strike',
  miss: '빗나감',
  defended: '방어 성공 → Defensive Move',
  'both-failed': '양쪽 실패',
  reroll: '다시 굴림',
} as const;

function readAdjustedSkill(raw: string): number | null {
  const value = raw.trim();
  const parsed = Number(value);
  return /^[+-]?\d+$/.test(value) && Number.isSafeInteger(parsed) ? parsed : null;
}

function Side({ label, note, s, set, rollRef, field, editableSkill, fixed, onLoadPreset, canSavePreset, children }: {
  label: string;
  /** What the score is, under the side's name. */
  note?: ReactNode;
  s: SideState;
  set: (v: Partial<SideState>) => void;
  rollRef?: Ref<HTMLInputElement>;
  field: ReturnType<typeof usePlayRollField>;
  editableSkill?: boolean;
  fixed?: SkillTerm[];
  onLoadPreset?: (value: string) => void;
  canSavePreset?: boolean;
  /** How the score was reached, on its own line under the row. */
  children?: ReactNode;
}) {
  const id = useId();
  const invalidSkill = s.skill !== '' && readAdjustedSkill(s.skill) === null;
  const invalid = s.rollv !== '' && readOracleValue(s.rollv.trim(), 100) === null;
  const changeRoll = (rollv: string) => {
    const sameRoll = readOracleValue(rollv.trim(), 100) === readOracleValue(s.rollv.trim(), 100);
    set({ rollv, growthRecorded: sameRoll && s.growthRecorded });
  };
  return (
    <CheckRow name={label} note={note} label={label}>
      <div className="field">
        <label htmlFor={`${id}-skill`}><span className="sr-only">{label} </span>수치</label>
        <input id={`${id}-skill`} value={s.skill} placeholder="예: 50"
          aria-invalid={invalidSkill || undefined} aria-describedby={invalidSkill ? `${id}-skill-error` : undefined}
          onChange={(e) => set({ skill: e.target.value })} />
      </div>
      <EdgeToggle label={<><span className="sr-only">{label} </span>유불리</>} value={s.edge} onChange={(edge) => set({ edge })} />
      <DiceSlot field={field} value={readOracleValue(s.rollv.trim(), 100) === null ? undefined : s.rollv.trim()}>
        <div className="field">
          <label htmlFor={`${id}-roll`}><span className="sr-only">{label} </span>D100</label>
          <input id={`${id}-roll`} ref={rollRef} inputMode="numeric" value={s.rollv} placeholder="1–100" {...field}
            aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-roll-error` : undefined}
            onChange={(e) => changeRoll(e.target.value)} />
          {invalid && <p className="field-err" id={`${id}-roll-error`}>1–100 사이의 정수 또는 00을 입력하세요.</p>}
        </div>
      </DiceSlot>
      {editableSkill && <SkillAdjustments label={label} skill={s.growthSkill} base={s.skill} modifiers={s.modifiers ?? []}
        fixed={fixed} onBase={(skill) => set({ skill })} onModifiers={(modifiers) => set({ modifiers })}
        onLoadPreset={onLoadPreset} canSavePreset={canSavePreset} />}
      {invalidSkill && <p className="field-err" id={`${id}-skill-error`}>보정한 Skill을 정수로 입력하세요.</p>}
      {children}
    </CheckRow>
  );
}

function HitLocation({ enemyAttacks }: { enemyAttacks: boolean }) {
  if (enemyAttacks) return (
    <><XRef id="t-hit-humanoid">PC 명중 부위 D20</XRef><XRef id="damage-to-pc">PC 받는 피해 계산</XRef></>
  );
  const tables = procById.get('p-attack')?.nodes.find(({ id }) => id === 'loc')?.tables ?? [];
  return (
    <TogglePanel className="checkcalc-hit-tables" label="적 명중 부위 표 선택">
      <div className="checkcalc-follow-ups">{tables.map((id) => <XRef key={id} id={id} />)}</div>
    </TogglePanel>
  );
}

/** Clears the dice for another attack; the scores, modifiers and defense mode stay. */
export type AttackDice = { clear: () => void };

export function CheckCalculator({ attackOnly = false, creature, ref }: { attackOnly?: boolean; creature?: CreatureAttack; ref?: Ref<AttackDice> }) {
  const play = usePlayDraft();
  const tray = useDiceTray();
  const pcCharacter = usePlayCharacter();
  const commit = usePlayRoll();
  const record = useRecordSkillCritical();
  const [mode, setMode] = useState<'single' | 'attack' | 'opposed'>('attack');
  const [enemy, setEnemy] = useState(false);
  const [inputs, setInputs] = usePlayDraftState<Partial<Record<SideId, Partial<SideState>>>>('attack-inputs', {});
  const [pcDefenseMode, setPcDefenseMode] = usePlayDraftState<AttackDefenseMode>('attack-defense-mode-pc', 'opposed');
  const [enemyDefenseMode, setEnemyDefenseMode] = usePlayDraftState<AttackDefenseMode>('attack-defense-mode-enemy', 'opposed');
  // Counts the attacks made with this calculator, so the same dice in a later attack are not taken for the earlier one.
  const [attackNumber, setAttackNumber] = usePlayDraftState('attack-number', 1);
  const attackerRoll = useRef<HTMLInputElement>(null);
  const defenseModeSelect = useRef<HTMLButtonElement>(null);
  const enemyAttacks = creature?.attacking ?? enemy;
  const trackExchange = !!play && !!creature;
  const attack = mode === 'attack';
  const defenseMode = attack ? enemyAttacks ? enemyDefenseMode : pcDefenseMode : 'opposed';
  const setDefenseMode = enemyAttacks ? setEnemyDefenseMode : setPcDefenseMode;
  const attackingRolls = defenseMode !== 'automatic';
  const defendingRolls = defenseMode === 'opposed';
  const aKey = creature ? (enemyAttacks ? 'enemy-attack' : 'pc-attack') : 'a';
  const bKey = creature ? (enemyAttacks ? 'pc-defense' : 'enemy-defense') : 'b';
  const enemySkill = creature?.combatSkill;
  const speed = !enemyAttacks ? creature?.weapon?.speed ?? 0 : 0;
  const importedSkill = enemySkill == null ? '' : String(enemySkill + (enemyAttacks ? 10 : -speed));
  // Defensive Move and Fumble results waiting for this check (Core pp.78, 85) go in without the player re-entering them.
  const checkKey = `${usePlayDraftScope()}${aKey}:${attackNumber}`;
  const carried = useCarriedAttackEffects(checkKey, enemyAttacks ? 'enemy' : 'pc', trackExchange && attack);
  // The encounter start's gift to the PC's first attack (Core p.76), spent on the first PC attack that resolves.
  const openingAttack = useContext(OpeningAttackContext);
  const opening = openingAttack && trackExchange && attack && !enemyAttacks
    && (!openingAttack.usedBy || openingAttack.usedBy === checkKey) ? openingAttack : null;
  const noRoll = { rollv: '', edge: 'none' as const };
  const pcSheet = creature ? pcCharacter : null;
  const aSkillName = inputs[aKey]?.growthSkill ?? (!enemyAttacks ? creature?.weapon?.skill : undefined) ?? pcSheet?.character.weapon;
  const dodgeOnly = enemyAttacks && !!creature?.dodgeOnly;
  const bSkillName = dodgeOnly && pcSheet ? 'Dodge' : inputs[bKey]?.growthSkill ?? pcSheet?.character.defense;
  const baseARules = pcCheckModifiers(enemyAttacks ? null : pcSheet, aSkillName || '무기 Skill');
  const aimDisadvantage = !enemyAttacks && !!creature?.aimDisadvantage;
  const aimedRules = aimDisadvantage ? { ...baseARules, edge: baseARules.edge === 'advantage' ? 'none' as const : 'disadvantage' as const } : baseARules;
  const aRules = carried.advantage.length || opening?.advantage ? { ...aimedRules, edge: aimedRules.edge === 'disadvantage' ? 'none' as const : 'advantage' as const } : aimedRules;
  const bRules = pcCheckModifiers(enemyAttacks ? pcSheet : null, bSkillName || 'Dodge', undefined, undefined, true);
  const a = { ...noRoll, skill: creature && enemyAttacks ? importedSkill : pcSheet ? pcSheet.skill(aSkillName) : attackOnly ? '' : '60',
    ...(pcSheet && !enemyAttacks && aSkillName ? { growthSkill: aSkillName } : {}), ...inputs[aKey], edge: inputs[aKey]?.edge ?? aRules.edge };
  const b = { ...noRoll, skill: creature && !enemyAttacks ? importedSkill : pcSheet ? (dodgeOnly ? pcSheet.skill('Dodge') : pcSheet.defenseSkill) : attackOnly ? '' : '50',
    ...(pcSheet && enemyAttacks && bSkillName ? { growthSkill: bSkillName } : {}), ...inputs[bKey],
    ...(dodgeOnly && pcSheet ? { growthSkill: 'Dodge' } : {}), edge: inputs[bKey]?.edge ?? bRules.edge };
  const setSide = (key: SideId, patch: Partial<SideState>) =>
    setInputs((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  // Before this marker was introduced, manually entered attack scores were already adjusted.
  const scoreKind = inputs[aKey]?.attackSkillKind ?? (inputs[aKey]?.skill !== undefined ? 'adjusted' : 'base');
  const pcAttack = trackExchange && !enemyAttacks && attackingRolls;
  const setAttacker = (patch: Partial<SideState>) => setSide(aKey, pcAttack && patch.skill !== undefined
    ? { ...patch, attackSkillKind: scoreKind } : patch);
  const aRoll = readOracleValue(a.rollv.trim(), 100);
  const bRoll = readOracleValue(b.rollv.trim(), 100);
  const simple = [...(pcAttack && creature?.weapon?.attackBonus ? [{ label: `${creature.weapon.name} Simple`, value: creature.weapon.attackBonus }] : []),
    ...(pcAttack ? creature?.weapon?.bonuses ?? [] : [])];
  // Worn gear adds to the PC's attack or defense score (a Parry defense also takes Parry gear).
  const parryGear = enemyAttacks && pcSheet && bSkillName && bSkillName !== 'Dodge' ? pcCheckModifiers(pcSheet, 'Parry').fixed : [];
  // Mindbinder “Mind Blur” (p.44): enemies attacking the PC always take −10 Combat Skill.
  const wornPenalty = enemyAttacks ? pcSheet?.gearRules.situational.enemyAttack ?? 0 : 0;
  const mindBlur = [...(enemyAttacks && pcSheet?.mastery.has('Mind Blur') ? [{ label: 'Mind Blur', value: -10 }] : []),
    ...(wornPenalty ? [{ label: '착용 장비', value: wornPenalty }] : [])];
  const aFixed = [...(pcAttack && scoreKind === 'base' ? [{ label: '공격 기본', value: 10 }] : []), ...simple, ...aRules.fixed, ...mindBlur, ...carried.attack,
    ...(opening?.bonus ? [{ label: '기습 성공 · 첫 공격', value: opening.bonus }] : [])];
  const aAdjustments = trackExchange ? skillBreakdown(a.skill, enemyAttacks ? [] : a.modifiers, aFixed) : null;
  // A worn weapon property: after dealing damage, Dodge +N until the PC's next turn.
  const dodgeAfterDamage = enemyAttacks && pcSheet && (bSkillName || 'Dodge') === 'Dodge' ? pcSheet.gearRules.situational.dodgeAfterDamage : 0;
  const [dealtDamage, setDealtDamage] = usePlayDraftState('dodge-after-damage', false);
  // Core p.76: each Reaction after the first in a round takes a cumulative −20; Brawler “Perfect Blocking Stance” makes it −10 (p.26).
  // The round's earlier defenses set the order; the player can still pick another (a Mastery Reaction counts too).
  const [pickedOrder, setReactionOrder] = usePlayDraftState<number | null>('pc-reaction-order', null);
  const turns = useContext(EnemyTurnsContext);
  const reacted = turns?.state.reactions ?? NO_REACTIONS;
  const freeParry = !!creature?.freeParry && !!bSkillName && bSkillName !== 'Dodge';
  const countedOrder = (reacted.includes(checkKey) ? reacted.indexOf(checkKey) : reacted.length) + 1 - Number(freeParry);
  const reactionOrder = pickedOrder ?? Math.max(1, countedOrder);
  const blocking = !!pcSheet?.mastery.has('Perfect Blocking Stance');
  const reactionPenalty = enemyAttacks && pcSheet && reactionOrder > 1
    ? [{ label: blocking ? `${reactionOrder}번째 반응 (Perfect Blocking Stance)` : `${reactionOrder}번째 반응`, value: -(reactionOrder - 1) * (blocking ? 10 : 20) }] : [];
  const parryBonus = enemyAttacks && creature?.parry && bSkillName === creature.parry.skill ? creature.parry.bonuses : [];
  const bFixed = enemyAttacks ? [...bRules.fixed, ...parryGear, ...parryBonus, ...reactionPenalty,
    ...(dodgeAfterDamage && dealtDamage ? [{ label: '피해 뒤 Dodge', value: dodgeAfterDamage }] : []), ...carried.defense] : carried.defense;
  const bAdjustments = trackExchange ? skillBreakdown(b.skill, enemyAttacks ? b.modifiers : [], bFixed) : null;
  const aSkill = trackExchange ? aAdjustments?.total ?? null : readAdjustedSkill(a.skill);
  const bSkill = trackExchange ? bAdjustments?.total ?? null : readAdjustedSkill(b.skill);
  // A die counts as done only once its check can be read, so the dice tray keeps pointing here while a score is missing.
  const attackField = useLiveRollField(`attack:${aKey}`, attack ? '공격자' : 'A', 'D100', aRoll !== null && aSkill !== null, true);
  const defenseField = useLiveRollField(`attack:${bKey}`, attack ? '방어자' : 'B', 'D100', bRoll !== null && bSkill !== null, true);
  const ca = aRoll === null || aSkill === null ? null : resolveCheck(d100FromValue(aRoll), aSkill, a.edge);
  const cb = bRoll === null || bSkill === null ? null : resolveCheck(d100FromValue(bRoll), bSkill, b.edge);
  const result = attack ? resolvePhysicalAttack(defenseMode, ca, cb) : null;
  const pc = enemyAttacks ? b : a;
  const pcKey = enemyAttacks ? bKey : aKey;
  const pcCheck = enemyAttacks ? defendingRolls ? cb : null : attackingRolls ? ca : null;
  const pcDouble = result && pcCheck && isSkillDouble(pcCheck.outcome) ? pcCheck.outcome : null;
  const growthSkill = pc.growthSkill ?? '';
  // New dice (or a different outcome) make a new exchange; what follows it starts over.
  const exchangeId = result && [enemyAttacks ? 'enemy' : 'pc', defenseMode, attackingRolls ? aRoll : '', defendingRolls ? bRoll : '', result.outcome,
    ...(attackNumber > 1 ? [attackNumber] : [])].join(':');
  useImperativeHandle(ref, () => ({ clear: () => {
    if (!result) return;
    setInputs((current) => Object.fromEntries(Object.entries(current).map(([key, side]) => [key, { ...side, rollv: '', growthRecorded: false }])));
    setAttackNumber((number) => number + 1);
  } }));
  // Once the check has a result, the effects that went into it are spent; later checks no longer get them.
  const resolved = !!result;
  const spend = carried.spend;
  const unspent = carried.pending;
  useEffect(() => {
    if (resolved && unspent) spend({ attack: attackingRolls, defense: defendingRolls });
  });
  const trackTurn = turns?.update;
  const defended = trackExchange && enemyAttacks && resolved && defendingRolls;
  const attacked = trackExchange && !enemyAttacks && resolved;
  useEffect(() => {
    if (defended) trackTurn?.((state) => pcReacted(state, checkKey));
    if (attacked) trackTurn?.(pcActed);
  });
  const spendOpening = opening && !opening.usedBy && resolved && attackingRolls ? opening.use : null;
  useEffect(() => { spendOpening?.(checkKey); });
  // The combat card fills in the enemy's score, so its row says where the number comes from.
  const enemyNote = creature && (enemySkill == null ? creature.name : enemyAttacks ? `CS ${enemySkill} + 공격 기본 10`
    : speed ? `CS ${enemySkill} − ${creature.weapon?.name} Speed ${speed}` : `CS ${enemySkill}`);
  const pcNote = (skill?: string) => pcSheet && (skill === UNARMED_SKILL ? 'Unarmed / Fist' : skill);
  let verdict: { t: string; d: ReactNode } | null = null;
  if (mode === 'single' && ca) verdict = { t: CHECK_LABELS[ca.outcome], d: <>
    읽은 값 <span className="readout readout-inline">{ca.read.value}</span>{ca.flippedRead ? ' (뒤집음)' : ''} / Skill {ca.skill}
  </> };
  if (result) verdict = { t: `${ATTACK_LABELS[result.outcome]}${result.attackerFumble ? ' · 공격자 펌블' : ''}`, d: result.reason };
  if (mode === 'opposed' && ca && cb) {
    const r = resolveOpposed(ca, cb);
    verdict = { t: r.winner === 'A' ? 'A 승리' : r.winner === 'B' ? 'B 승리' : r.winner === 'reroll' ? '다시 굴림' : '규칙 미정', d: r.reason };
  }
  return (
    <section className="roller checkcalc" aria-label={attackOnly ? '공격 판정 해석기' : '판정 해석기'}>
      {!attackOnly && <span className="kicker">판정 해석기</span>}
      {!attackOnly && <div className="seg" role="group" aria-label="판정 종류">
        {(
          [
            ['single', '단일 판정'],
            ['attack', '공격 판정'],
            ['opposed', '대항 판정'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
            {l}
          </button>
        ))}
      </div>}
      {attack && !creature && (
        <div className="seg" role="group" aria-label="공격하는 쪽">
          <button type="button" aria-pressed={!enemyAttacks} onClick={() => setEnemy(false)}>PC가 공격</button>
          <button type="button" aria-pressed={enemyAttacks} onClick={() => setEnemy(true)}>적이 공격</button>
        </div>
      )}
      {attack && <div className="checkcalc-defense-mode">
        <ChoiceButtons className="choice-inline" label="방어 방식" value={defenseMode} focusRef={defenseModeSelect}
          groupData={{ 'data-play-attack-field': attackField['data-play-roll-field'] }} onChange={setDefenseMode} options={[
            { value: 'opposed', label: '공격·방어 대항' },
            { value: 'unopposed', label: '능동 방어 불가 · 공격만 굴림' },
            { value: 'automatic', label: '자동 명중 · 굴림 없음' },
          ]} />
        {defenseMode === 'unopposed' && <p className="checkcalc-note"><XRef id="stunned">기절</XRef>처럼 능동 방어가 불가능한 경우에 적용합니다.</p>}
        {defenseMode === 'automatic' && <p className="checkcalc-note"><XRef id="unconscious-target">의식 없음·수면·마비</XRef>라면 공격과 방어 굴림 없이 명중합니다.</p>}
      </div>}
      {/* Only a hand-typed score can already include the +10; the sheet's base value always gets it added. */}
      {pcAttack && (inputs[aKey]?.skill !== undefined || scoreKind === 'adjusted') && <label className="checkcalc-score-kind">
        <input type="checkbox" checked={scoreKind === 'adjusted'}
          onChange={(event) => setSide(aKey, { attackSkillKind: event.target.checked ? 'adjusted' : 'base' })} />
        공격 기본 +10이 이미 포함된 수치
      </label>}
      {opening?.loseTurn && <p className="checkcalc-note">Initiative 펌블 · PC는 첫 턴을 잃습니다. 이 공격은 다음 턴부터 굴리세요.</p>}
      {attackingRolls && <Side label={attack ? '공격자' : 'A'} note={enemyAttacks ? enemyNote : pcNote(aSkillName)} s={a} set={setAttacker}
        rollRef={attackerRoll} field={attackField} editableSkill={trackExchange && !enemyAttacks} fixed={aFixed}
        onLoadPreset={pcAttack ? (skill) => setSide(aKey, { skill, attackSkillKind: 'base' }) : undefined}
        canSavePreset={!pcAttack || scoreKind === 'base'}>
        {aAdjustments && aFixed.length > 0 &&
          <p className="checkcalc-note check-row-line" aria-label="공격자 계산 수치">{formatSkillBreakdown(aAdjustments)}</p>}
        {carried.advantage.length > 0 && <p className="checkcalc-note check-row-line">{carried.advantage.join(' · ')} · 이번 공격 Advantage</p>}
        {opening?.advantage && <p className="checkcalc-note check-row-line">Initiative 대성공 · 이번 공격 Advantage</p>}
      </Side>}
      {/* What changes the defender's score is settled before that row, not after its die. */}
      {defendingRolls && dodgeOnly && <p className="checkcalc-note">Savage · Parry할 수 없어 Dodge로만 방어합니다.</p>}
      {defendingRolls && enemyAttacks && pcSheet && <div className="checkcalc-reaction-order">
        <ChoiceButtons className="choice-inline" label="이번 라운드 PC 반응 순서" value={reactionOrder} onChange={setReactionOrder} options={Array.from({ length: Math.max(4, reactionOrder) }, (_, index) => index + 1).map((order) => ({
          value: order, label: order === 1 ? '첫 반응' : `${order}번째 · ${-(order - 1) * (blocking ? 10 : 20)}`,
        }))} />
        {creature?.freeParry && bSkillName !== 'Dodge' && <p className="checkcalc-note">쌍수 · 라운드마다 무료 Parry 반응 1회는 순서에 세지 않습니다.</p>}
      </div>}
      {defendingRolls && dodgeAfterDamage > 0 && <label className="checkcalc-score-kind">
        <input type="checkbox" checked={dealtDamage} onChange={(event) => setDealtDamage(event.target.checked)} />
        PC가 직전 턴에 피해를 줌 · Dodge +{dodgeAfterDamage}
      </label>}
      {mode !== 'single' && defendingRolls && <Side label={attack ? '방어자' : 'B'} note={enemyAttacks ? pcNote(bSkillName) : enemyNote} s={b} set={(patch) => setSide(bKey, patch)}
        field={defenseField} editableSkill={trackExchange && enemyAttacks} fixed={bFixed}>
        {bAdjustments && bFixed.length > 0 &&
          <p className="checkcalc-note check-row-line" aria-label="방어자 계산 수치">{formatSkillBreakdown(bAdjustments)}</p>}
      </Side>}
      <div className="verdict" role="status" aria-label={attack ? '공격 판정 결과' : '판정 결과'}>
        {verdict ? (
          <>
            <b>{verdict.t}</b>
            {verdict.d}
          </>
        ) : !tray && (
          <span className="muted">{defenseMode === 'unopposed' ? '공격자만 D100을 굴리고 결과를 입력하세요.'
            : '직접 굴린 D100을 입력하세요. 공격 기본 +10, Speed와 그 밖의 보정을 확인하세요.'}</span>
        )}
      </div>
      {play && pcDouble && pcCheck && (
        <div className="checkcalc-follow-ups checkcalc-growth">
          <p className="checkcalc-note">PC {enemyAttacks ? '방어' : '공격'} · {pcDouble === 'critical' ? '대성공' : '대실패'}</p>
          <label className="field"><span>PC {enemyAttacks ? '방어' : '공격'}에 사용한 기술</span>
            <select value={growthSkill} disabled={pc.growthRecorded}
              onChange={(event) => setSide(pcKey, { growthSkill: event.target.value })}>
              <option value="">기술 선택</option>
              {(enemyAttacks ? DEFENSE_SKILLS : WEAPON_SKILLS).map((skill) => (
                <option key={skill} value={skill}>{skill === 'Unarmed Combat & Fist Weapons' ? 'Unarmed / Fist Weapons' : skill}</option>
              ))}
            </select>
          </label>
          <button className="btn ghost" type="button" disabled={!isGrowthSkill(growthSkill) || pc.growthRecorded}
            onClick={() => commit(() => {
              setSide(pcKey, { growthRecorded: true });
              record(growthSkill, pcCheck, null);
            })}>
            야영 성장 {pc.growthRecorded ? '표시됨' : '표시'}
          </button>
        </div>
      )}
      {creature && result && exchangeId ? <AttackCheckKey.Provider value={checkKey}>{creature.renderOutcome({ result, exchangeId })}</AttackCheckKey.Provider>
        : result && (result.outcome === 'hit' || result.outcome === 'critical-hit' || result.outcome === 'defended' || result.attackerFumble) && (
          <div className="checkcalc-follow-ups">
            {(result.outcome === 'hit' || result.outcome === 'critical-hit') && <HitLocation enemyAttacks={enemyAttacks} />}
            {result.outcome === 'critical-hit' && <XRef id="critical-strike">치명타 피해</XRef>}
            {result.outcome === 'defended' && (
              <XRef id={enemyAttacks ? 't-defensive-move-pc' : 't-defensive-move-npc'}>{enemyAttacks ? 'PC' : '적'} 방어 동작</XRef>
            )}
            {result.attackerFumble && (
              <XRef id={enemyAttacks ? 't-fumble-npc' : 't-fumble-pc'}>{enemyAttacks ? '적' : 'PC'} 공격자 펌블</XRef>
            )}
          </div>
        )}
    </section>
  );
}
