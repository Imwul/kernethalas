import { useDiceTray } from '../lib/dice-tray';
import { DiceSlot } from './ui/DiceSlot';
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { CAMP_ACTIVITIES, CAMP_BARRICADE, campTotals, resolveCampCheck, type CampActivity, type CampActivityId, type CampQuantities } from '../lib/camp';
import { exhaustionHalfHealing, healingText } from '../lib/character-progress';
import { rollDie } from '../lib/dice';
import { readOracleValue } from '../lib/oracle';
import { usePlayDraftState, usePlayRoll, usePlayRollField, usePlayRollInput } from '../lib/play-draft';
import { LINGERING_CONDITIONS, usePlayOngoingEffects, type LingeringCondition } from '../lib/play-effects';
import { GEAR_LOCATIONS, gearCount, gearKey, type GearItem, type PaperChange } from '../lib/play-inventory';
import { attunedName, repairTargets, repairableGear, unattunedMagicItems, type ArmorDie } from '../lib/camp-gear';
import { journalRarity, journalRow } from '../lib/loot-journal';
import { showIntegrity, type Integrity } from '../lib/play-inventory';
import { useGearEffects } from '../lib/play-gear-effects';
import { usePlayCharacter } from '../lib/play-character';
import { XRef } from './bits';
import { AttunementRolls, attunementSlots, type PropertyRoll } from './LootJournal';
import { TogglePanel } from './TogglePanel';
import { JournalRoll } from './LootJournal';
import '../styles/camp-calculator.css';
import { RollButton } from './RollButton';
import { PhysicalDiceRoll } from './PhysicalDiceRoll';
import { PlayLedgerApply } from './play/PlayLedgerApply';
import { ChoiceButtons } from './ChoiceButtons';

function readInteger(raw: string, signed = false) {
  const value = raw.trim().replace(/^−/, '-');
  if (!value) return 0;
  const valid = signed ? /^[+-]?\d+$/.test(value) : /^\d+$/.test(value);
  const n = Number(value);
  return valid && Number.isSafeInteger(n) ? n : null;
}

const signed = (n: number) => n < 0 ? `−${Math.abs(n)}` : `+${n}`;
const materials = (items: Partial<Record<string, number>>) =>
  Object.entries(items).map(([item, amount]) => `${item} ${amount}`).join(' · ');

function CampNumberField({
  label, value, onChange, invalid = false, error = '0 이상의 정수를 입력하세요.', placeholder = '0', canBeNegative = false, physicalDie, disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  error?: string;
  placeholder?: string;
  canBeNegative?: boolean;
  physicalDie?: ReturnType<typeof usePlayRollField>;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder} inputMode={canBeNegative ? 'text' : 'numeric'} {...physicalDie}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined}
      />
      {invalid && <span id={`${id}-error`} className="field-err">{error}</span>}
    </div>
  );
}

type AttuneChoice = { id: string; name: string; propertiesId: string };
type RepairChoice = { id: string; name: string; before: Integrity; after?: ArmorDie };

interface CampDraft {
  quantities: Partial<Record<CampActivityId, string>>;
  treatConditions?: LingeringCondition[];
  /** Ledger magic items picked for Attune and ledger gear picked for Repair, kept as picked so the camp stays readable once the ledger changes. */
  attuneItems?: AttuneChoice[];
  repairItems?: RepairChoice[];
  hasRation: boolean;
  sleep: boolean;
  /** null follows the ledger's Bedroll. */
  bedroll: boolean | null;
  darkness: boolean;
  swapAmulets: boolean;
  other: string;
  die: string;
  lostToughness: string;
  sanityDie: string;
}

const INITIAL_CAMP: CampDraft = {
  quantities: {}, hasRation: true, sleep: false, bedroll: null, darkness: false,
  swapAmulets: false, other: '', die: '', lostToughness: '', sanityDie: '',
};

type CampBenefit = 'full' | 'half';

export interface CampReport {
  summary: string;
  sheet: PaperChange[];
  canCompleteRest?: boolean;
  preview?: Pick<ReturnType<typeof campTotals>, 'ration' | 'spent'> & { threshold: number; activityExhaustion: number };
}

const EMPTY_REPORT: CampReport = { summary: '', sheet: [] };
const NO_CONDITIONS: LingeringCondition[] = [];
const NO_ATTUNE: AttuneChoice[] = [];
const NO_REPAIR: RepairChoice[] = [];
const NO_ITEMS: GearItem[] = [];
/** In play the ledger picks these three; their count fields only add what the ledger does not hold. */
const LINKED_ACTIVITIES = new Set<CampActivityId>(['treat', 'attune', 'repair']);

interface CampProps {
  onEncounter?: (planKey: string) => void;
  encounterResolved?: boolean | string | readonly string[];
  domainDarkness?: boolean;
  attunementBlocked?: boolean;
  inventory?: GearItem[];
  onReport?: (report: CampReport) => void;
}

