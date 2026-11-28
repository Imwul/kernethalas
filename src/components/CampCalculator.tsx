import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { CAMP_ACTIVITIES, CAMP_BARRICADE, campTotals, resolveCampCheck, type CampActivityId, type CampQuantities } from '../lib/camp';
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
import { PlayDieHint } from './play/PlayDieHints';
import '../styles/camp-calculator.css';
import { RollButton } from './RollButton';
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
      {physicalDie && <PlayDieHint dice="D20" sides={20} />}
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

function recoveryAmounts(benefit: CampBenefit, lostToughness: string, sanityDie: string) {
  const lost = readInteger(lostToughness);
  const sanity = readOracleValue(sanityDie.trim(), 4);
  const factor = benefit === 'half' ? 2 : 1;
  const toughness = lostToughness.trim() && lost !== null
    ? `+${Math.floor(lost / factor)}`
    : benefit === 'half' ? '잃은 양의 절반(내림)' : '전부 회복';
  const sanityRecovery = sanity === null ? (benefit === 'half' ? 'D4 굴림의 절반(내림)' : 'D4') : `+${Math.floor(sanity / factor)}`;
  return { lost, sanity, toughness, sanityRecovery, exhaustion: benefit === 'half' ? '−5' : '−10' };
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
  const [encounterKey, setEncounterKey] = usePlayDraftState('camp-encounter-key', '');
  const [activitiesOpen, setActivitiesOpen] = usePlayDraftState('camp-activities-open', false);
  const [recoveryOpen, setRecoveryOpen] = usePlayDraftState('camp-recovery-open', false);
  const setField = <K extends keyof CampDraft>(key: K, value: CampDraft[K]) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };
  const effectiveDarkness = darkness || domainDarkness === true;
  const roll = readOracleValue(die.trim(), 20);
  const lockedTreatment = treated.length > 0;
  const linked = !!onReport;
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
      quantities: counts, hasRation, sleep, bedroll, darkness: effectiveDarkness, extraCheck,
    }) : null;
    const rangeError = totals && ![
      totals.check, totals.check + (roll ?? 0), totals.exhaustion, ...Object.values(totals.spent), ...Object.values(totals.produced),
    ].every(Number.isSafeInteger);
    const plan = rangeError ? null : totals;
    const result = plan && roll !== null ? resolveCampCheck(roll, plan.check, plan.ration !== 'missing') : null;
    const planKey = result ? JSON.stringify([counts, hasRation, sleep, swapAmulets && !sleep, bedroll, effectiveDarkness, extraCheck, roll]) : '';
    return { plan, result, rangeError, planKey, counts };
  }, [quantities, hasRation, sleep, bedroll, swapAmulets, effectiveDarkness, attunementBlocked, extraCheck, roll, treatment, linked,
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
    if (!needsEncounter && result.benefits !== 'unclear') {
      const amounts = recoveryAmounts(result.benefits, lostToughness, sanityDie);
      sheet.push({ id: 'camp:toughness', text: `Toughness ${amounts.toughness} (야영)` });
      if (result.benefits === 'full') sheet.push({ id: 'camp:health', text: 'Health +1 (야영)' });
      sheet.push({ id: 'camp:sanity', text: `Sanity ${amounts.sanityRecovery} (야영)` },
        { id: 'camp:exhaustion', text: `Exhaustion ${amounts.exhaustion} (야영 회복)` });
    }
    const outcome = result.passed ? '성공' : needsEncounter ? '실패 · 조우 대기' : '실패 · 조우 종료';
    return { summary: `야영 D20 ${roll} ${signed(plan.check)} = ${result.total} (${outcome})`, sheet, canCompleteRest: !needsEncounter, preview };
  }, [plan, result, roll, needsEncounter, lostToughness, sanityDie, treated, attuneSelection, attuneNames, repairSelection]);
  useEffect(() => { onReport?.(report); }, [onReport, report]);
  // With Toughness tracked, the amount lost is read once the benefits apply (before this camp's own recovery line counts).
  const pc = usePlayCharacter();
  const trackedLoss = pc && pc.vitals.toughness !== undefined && pc.vitals.toughnessMax !== undefined
    ? Math.max(0, pc.vitals.toughnessMax - pc.vitals.toughness) : null;
  const benefitsApply = !!result && result.benefits !== 'unclear' && !needsEncounter;
  useEffect(() => {
    if (onReport && benefitsApply && lostToughness === '' && trackedLoss !== null) setLostToughness(String(trackedLoss));
  }, [onReport, benefitsApply, lostToughness, trackedLoss, setLostToughness]);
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
  const quantityField = (key: CampActivityId, label: string) => (
    <CampNumberField
      key={key} label={label} value={quantities[key] ?? ''}
      onChange={(value) => setDraft((previous) => ({ ...previous, quantities: { ...previous.quantities, [key]: value } }))}
      invalid={readInteger(quantities[key] ?? '') === null} disabled={lockedTreatment || (attunementBlocked && key === 'attune')}
    />
  );

  return (
    <section className="camp-calc" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>야영 계산기</h2>
      <div className="camp-grid">
        <ChoiceButtons label="Ration" value={hasRation ? 'available' : 'missing'} disabled={lockedTreatment}
          onChange={(next) => setField('hasRation', next === 'available')} options={[
            { value: 'available', label: '보유분 1개 사용' }, { value: 'missing', label: '보유분 없음' },
          ]} />
        {quantityField(CAMP_BARRICADE.id, CAMP_BARRICADE.label)}
      </div>
      <div className="camp-options">
        <label><input type="checkbox" checked={sleep} disabled={lockedTreatment} onChange={(event) => setField('sleep', event.target.checked)} /> 취침 (Sleep)</label>
        <label><input type="checkbox" checked={bedroll} disabled={lockedTreatment} onChange={(event) => setField('bedroll', event.target.checked)} /> 침낭 (Bedroll){carriesBedroll && draft.bedroll === null && ' · 장부'}</label>
        <label><input type="checkbox" checked={effectiveDarkness} disabled={lockedTreatment || domainDarkness} onChange={(event) => setField('darkness', event.target.checked)} /> 짙어지는 어둠 17–18</label>
      </div>
      {sleep && <p>취침 중에는 방어벽만 설치할 수 있습니다.</p>}
      <TogglePanel className="camp-activities" label="요리 · 제작 · 그 밖의 야영 활동" open={activitiesOpen} onOpenChange={setActivitiesOpen}
        badge={activityCount || undefined}>
        {attunementBlocked && <p>짙어지는 어둠 19–20 · 야영 중 아이템 조율 불가</p>}
        <fieldset className="camp-grid" disabled={sleep || lockedTreatment}>
          <legend className="sr-only">추가 야영 활동</legend>
          {CAMP_ACTIVITIES.filter(({ id: key }) => !linked || !LINKED_ACTIVITIES.has(key)).map(({ id: key, label }) => quantityField(key, label))}
          <label className="camp-amulets">
            <input type="checkbox" checked={swapAmulets} onChange={(event) => setField('swapAmulets', event.target.checked)} /> Mastery Amulet 교체
          </label>
        </fieldset>
        {linked && <>
          <fieldset className="camp-options camp-treatments" disabled={sleep || lockedTreatment}>
            <legend>Heal Condition · 상태 치료</legend>
            {available.map(({ id: condition, label }) => <label key={condition}>
              <input type="checkbox" checked={treatment.includes(condition)} disabled={roll !== null} onChange={(event) => {
                const checked = event.target.checked;
                setDraft((previous) => ({ ...previous, treatConditions: [
                  ...(previous.treatConditions ?? []).filter((id) => id !== condition), ...(checked ? [condition] : []),
                ] }));
              }} /> {label}</label>)}
            <div className="camp-grid">{quantityField('treat', available.length ? '그 밖에 시트의 상태 수' : '치료할 상태 수')}</div>
            <p>상태마다 Bandage 1개와 Exhaustion +1. Medicine 판정 없이 야영 판정을 기록할 때 치료합니다.</p>
          </fieldset>
          <fieldset className="camp-options camp-treatments" disabled={sleep || lockedTreatment || attunementBlocked}>
            <legend>Attune · 마법 아이템 조율</legend>
            {attuneCandidates.map(({ item, propertiesId }) => {
              const checked = attuneSelection.some(({ id: itemId }) => itemId === item.id);
              return <label key={item.id}>
                <input type="checkbox" checked={checked} disabled={roll !== null} onChange={(event) => {
                  const on = event.target.checked;
                  setChoices('attuneItems', (previous) => [...previous.filter(({ id: itemId }) => itemId !== item.id),
                    ...(on ? [{ id: item.id, name: item.name, propertiesId }] : [])]);
                }} /> {item.name}</label>;
            })}
            {roll !== null && attuneSelection.filter(({ id: itemId }) => !attuneCandidates.some(({ item }) => item.id === itemId)).map(({ id: itemId, name }) =>
              <label key={itemId}><input type="checkbox" checked disabled /> {name}</label>)}
            <div className="camp-grid">{quantityField('attune', attuneCandidates.length ? '장부에 없는 조율 아이템 수' : '조율할 마법 아이템 수')}</div>
            <p>{attuneCandidates.length ? '아이템마다 Attunement Crystal 1개와 Exhaustion +1. 야영 판정을 기록하면 희귀도와 속성을 굴립니다.'
              : '장부에 미조율 마법 아이템이 없습니다. 아이템마다 Attunement Crystal 1개와 Exhaustion +1.'}</p>
          </fieldset>
          <fieldset className="camp-options camp-treatments" disabled={sleep || lockedTreatment}>
            <legend>Repair · 장비 수리</legend>
            {[...repairCandidates.map(({ item, base }) => ({ id: item.id, name: item.name, before: item.integrity!, base })),
              ...(roll !== null ? repairSelection.filter(({ id: itemId }) => !repairCandidates.some(({ item }) => item.id === itemId))
                .map(({ id: itemId, name, before }) => ({ id: itemId, name, before, base: null })) : [])].map(({ id: itemId, name, before, base }) => {
              const choice = repairSelection.find(({ id: picked }) => picked === itemId);
              const targets = repairTargets(before);
              return <div key={itemId} className="camp-repair">
                <label>
                  <input type="checkbox" checked={!!choice} disabled={roll !== null} onChange={(event) => {
                    const on = event.target.checked;
                    setChoices('repairItems', (previous) => [...previous.filter(({ id: picked }) => picked !== itemId),
                      ...(on ? [{ id: itemId, name, before, ...(base ? { after: base } : {}) }] : [])]);
                  }} /> {name.split(' · ')[0]} · 내구도 {showIntegrity(before)}</label>
                {choice && targets.length > 0 && <ChoiceButtons label="수리 후 내구도" value={choice.after ?? ''} disabled={roll !== null}
                  onChange={(after) => setChoices('repairItems', (previous) => previous.map((picked) =>
                    picked.id === itemId ? { ...picked, after: after as ArmorDie } : picked))}
                  options={targets.map((die) => ({ value: die, label: die === base ? `${die} · 원래 값` : die }))} />}
              </div>;
            })}
            <div className="camp-grid">{quantityField('repair', repairCandidates.length ? '장부 밖에서 수리할 장비 수' : '수리할 장비 수')}</div>
            <p>장비마다 Crafting Supplies 2개. 고치는 개수와 관계없이 Exhaustion +2, 야영 판정 −2.</p>
          </fieldset>
        </>}
      </TogglePanel>
      {inventory && plan && roll === null && Object.keys(plan.spent).length > 0 && <CampStock spent={plan.spent} inventory={inventory} />}
      <div className="camp-grid">
        <CampNumberField label="기타 판정 보정" value={other} onChange={(value) => setField('other', value)} canBeNegative
          disabled={lockedTreatment} invalid={extraCheck === null} error="정수 보정을 입력하세요." />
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
          </form>
        ) : (
          <CampNumberField label="직접 굴린 D20" value={die} onChange={(value) => setField('die', value)} placeholder="1–20"
            invalid={die.trim() !== '' && roll === null} error="1–20 사이의 정수를 입력하세요." />
        )}
      </div>
      {rangeError && <p className="field-err" role="alert">합계를 계산할 수 있도록 수량이나 보정을 줄여 주세요.</p>}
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
      {result && roll !== null && plan && (
        <>
          <div className="verdict camp-verdict" role="status">
            <b>{result.passed ? '야영 판정 성공' : '야영 판정 실패'}</b>
            <span>D20 {roll} {signed(plan.check)} = {result.total}</span>
            {!result.passed && <p>{onEncounter && !needsEncounter ? '전투를 마쳤습니다. 아래에서 야영 혜택을 확인하세요.' : '전투 조우를 해결한 뒤 야영 혜택을 적용하세요.'}</p>}
            {result.benefits === 'unclear' && <p>Ration 부족과 판정 실패가 겹쳤습니다. 두 절반 처리를 어떻게 합치는지는 룰북에 명시되어 있지 않습니다.</p>}
          </div>
          {attuneSelection.length > 0 && <section className="camp-attunement" aria-label="야영 조율 굴림">
            <h3>조율한 아이템의 희귀도와 속성</h3>
            {attuneSelection.map((choice) => <CampAttunement key={choice.id} choice={choice} onName={reportAttunement} />)}
          </section>}
          {!result.passed && (onEncounter ? needsEncounter && <button className="btn primary camp-encounter" type="button" onClick={() => {
            setEncounterKey(planKey);
            setLostToughness('');
            setSanityDie('');
            onEncounter(planKey);
          }}>야영 중 조우로</button> : <XRef id="t-encounter-general">전투 조우 표 열기</XRef>)}
          {result.benefits !== 'unclear' && !needsEncounter && (
            <CampBenefits
              benefit={result.benefits}
              missingRation={plan.ration === 'missing'}
              lostToughness={lostToughness} setLostToughness={setLostToughness}
              sanityDie={sanityDie} setSanityDie={setSanityDie}
              open={recoveryOpen} onOpen={setRecoveryOpen} showRollControls={!!onReport}
            />
          )}
        </>
      )}
      <div className="camp-links">
        <XRef id="setting-camp">야영 규칙</XRef>
        <XRef id="camp-activities">야영 활동</XRef>
        {result && <XRef id="exhaustion">Exhaustion 규칙</XRef>}
      </div>
    </section>
  );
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
  benefit, missingRation, lostToughness, setLostToughness, sanityDie, setSanityDie, open, onOpen, showRollControls,
}: {
  benefit: CampBenefit;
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
  const { lost, sanity, toughness, sanityRecovery, exhaustion } = recoveryAmounts(benefit, lostToughness, sanityDie);

  return (
    <section className="camp-benefits" aria-label="야영 기본 혜택">
      <h3>야영 기본 혜택{half && ' 절반(내림)'}</h3>
      {missingRation && <p>먹을 Ration이 없습니다.</p>}
      <dl className="camp-ledger">
        <div><dt>Toughness</dt><dd>{toughness}</dd></div>
        <div><dt>Health</dt><dd>{half ? '0' : '+1'}</dd></div>
        <div><dt>Sanity</dt><dd>{sanityRecovery}</dd></div>
        <div><dt>Exhaustion</dt><dd>{exhaustion}</dd></div>
      </dl>
      <TogglePanel className="camp-activities" label="회복량 직접 계산" open={open} onOpenChange={onOpen}>
        <div className="camp-grid">
          <CampNumberField label="잃은 Toughness" value={lostToughness} onChange={setLostToughness} invalid={lost === null} />
          {!showRollControls && <CampNumberField label="Sanity D4 결과" value={sanityDie} onChange={setSanityDie} placeholder="1–4"
            invalid={sanityDie.trim() !== '' && sanity === null} error="1–4 사이의 정수를 입력하세요." />}
        </div>
        {showRollControls && <JournalRoll die="D4" label="야영 Sanity 회복" value={sanity}
          onValue={(value) => setSanityDie(String(value))} resultText={`Sanity ${sanityRecovery}`} />}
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