/** `weary`: Exhaustion 11+ halves healing from every source (Core p.90), rounded up (p.70), on top of a halved camp. */
function recoveryAmounts(benefit: CampBenefit, lostToughness: string, sanityDie: string, weary: boolean) {
  const lost = readInteger(lostToughness);
  const sanity = readOracleValue(sanityDie.trim(), 4);
  const factor = benefit === 'half' ? 2 : 1;
  const regained = lostToughness.trim() && lost !== null ? Math.floor(lost / factor) : null;
  const toughness = regained !== null ? `+${weary ? Math.ceil(regained / 2) : regained}`
    : `${benefit === 'half' ? '잃은 양의 절반(내림)' : weary ? '잃은 양' : '전부 회복'}${weary ? '의 절반(올림)' : ''}`;
  const sanityRecovery = sanity === null ? (benefit === 'half' ? 'D4 굴림의 절반(내림)' : 'D4') : `+${Math.floor(sanity / factor)}`;
  return { lost, regained, sanity, toughness, sanityRecovery, exhaustion: benefit === 'half' ? '−5' : '−10' };
}

export function CampCalculator({ onEncounter, encounterResolved, domainDarkness, attunementBlocked, inventory, onReport }: CampProps = {}) {
  const id = useId();
  const [draft, setDraft] = usePlayDraftState('camp-plan', INITIAL_CAMP);
  const [manual, setManual] = usePlayRollInput('camp-check', null);
  const [invalidRoll, setInvalidRoll] = useState(false);
  const commitRoll = usePlayRoll();
  const { current, removeConditions } = usePlayOngoingEffects();
  const [treated, setTreated] = usePlayDraftState<LingeringCondition[]>('camp-treated', NO_CONDITIONS);
  const { quantities, hasRation, sleep, darkness, swapAmulets, other, die } = draft;
  const carriesBedroll = useGearEffects().bedroll;
  const bedroll = draft.bedroll ?? carriesBedroll;
  const [lostToughness, setLostToughness] = usePlayDraftState('camp-lost-toughness', draft.lostToughness);
  const [sanityDie, setSanityDie] = usePlayDraftState('camp-sanity-die', draft.sanityDie);
  // Kept as it was when the benefits applied, since the camp itself takes Exhaustion −10.
  const [wearyRest, setWearyRest] = usePlayDraftState<boolean | null>('camp-halved', null);
  const weary = wearyRest === true;
  const [encounterKey, setEncounterKey] = usePlayDraftState('camp-encounter-key', '');
  const [activitiesOpen, setActivitiesOpen] = usePlayDraftState('camp-activities-open', false);
  // Worn properties: "야영 후 회복하는 Health/Sanity +D4" (pp.226–228), one D4 per property.
  const [gearCamp, setGearCamp] = usePlayDraftState<{ health: number | null; sanity: number | null }>('camp-gear-recovery', { health: null, sanity: null });
  const campWearer = usePlayCharacter();
  const campHealthDice = campWearer?.gearRules.situational.campHealth ?? 0;
  const campSanityDice = campWearer?.gearRules.situational.campSanity ?? 0;
  // Tracker “Conceal Camp” (p.50): +2 to the camp check. Mastery camp activities show only for their Feature (outside play, always).
  const conceal = campWearer?.mastery.has('Conceal Camp') ? 2 : 0;
  const offered = (activity: CampActivity) => !activity.feature || !campWearer || campWearer.mastery.has(activity.feature);
  const [praySanity, setPraySanity] = usePlayDraftState<number | null>('camp-pray-sanity', null);
  const [recoveryOpen, setRecoveryOpen] = usePlayDraftState('camp-recovery-open', false);
  const setField = <K extends keyof CampDraft>(key: K, value: CampDraft[K]) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };
  const effectiveDarkness = darkness || domainDarkness === true;
  const roll = readOracleValue(die.trim(), 20);
  const lockedTreatment = treated.length > 0;
  const linked = !!onReport;
  const tray = useDiceTray();
  const items = inventory ?? NO_ITEMS;
  const attuneCandidates = useMemo(() => unattunedMagicItems(items), [items]);
  const repairCandidates = useMemo(() => repairableGear(items), [items]);
  // Once the camp check is recorded the picks are kept as made; before that, items that left the ledger drop out.
  const attuneSelection = useMemo(() => !linked || sleep || attunementBlocked ? NO_ATTUNE : roll !== null ? draft.attuneItems ?? NO_ATTUNE
    : (draft.attuneItems ?? NO_ATTUNE).filter(({ id }) => attuneCandidates.some(({ item }) => item.id === id)),
  [linked, sleep, attunementBlocked, roll, draft.attuneItems, attuneCandidates]);
  const repairSelection = useMemo(() => !linked || sleep ? NO_REPAIR : roll !== null ? draft.repairItems ?? NO_REPAIR
    : (draft.repairItems ?? NO_REPAIR).filter(({ id, before }) => repairCandidates.some(({ item }) => item.id === id && item.integrity === before)),
  [linked, sleep, roll, draft.repairItems, repairCandidates]);
  const [attuneNames, setAttuneNames] = useState<Record<string, string>>({});
  const available = LINGERING_CONDITIONS.filter(({ id }) => current.conditions.includes(id) || treated.includes(id));
  const treatment = useMemo(() => lockedTreatment ? treated : sleep ? NO_CONDITIONS
    : LINGERING_CONDITIONS.filter(({ id }) => draft.treatConditions?.includes(id) && current.conditions.includes(id)).map(({ id }) => id),
  [lockedTreatment, treated, sleep, draft.treatConditions, current.conditions]);
  const campRollField = usePlayRollField('camp-check', '야영 판정', 'D20', roll !== null && !manual);
  const extraCheck = readInteger(other, true);
  const { plan, result, rangeError, planKey, counts } = useMemo(() => {
    const counts: CampQuantities = {};
    let validCounts = true;
    for (const { id: key } of [CAMP_BARRICADE, ...CAMP_ACTIVITIES]) {
      if (sleep && key !== CAMP_BARRICADE.id) continue;
      if (attunementBlocked && key === 'attune') continue;
      const typed = readInteger(quantities[key] ?? '');
      const picked = !linked || typed === null ? 0
        : key === 'treat' ? treatment.length : key === 'attune' ? attuneSelection.length : key === 'repair' ? repairSelection.length : 0;
      const value = typed === null ? null : typed + picked;
      if (value === null) validCounts = false;
      else counts[key] = value;
    }
    const totals = validCounts && extraCheck !== null ? campTotals({
      quantities: counts, hasRation, sleep, bedroll, darkness: effectiveDarkness, extraCheck: extraCheck + conceal,
    }) : null;
    const rangeError = totals && ![
      totals.check, totals.check + (roll ?? 0), totals.exhaustion, ...Object.values(totals.spent), ...Object.values(totals.produced),
    ].every(Number.isSafeInteger);
    const plan = rangeError ? null : totals;
    const result = plan && roll !== null ? resolveCampCheck(roll, plan.check, plan.ration !== 'missing') : null;
    const planKey = result ? JSON.stringify([counts, hasRation, sleep, swapAmulets && !sleep, bedroll, effectiveDarkness, extraCheck, roll]) : '';
    return { plan, result, rangeError, planKey, counts };
  }, [quantities, hasRation, sleep, bedroll, swapAmulets, effectiveDarkness, attunementBlocked, extraCheck, conceal, roll, treatment, linked,
    attuneSelection, repairSelection]);
  const recordCampCheck = (value: number, source: 'manual' | 'app') => {
    if (!plan || lockedTreatment) return;
    commitRoll(() => {
      if (treatment.length) {
        removeConditions(treatment);
        setTreated(treatment);
      }
      setDraft((previous) => ({ ...previous, die: String(value), attuneItems: attuneSelection, repairItems: repairSelection }));
    }, { label: '야영 판정', dice: 'D20', value: String(value), source, field: campRollField['data-play-roll-field'] });
  };
  const recordedEncounter = Array.isArray(encounterResolved)
    ? encounterResolved.includes(planKey) : planKey === (encounterResolved === true ? encounterKey : encounterResolved);
  const needsEncounter = !!(onEncounter && result && !result.passed && !recordedEncounter);
  const report = useMemo<CampReport>(() => {
    if (!plan) return EMPTY_REPORT;
    const preview = { threshold: 12 - plan.check, activityExhaustion: plan.exhaustion, ration: plan.ration, spent: plan.spent };
    if (!result) return { ...EMPTY_REPORT, preview };
    const sheet: PaperChange[] = [
      ...Object.entries(plan.spent).map(([item, amount]) => ({ id: `camp:spend:${item}`, text: `${item} −${amount} (야영)`, gear: gearCount(item, -amount) })),
      ...Object.entries(plan.produced).map(([item, amount]) => ({ id: `camp:produce:${item}`, text: `${item} +${amount} (야영)`, gear: gearCount(item, amount) })),
    ];
    for (const { id: condition, label } of LINGERING_CONDITIONS) {
      if (treated.includes(condition)) sheet.push({ id: `camp:condition:${condition}`, text: `${label} 해제 (야영 치료)` });
    }
    for (const { id: itemId, name } of attuneSelection) {
      const after = attuneNames[itemId];
      if (after && after !== name) sheet.push({ id: `camp:attune:${itemId}`, text: `${after} (야영 조율)`, gear: { kind: 'rename', itemId, before: name, after } });
    }
    for (const { id: itemId, name, before, after } of repairSelection) {
      if (after) sheet.push({ id: `camp:repair:${itemId}`, text: `${name.split(' · ')[0]} 수리 · 내구도 ${showIntegrity(before)} → ${after} (야영)`,
        gear: { kind: 'integrity', itemId, before, after } });
    }
    if (plan.exhaustion) sheet.push({ id: 'camp:activity-exhaustion', text: `Exhaustion ${signed(plan.exhaustion)} (야영 활동)` });
    if (plan.sleepHealth) sheet.push({ id: 'camp:sleep-health', text: `Health +${plan.sleepHealth} (취침)` });
    if ((counts.pray ?? 0) > 0 && praySanity !== null) sheet.push({ id: 'camp:pray', text: `Sanity +${praySanity} (Pray)` });
    if (!needsEncounter && result.benefits !== 'unclear') {
      const amounts = recoveryAmounts(result.benefits, lostToughness, sanityDie, weary);
      sheet.push({ id: 'camp:toughness', text: amounts.regained !== null ? healingText('Toughness', amounts.regained, weary, '야영')
        : `Toughness ${amounts.toughness} (야영)` });
      if (result.benefits === 'full') sheet.push({ id: 'camp:health', text: 'Health +1 (야영)' });
      sheet.push({ id: 'camp:sanity', text: `Sanity ${amounts.sanityRecovery} (야영)` },
        { id: 'camp:exhaustion', text: `Exhaustion ${amounts.exhaustion} (야영 회복)` });
      if (gearCamp.health !== null) sheet.push({ id: 'camp:gear-health', text: healingText('Health', gearCamp.health, weary, '장비 속성 · 야영') });
      if (gearCamp.sanity !== null) sheet.push({ id: 'camp:gear-sanity', text: `Sanity +${gearCamp.sanity} (장비 속성 · 야영)` });
    }
    const outcome = result.passed ? '성공' : needsEncounter ? '실패 · 조우 대기' : '실패 · 조우 종료';
    return { summary: `야영 D20 ${roll} ${signed(plan.check)} = ${result.total} (${outcome})`, sheet, canCompleteRest: !needsEncounter, preview };
  }, [plan, result, roll, needsEncounter, lostToughness, sanityDie, treated, attuneSelection, attuneNames, repairSelection, gearCamp, counts, praySanity, weary]);
  useEffect(() => { onReport?.(report); }, [onReport, report]);
  // With Toughness tracked, the amount lost is read once the benefits apply (before this camp's own recovery line counts).
  const pc = usePlayCharacter();
  const trackedLoss = pc && pc.vitals.toughness !== undefined && pc.vitals.toughnessMax !== undefined
    ? Math.max(0, pc.vitals.toughnessMax - pc.vitals.toughness) : null;
  const benefitsApply = !!result && result.benefits !== 'unclear' && !needsEncounter;
  useEffect(() => {
    if (onReport && benefitsApply && lostToughness === '' && trackedLoss !== null) setLostToughness(String(trackedLoss));
  }, [onReport, benefitsApply, lostToughness, trackedLoss, setLostToughness]);
  // Exhaustion at the rest includes the camp's own activities: a passed camp records them together with the recovery, a
  // failed one recorded them before its encounter. The Rot's stage 7 ignores Exhaustion (p.87).
  const restExhaustion = pc?.exhaustion === undefined || !plan ? undefined : pc.exhaustion + (result?.passed ? plan.exhaustion : 0);
  const restHalved = (pc?.character.rotStage ?? 0) < 7 && exhaustionHalfHealing(restExhaustion);
  useEffect(() => {
    if (!onReport) return;
    if (benefitsApply && wearyRest === null) setWearyRest(restHalved);
    else if (!benefitsApply && wearyRest !== null) setWearyRest(null);
  }, [onReport, benefitsApply, wearyRest, restHalved, setWearyRest]);
  const spend = plan ? materials(plan.spent) : '';
  const produce = plan ? materials(plan.produced) : '';

  const activityCount = CAMP_ACTIVITIES.filter(({ id: key }) => (counts?.[key] ?? readInteger(quantities[key] ?? '') ?? 0) > 0).length + Number(swapAmulets);
  const setChoices = <K extends 'attuneItems' | 'repairItems'>(key: K, update: (previous: NonNullable<CampDraft[K]>) => NonNullable<CampDraft[K]>) =>
    setDraft((previous) => ({ ...previous, [key]: update((previous[key] ?? []) as NonNullable<CampDraft[K]>) }));
  const reportAttunement = useCallback((itemId: string, name: string | null) => setAttuneNames((previous) => {
    if ((previous[itemId] ?? null) === name) return previous;
    const next = { ...previous };
    if (name) next[itemId] = name;
    else delete next[itemId];
    return next;
  }), []);
  const countInput = (key: CampActivityId, label: string) => {
    const invalid = readInteger(quantities[key] ?? '') === null;
    return <>
      <input className="camp-count" inputMode="numeric" aria-label={label} placeholder="0" value={quantities[key] ?? ''}
        disabled={lockedTreatment || (attunementBlocked && key === 'attune')} aria-invalid={invalid || undefined}
        onChange={(event) => setDraft((previous) => ({ ...previous, quantities: { ...previous.quantities, [key]: event.target.value } }))} />
      {invalid && <span className="field-err camp-row-error">0 이상의 정수</span>}
    </>;
  };
  const activityRow = (activity: CampActivity & { id: CampActivityId }, name = activity.short, label = activity.label) => (
    <CampRow key={activity.id} name={name} cost={activityCost(activity)}>{countInput(activity.id, label)}</CampRow>
  );
  const sheetOnlyRow = (activity: CampActivity & { id: CampActivityId }, label: string) => (
    <CampRow name="장부 밖" cost="장부에 기록하지 않은 것의 수">{countInput(activity.id, label)}</CampRow>
  );
  const activity = (key: CampActivityId) => CAMP_ACTIVITIES.find(({ id: item }) => item === key)!;

  return (
    <section className="camp-calc" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>야영 계산기</h2>
      <div className="camp-prep">
        <div className="camp-rows">
          <CampRow name="Ration" cost={plan?.ration === 'cooked' ? '요리한 Ration 1개를 바로 먹음' : hasRation ? '' : '없으면 회복 절반'}>
            <ChoiceButtons label="Ration" value={hasRation ? 'available' : 'missing'} disabled={lockedTreatment}
              onChange={(next) => setField('hasRation', next === 'available')} options={[
                { value: 'available', label: '1개 사용' }, { value: 'missing', label: '없음' },
              ]} />
          </CampRow>
          <div className="camp-row camp-row-options">
            <span className="camp-row-name">휴식</span>
            <div className="camp-options">
              <label><input type="checkbox" checked={sleep} disabled={lockedTreatment} onChange={(event) => setField('sleep', event.target.checked)} /> 취침 (Sleep)</label>
              <label><input type="checkbox" checked={bedroll} disabled={lockedTreatment} onChange={(event) => setField('bedroll', event.target.checked)} /> 침낭 (Bedroll){carriesBedroll && draft.bedroll === null && ' · 장부'}</label>
              <label><input type="checkbox" checked={effectiveDarkness} disabled={lockedTreatment || domainDarkness} onChange={(event) => setField('darkness', event.target.checked)} /> 짙어지는 어둠 17–18</label>
            </div>
          </div>
          {activityRow(CAMP_BARRICADE)}
        </div>
        {sleep && <p className="camp-note">취침 중에는 방어벽만 설치할 수 있습니다. 취침: Exhaustion −5 · Health +1 · 판정 +2.</p>}
        <TogglePanel className="camp-activities" label="요리 · 제작 · 그 밖의 야영 활동" open={activitiesOpen} onOpenChange={setActivitiesOpen}
          badge={activityCount || undefined}>
          {attunementBlocked && <p className="camp-note">짙어지는 어둠 19–20 · 야영 중 아이템 조율 불가</p>}
          <fieldset className="camp-rows" disabled={sleep || lockedTreatment}>
            <legend className="sr-only">추가 야영 활동</legend>
            {CAMP_ACTIVITIES.filter((item) => (!linked || !LINKED_ACTIVITIES.has(item.id)) && offered(item)).map((item) => activityRow(item))}
            <div className="camp-row">
              <label className="camp-row-name camp-check">
                <input type="checkbox" checked={swapAmulets} onChange={(event) => setField('swapAmulets', event.target.checked)} /> Amulet 교체
              </label>
              <span className="camp-row-cost">비용 없음</span>
            </div>
          </fieldset>
          {linked && <>
            <fieldset className="camp-group" disabled={sleep || lockedTreatment}>
              <legend>Heal Condition · 상태 치료</legend>
              <p className="camp-note">{activityCost(activity('treat'))} · Medicine 판정 없이, 야영 판정을 기록할 때 치료합니다.</p>
              {available.length > 0 && <div className="camp-picks">
                {available.map(({ id: condition, label }) => <label key={condition} className="camp-check">
                  <input type="checkbox" checked={treatment.includes(condition)} disabled={roll !== null} onChange={(event) => {
                    const checked = event.target.checked;
                    setDraft((previous) => ({ ...previous, treatConditions: [
                      ...(previous.treatConditions ?? []).filter((id) => id !== condition), ...(checked ? [condition] : []),
                    ] }));
                  }} /> {label}</label>)}
              </div>}
              <div className="camp-rows">{available.length ? sheetOnlyRow(activity('treat'), '그 밖에 시트의 상태 수')
                : <CampRow name="치료할 상태" cost="시트에 적힌 상태 수">{countInput('treat', '치료할 상태 수')}</CampRow>}</div>
            </fieldset>
            <fieldset className="camp-group" disabled={sleep || lockedTreatment || attunementBlocked}>
              <legend>Attune · 마법 아이템 조율</legend>
              <p className="camp-note">{activityCost(activity('attune'))} · 야영 판정을 기록하면 희귀도와 속성을 굴립니다.</p>
              {(attuneCandidates.length > 0 || roll !== null && attuneSelection.length > 0) && <div className="camp-picks">
                {attuneCandidates.map(({ item, propertiesId }) => {
                  const checked = attuneSelection.some(({ id: itemId }) => itemId === item.id);
                  return <label key={item.id} className="camp-check">
                    <input type="checkbox" checked={checked} disabled={roll !== null} onChange={(event) => {
                      const on = event.target.checked;
                      setChoices('attuneItems', (previous) => [...previous.filter(({ id: itemId }) => itemId !== item.id),
                        ...(on ? [{ id: item.id, name: item.name, propertiesId }] : [])]);
                    }} /> {item.name}</label>;
                })}
                {roll !== null && attuneSelection.filter(({ id: itemId }) => !attuneCandidates.some(({ item }) => item.id === itemId)).map(({ id: itemId, name }) =>
                  <label key={itemId} className="camp-check"><input type="checkbox" checked disabled /> {name}</label>)}
              </div>}
              <div className="camp-rows">{attuneCandidates.length ? sheetOnlyRow(activity('attune'), '장부에 없는 조율 아이템 수')
                : <CampRow name="조율할 아이템" cost="장부에 미조율 마법 아이템 없음">{countInput('attune', '조율할 마법 아이템 수')}</CampRow>}</div>
            </fieldset>
            <fieldset className="camp-group" disabled={sleep || lockedTreatment}>
              <legend>Repair · 장비 수리</legend>
              <p className="camp-note">{activityCost(activity('repair'))}</p>
              {[...repairCandidates.map(({ item, base }) => ({ id: item.id, name: item.name, before: item.integrity!, base })),
                ...(roll !== null ? repairSelection.filter(({ id: itemId }) => !repairCandidates.some(({ item }) => item.id === itemId))
                  .map(({ id: itemId, name, before }) => ({ id: itemId, name, before, base: null })) : [])].map(({ id: itemId, name, before, base }) => {
                const choice = repairSelection.find(({ id: picked }) => picked === itemId);
                const targets = repairTargets(before, base);
                return <div key={itemId} className="camp-repair">
                  <label className="camp-check">
                    <input type="checkbox" checked={!!choice} disabled={roll !== null} onChange={(event) => {
                      const on = event.target.checked;
                      setChoices('repairItems', (previous) => [...previous.filter(({ id: picked }) => picked !== itemId),
                        ...(on ? [{ id: itemId, name, before, ...(base ? { after: repairTargets(before, base)[0] } : {}) }] : [])]);
                    }} /> {name.split(' · ')[0]} · 내구도 {showIntegrity(before)}</label>
                  {choice && targets.length > 0 && <ChoiceButtons label="수리 후 내구도" value={choice.after ?? ''} disabled={roll !== null}
                    onChange={(after) => setChoices('repairItems', (previous) => previous.map((picked) =>
                      picked.id === itemId ? { ...picked, after: after as ArmorDie } : picked))}
                    options={targets.map((die) => ({ value: die, label: die === base ? `${die} · 원래 값` : die }))} />}
                </div>;
              })}
              <div className="camp-rows">{repairCandidates.length ? sheetOnlyRow(activity('repair'), '장부 밖에서 수리할 장비 수')
                : <CampRow name="수리할 장비" cost="장부에 낡은 방어구 없음">{countInput('repair', '수리할 장비 수')}</CampRow>}</div>
            </fieldset>
          </>}
        </TogglePanel>
        {inventory && plan && roll === null && Object.keys(plan.spent).length > 0 && <CampStock spent={plan.spent} inventory={inventory} />}
        <div className="camp-rows">
          <CampRow name="기타 보정" cost={conceal ? 'Conceal Camp +2는 이미 포함 · 다른 효과가 주는 판정 보정' : '다른 효과가 주는 판정 보정'}>
            <input className="camp-count" inputMode="text" aria-label="기타 판정 보정" placeholder="0" value={other} disabled={lockedTreatment}
              aria-invalid={extraCheck === null || undefined} onChange={(event) => setField('other', event.target.value)} />
            {extraCheck === null && <span className="field-err camp-row-error">정수 보정</span>}
          </CampRow>
        </div>
      </div>
      <div className="camp-outcome">
        {plan && (
          <dl className="camp-ledger" aria-label="야영 활동 합계">
            <div><dt>Camp Check 보정</dt><dd>{signed(plan.check)}</dd></div>
            <div><dt>성공에 필요한 D20</dt><dd>{campSuccessRange(12 - plan.check)}</dd></div>
            <div><dt>활동 Exhaustion</dt><dd>{signed(plan.exhaustion)}</dd></div>
            {spend && <div><dt>소모</dt><dd>{spend}</dd></div>}
            {plan.ration === 'cooked' && <div><dt>식량</dt><dd>요리한 Ration 1개 즉시 사용</dd></div>}
            {produce && <div><dt>획득</dt><dd>{produce}</dd></div>}
            {plan.sleepHealth > 0 && <div><dt>취침 회복</dt><dd>Health +{plan.sleepHealth}</dd></div>}
            {!sleep && swapAmulets && <div><dt>Amulet 교체</dt><dd>비용 없음</dd></div>}
          </dl>
        )}
        {onReport ? (
          <form className="camp-roll-form" data-play-roll noValidate onSubmit={(event) => {
            event.preventDefault();
            const number = readOracleValue((manual ?? die).trim(), 20);
            if (number === null) setInvalidRoll(true);
            else {
              recordCampCheck(number, 'manual');
              setManual(null);
              setInvalidRoll(false);
            }
          }}>
            {tray && <span className="camp-roll-name">야영 판정</span>}
            <DiceSlot field={campRollField} disabled={lockedTreatment} value={roll ?? undefined}>
            <CampNumberField label="직접 굴린 D20" value={manual ?? die} onChange={(value) => { setManual(value); setInvalidRoll(false); }}
              disabled={lockedTreatment} placeholder="1–20" physicalDie={campRollField} invalid={invalidRoll} error="1–20 사이의 정수를 입력하세요." />
            <div className="camp-roll-actions">
              <button className="btn ghost" type="submit" disabled={lockedTreatment}>야영 판정 확인</button>
              <RollButton disabled={lockedTreatment} onClick={() => {
                recordCampCheck(rollDie(20), 'app');
                setManual(null);
                setInvalidRoll(false);
              }}>D20 굴리기</RollButton>
            </div>
            </DiceSlot>
          </form>
        ) : (
          <div className="camp-roll-form">
            <CampNumberField label="직접 굴린 D20" value={die} onChange={(value) => setField('die', value)} placeholder="1–20"
              invalid={die.trim() !== '' && roll === null} error="1–20 사이의 정수를 입력하세요." />
          </div>
        )}
        {rangeError && <p className="field-err" role="alert">합계를 계산할 수 있도록 수량이나 보정을 줄여 주세요.</p>}
        {result && roll !== null && plan && (
          <>
            <div className="verdict camp-verdict" role="status">
              <b>{result.passed ? '야영 판정 성공' : '야영 판정 실패'}</b>
              <span>D20 <span className="readout readout-inline">{roll}</span> {signed(plan.check)} = {result.total}</span>
              {!result.passed && <p>{onEncounter && !needsEncounter ? '전투를 마쳤습니다. 아래에서 야영 혜택을 확인하세요.' : '전투 조우를 해결한 뒤 야영 혜택을 적용하세요.'}</p>}
              {result.benefits === 'unclear' && <p>Ration 부족과 판정 실패가 겹쳤습니다. 두 절반 처리를 어떻게 합치는지는 룰북에 명시되어 있지 않습니다.</p>}
            </div>
            {onReport && (counts.pray ?? 0) > 0 && <PhysicalDiceRoll label="Pray Sanity 회복" dice="D4"
              onValue={(value) => setPraySanity(value.total)} resultText={(value) => `Sanity +${value.total} (Pray)`} />}
            {attuneSelection.length > 0 && <section className="camp-attunement" aria-label="야영 조율 굴림">
              <h3>조율한 아이템의 희귀도와 속성</h3>
              {attuneSelection.map((choice) => <CampAttunement key={choice.id} choice={choice} onName={reportAttunement} />)}
            </section>}
            {!result.passed && (onEncounter ? needsEncounter && <button className="btn primary camp-encounter" type="button" data-play-next="" onClick={() => {
              setEncounterKey(planKey);
              setLostToughness('');
              setSanityDie('');
              onEncounter(planKey);
            }}>야영 중 조우로</button> : <XRef id="t-encounter-general">전투 조우 표 열기</XRef>)}
            {result.benefits !== 'unclear' && !needsEncounter && (
              <CampBenefits
                benefit={result.benefits} weary={weary}
                missingRation={plan.ration === 'missing'}
                lostToughness={lostToughness} setLostToughness={setLostToughness}
                sanityDie={sanityDie} setSanityDie={setSanityDie}
                open={recoveryOpen} onOpen={setRecoveryOpen} showRollControls={!!onReport}
              />
            )}
            {result.benefits !== 'unclear' && !needsEncounter && onReport && campHealthDice > 0 && (
              <PhysicalDiceRoll label="장비 속성 · 야영 Health 회복" dice={`${campHealthDice}D4`}
                onValue={(value) => setGearCamp((previous) => ({ ...previous, health: value.total }))}
                resultText={(value) => `Health +${value.total}`} />
            )}
            {result.benefits !== 'unclear' && !needsEncounter && onReport && campSanityDice > 0 && (
              <PhysicalDiceRoll label="장비 속성 · 야영 Sanity 회복" dice={`${campSanityDice}D4`}
                onValue={(value) => setGearCamp((previous) => ({ ...previous, sanity: value.total }))}
                resultText={(value) => `Sanity +${value.total}`} />
            )}
          </>
        )}
        {result && <PlayLedgerApply items={report.sheet} label="야영 결과를 장비 장부에 반영" />}
      </div>
      <div className="camp-links">
        <XRef id="setting-camp">야영 규칙</XRef>
        <XRef id="camp-activities">야영 활동</XRef>
        {result && <XRef id="exhaustion">Exhaustion 규칙</XRef>}
      </div>
    </section>
  );
}

function CampRow({ name, cost, children }: { name: string; cost?: string; children?: ReactNode }) {
  return (
    <div className="camp-row">
      <span className="camp-row-name">{name}</span>
      {cost ? <span className="camp-row-cost">{cost}</span> : <span className="camp-row-cost" aria-hidden="true" />}
      {children && <span className="camp-row-input">{children}</span>}
    </div>
  );
}

/** One line of cost and effect for an activity: materials per unit, Exhaustion and Camp Check per unit or once. */
function activityCost(activity: CampActivity) {
  const [resource, units] = activity.spend ?? [];
  const material = resource ? `${resource} ${units}${activity.produce ? ` → ${activity.produce} 1` : ''}` : '';
  const effects = [`Exhaustion +${activity.exhaustion}`, activity.check ? `판정 ${signed(activity.check)}` : ''].filter(Boolean).join(' · ');
  return activity.perUnit ? `개당 ${[material, effects].filter(Boolean).join(' · ')}`
    : `개당 ${material} · 한 번만 ${effects}`;
}

export function campSuccessRange(threshold: number) {
  if (threshold <= 1) return '1–20';
  return threshold > 20 ? '성공 범위 없음' : `${threshold}–20`;
}

function CampStock({ spent, inventory }: { spent: ReturnType<typeof campTotals>['spent']; inventory: GearItem[] }) {
  return (
    <section className="camp-stock" aria-label="야영 전 보급 대조">
      <h3>야영 전 보급 대조</h3>
      <dl>
        {Object.entries(spent).map(([name, required]) => {
          const matches = inventory.filter((item) => gearKey(item.name) === gearKey(name) && item.integrity !== 'broken');
          const total = matches.reduce((sum, item) => sum + item.count, 0);
          const locations = Object.entries(GEAR_LOCATIONS).flatMap(([id, label]) => {
            const stored = matches.filter(({ location }) => location === id);
            return stored.length ? [`${label} ${stored.reduce((sum, { count }) => sum + count, 0)}개`] : [];
          });
          return (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                <span>필요 {required}개</span>
                <span>{locations.length ? locations.join(' · ') : '장부 미기록'}</span>
                {locations.length > 0 && total < required && <strong>장부 기준 {required - total}개 부족</strong>}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function CampBenefits({
  benefit, weary, missingRation, lostToughness, setLostToughness, sanityDie, setSanityDie, open, onOpen, showRollControls,
}: {
  benefit: CampBenefit;
  weary: boolean;
  missingRation: boolean;
  lostToughness: string;
  setLostToughness: (value: string) => void;
  sanityDie: string;
  setSanityDie: (value: string) => void;
  open: boolean;
  onOpen: (open: boolean) => void;
  showRollControls: boolean;
}) {
  const half = benefit === 'half';
  const { lost, sanity, toughness, sanityRecovery, exhaustion } = recoveryAmounts(benefit, lostToughness, sanityDie, weary);

  return (
    <section className="camp-benefits" aria-label="야영 기본 혜택">
      <h3>야영 기본 혜택{half && ' 절반(내림)'}</h3>
      {missingRation && <p>먹을 Ration이 없습니다.</p>}
      {weary && <p>Exhaustion 11 이상으로 쉬어 Toughness를 절반(올림)만 회복합니다. <XRef id="exhaustion">규칙</XRef></p>}
      <dl className="camp-ledger">
        <div><dt>Toughness</dt><dd>{toughness}</dd></div>
        <div><dt>Health</dt><dd>{half ? '0' : '+1'}</dd></div>
        <div><dt>Sanity</dt><dd>{sanityRecovery}</dd></div>
        <div><dt>Exhaustion</dt><dd>{exhaustion}</dd></div>
      </dl>
      {showRollControls && <JournalRoll die="D4" label="야영 Sanity 회복" value={sanity}
        onValue={(value) => setSanityDie(String(value))} resultText={`Sanity ${sanityRecovery}`} />}
      <TogglePanel className="camp-activities" label="회복량 직접 계산" open={open} onOpenChange={onOpen}>
        <div className="camp-grid">
          <CampNumberField label="잃은 Toughness" value={lostToughness} onChange={setLostToughness} invalid={lost === null} />
          {!showRollControls && <CampNumberField label="Sanity D4 결과" value={sanityDie} onChange={setSanityDie} placeholder="1–4"
            invalid={sanityDie.trim() !== '' && sanity === null} error="1–4 사이의 정수를 입력하세요." />}
        </div>
      </TogglePanel>
    </section>
  );
}

type AttuneRolls = { rarity: number | null; properties: (PropertyRoll | undefined)[] };
const EMPTY_ATTUNE: AttuneRolls = { rarity: null, properties: [] };

/** Core p.224: once attuned, roll the item's rarity and one property per rarity step; the ledger name takes them in place of "미조율". */
function CampAttunement({ choice, onName }: { choice: AttuneChoice; onName: (itemId: string, name: string | null) => void }) {
  const [rolls, setRolls] = usePlayDraftState<AttuneRolls>(`camp-attune:${choice.id}`, EMPTY_ATTUNE);
  const rarity = journalRarity(journalRow('t-item-rarity', rolls.rarity));
  const { propertySlots, changeProperty } = attunementSlots(choice.propertiesId, rarity, rolls.properties, (update) =>
    setRolls((previous) => ({ ...previous, properties: update(previous.properties) })));
  const complete = !!rarity && propertySlots.every(({ complete: done }) => done);
  const name = complete ? attunedName(choice.name, [rarity, ...propertySlots.flatMap(({ effect }) => effect ? [effect] : [])]) : null;
  useEffect(() => { onName(choice.id, name); }, [onName, choice.id, name]);
  return (
    <div className="camp-attune-item">
      <h4>{choice.name.split(' · ')[0]}</h4>
      <AttunementRolls rarityRoll={rolls.rarity} rarity={rarity} slots={propertySlots} propertiesId={choice.propertiesId} rollContext={choice.id}
        onRarity={(roll) => setRolls({ rarity: roll, properties: [] })} onProperty={changeProperty} />
      {name && <p className="camp-attune-name">장부 이름 → {name}</p>}
    </div>
  );
}
