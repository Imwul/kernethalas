import { useEffect, useId, useRef, useState } from 'react';
import { tableById } from '../content';
import { rollDie, tableSides } from '../lib/dice';
import { journalPropertyText, journalRarity, journalRow, journalRowName, potionJournalLine, propertyCount } from '../lib/loot-journal';
import { automaticRollSides, readOracleValue, rollTable } from '../lib/oracle';
import { PlayDraftScope, useClearPlayDraftScope, usePlayDraftState, usePlayRoll, usePlayRollField, usePlayRollInput } from '../lib/play-draft';
import type { PlayRollDetails } from '../lib/play-roll-history';
import { gearCount, type GearEffect } from '../lib/play-inventory';
import { useGearEffects } from '../lib/play-gear-effects';
import { CopyButton, XRef } from './bits';
import { PhysicalSkillRoll, skillCheckSucceeded } from './PhysicalSkillRoll';
import { PlayDieHint, PlayZeroKey } from './play/PlayDieHints';
import { TogglePanel } from './TogglePanel';
import '../styles/loot-journal.css';
import { RollButton } from './RollButton';
import { ChoiceButtons } from './ChoiceButtons';
import { GROWTH_SKILLS } from '../lib/skill-growth';

const CHOSEN_SKILL = /^원하는 Skill \+(\d+)$/;

type JournalRollProps = {
  value: number | null;
  onValue: (value: number) => void;
  resultText?: string;
  breakdown?: string;
  fieldKey?: string;
  rollContext?: string;
  once?: boolean;
} & ({ tableId: string; label?: string } | { die: 'D4' | 'D6' | 'D10' | 'D20' | 'D100'; label: string });

export function JournalRoll({ label, value, onValue, resultText, breakdown, fieldKey, rollContext, once = false, ...source }: JournalRollProps) {
  const id = useId();
  const [invalid, setInvalid] = useState(false);
  const submitted = useRef(false);
  const commitRoll = usePlayRoll();
  const table = 'tableId' in source ? tableById.get(source.tableId) : undefined;
  const dice = table?.dice ?? ('die' in source ? source.die : '');
  const sides = tableSides(dice);
  const action = label ?? table?.ko ?? '주사위';
  const key = fieldKey ?? `journal:${action}`;
  const suffix = rollContext ? `:${rollContext}` : '';
  const [typed, setTyped] = usePlayRollInput(`${key}${suffix}:${dice}`);
  const field = usePlayRollField(`${key}${suffix}`, action, dice, value !== null && !typed, sides === 100);
  const legacyField = suffix ? field['data-play-roll-field'].slice(0, -suffix.length) : undefined;
  if (sides === null) return null;
  const row = table && journalRow(table.id, value);
  const canRoll = !table || automaticRollSides(table) !== null;
  const commit = (roll: number, source: PlayRollDetails['source']) => {
    if (once && submitted.current) return;
    submitted.current = true;
    commitRoll(() => onValue(roll), { label: action, dice, value: sides === 100 && roll === 100 ? '00' : String(roll),
      source, field: field['data-play-roll-field'], breakdown });
    setTyped('');
    setInvalid(false);
  };
  return (
    <fieldset className="loot-roll">
      <legend>{label ?? table?.ko} {dice}</legend>
      <form className="loot-roll-form" data-play-roll noValidate onSubmit={(event) => {
        event.preventDefault();
        const roll = readOracleValue(typed.trim(), sides);
        if (roll === null) setInvalid(true);
        else commit(roll, 'manual');
      }}>
        <div className="field">
          <label htmlFor={id}>직접 굴린 값</label><PlayDieHint dice={dice} sides={sides} />
          <input id={id} inputMode="numeric" {...field} data-play-roll-legacy-field={legacyField} autoComplete="off" value={typed}
            placeholder={sides === 100 ? '1–100' : `1–${sides}`}
            aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined} onChange={(event) => {
              setTyped(event.target.value);
              setInvalid(false);
            }} />
        </div>
        {sides === 100 && <PlayZeroKey onInput={() => { setTyped('00'); setInvalid(false); }} />}
        <button type="submit" className="btn ghost">확인</button>
        {canRoll && (
          <RollButton onClick={() => {
            const roll = table ? rollTable(table) : rollDie(sides);
            if (roll !== null) commit(roll, 'app');
          }}>{dice} 굴리기</RollButton>
        )}
        {invalid && <p id={`${id}-error`} className="field-err" role="alert">1–{sides}{sides === 100 && ' 또는 00'}을 입력하세요.</p>}
      </form>
      {value !== null && (
        <div className="loot-roll-result" role="status">
          <span className="readout">{value}</span>
          <span>{resultText ?? row?.ko}</span>
        </div>
      )}
    </fieldset>
  );
}

function JournalLine({ text }: { text: string }) {
  return (
    <section className="loot-journal-line" aria-label="저널용 한 줄">
      <h3>저널용 한 줄</h3>
      <p>{text}</p>
      <CopyButton text={text} label="저널 문장 복사" />
    </section>
  );
}

type PotionMethod = '' | 'medicine-check' | 'medicine' | 'failed' | 'drank' | 'stone';

type JournalResult = (text: string, gear?: GearEffect) => void;

function PotionJournal({ onJournalChange }: { onJournalChange?: JournalResult }) {
  // Core p.240: with a Borestian Stone in the ledger the potion is identified without a Medicine check.
  const [method, setMethod] = usePlayDraftState<PotionMethod>('potion-method', useGearEffects().borestian ? 'stone' : '');
  const [kindRoll, setKindRoll] = usePlayDraftState<number | null>('potion-kind', null);
  const [ageRoll, setAgeRoll] = usePlayDraftState<number | null>('potion-age', null);
  const [medicineAttempt, setMedicineAttempt] = usePlayDraftState('potion-medicine-attempt', 0);
  const [medicineChecked, setMedicineChecked] = usePlayDraftState('potion-medicine-checked', false);
  const clear = useClearPlayDraftScope();
  const potion = journalRow('t-potions', kindRoll);
  const aging = journalRow('t-potion-aging', ageRoll);
  const medicine = method === 'medicine' || method === 'failed' || method === 'medicine-check';
  const checked = medicineChecked || method === 'medicine' || method === 'failed';
  const identified = method === 'medicine' || method === 'drank' || method === 'stone';
  const text = identified && potion && aging ? potionJournalLine(potion, aging, method === 'drank') : '';
  useEffect(() => {
    onJournalChange?.(text, potion && aging && text && method !== 'drank'
      ? { kind: 'count', name: `${journalRowName(potion)} 물약${aging.min === 11 ? '' : ` (노화 ${ageRoll})`}`, amount: 1, weight: 'light' }
      : undefined);
  }, [onJournalChange, text, potion, aging, method, ageRoll]);

  const chooseMethod = (next: PotionMethod) => {
    setMethod(next);
    if (next === '') setMedicineChecked(false);
    else if (checked) setMedicineChecked(true);
    if (next === '' || next === 'medicine-check') {
      clear('potion-medicine');
      setMedicineAttempt((previous) => previous + 1);
      setKindRoll(null);
      setAgeRoll(null);
    }
  };

  return (
    <section className="loot-journal" aria-label="물약 기록">
      <div className="loot-journal-head">
        <h2>물약 기록</h2>
        {method !== '' && <button type="button" className="btn ghost" onClick={() => chooseMethod('')}>새 물약</button>}
      </div>
      <label className="field loot-select">
        <span>물약 감정</span>
        <select value={medicine ? 'medicine-check' : method} onChange={(event) => chooseMethod(event.target.value as PotionMethod)}>
          <option value="" disabled>감정 방법 선택</option>
          <option value="medicine-check" disabled={checked}>Medicine 판정</option>
          <option value="drank">마셔 봄</option>
          <option value="stone">Borestian Stone</option>
        </select>
      </label>
      {medicine && <PlayDraftScope name="potion-medicine">
        <PhysicalSkillRoll key={medicineAttempt} label="물약 감정 Medicine 판정" skill="Medicine" readOnly={checked}
          onResult={(result) => {
            setMethod(skillCheckSucceeded(result) ? 'medicine' : 'failed');
            setMedicineChecked(true);
            setKindRoll(null);
            setAgeRoll(null);
          }} />
      </PlayDraftScope>}
      {method === 'failed' && <p className="loot-help">마셔 본 뒤 물약 종류를 정할 수 있습니다.</p>}
      {identified && (
        <JournalRoll tableId="t-potions" value={kindRoll} onValue={(roll) => {
          setKindRoll(roll);
          setAgeRoll(null);
        }} resultText={potion && journalRowName(potion)} />
      )}
      {potion && <JournalRoll key={kindRoll} tableId="t-potion-aging" rollContext={String(kindRoll)} value={ageRoll} onValue={setAgeRoll} />}
      {aging?.next && <div className="loot-refs">{aging.next.map(({ id }) => <XRef key={id} id={id} />)}</div>}
      {text && <JournalLine text={text} />}
    </section>
  );
}

type Attunement = '' | 'camp' | 'reason' | 'reason-roll';

export interface PropertyRoll {
  value: number;
  detail: number | null;
  /** The skill picked for a "원하는 Skill +N" property. */
  skill?: string;
}

interface MagicDraft {
  item: number | null;
  base: number | null;
  detail: number | null;
  mastery: number | null;
  attuned: Attunement;
  rarity: number | null;
  properties: (PropertyRoll | undefined)[];
  peculiarity: string;
}

const EMPTY_MAGIC_DRAFT: MagicDraft = {
  item: null, base: null, detail: null, mastery: null, attuned: '', rarity: null, properties: [], peculiarity: '',
};

type Rarity = NonNullable<ReturnType<typeof journalRarity>>;

/** Property slots for a rarity (core pp.224–229): each slot's roll, follow-up table and finished effect text. */
export function attunementSlots(propertiesId: string | undefined, rarity: Rarity | undefined, properties: (PropertyRoll | undefined)[],
  setProperties: (update: (previous: (PropertyRoll | undefined)[]) => (PropertyRoll | undefined)[]) => void) {
  const propertySlots = Array.from({ length: rarity ? propertyCount(rarity) : 0 }, (_, index) => {
    const selected = properties[index];
    const row = propertiesId ? journalRow(propertiesId, selected?.value ?? null) : undefined;
    const followUpId = row?.next?.find(({ id }) => id === 't-damage-type' || id === 't-enemy-type')?.id;
    const followUp = followUpId ? journalRow(followUpId, selected?.detail ?? null) : undefined;
    // Core p.229. These maximum-stat bonuses use a D10 when the property is determined.
    const fixedD10 = propertiesId === 't-props-gloves' && (row?.min === 15 || row?.min === 20);
    const text = row && rarity && journalPropertyText(row, rarity, {
      subject: followUp && journalRowName(followUp),
      fixedD10: fixedD10 ? selected?.detail ?? undefined : undefined,
    });
    // "원하는 Skill +N" names its skill once picked, so the play desk can add it to that skill's checks.
    const choosesSkill = !!text && CHOSEN_SKILL.test(text);
    const effect = choosesSkill && selected?.skill ? text.replace(CHOSEN_SKILL, `${selected.skill} +$1`) : text;
    const complete = !!row && (!followUpId || !!followUp) && (!fixedD10 || selected?.detail != null) && (!choosesSkill || !!selected?.skill);
    return { selected, followUpId, fixedD10, choosesSkill, effect, complete };
  });
  const changeProperty = (index: number, selected: PropertyRoll) => {
    setProperties((previous) => propertySlots.map((_, i) => i === index ? selected : previous[i]));
  };
  return { propertySlots, changeProperty };
}

export function AttunementRolls({ rarityRoll, rarity, slots, propertiesId, onRarity, onProperty, rollContext = '' }: {
  rarityRoll: number | null;
  rarity: Rarity | undefined;
  slots: ReturnType<typeof attunementSlots>['propertySlots'];
  propertiesId: string;
  onRarity: (roll: number) => void;
  onProperty: (index: number, selected: PropertyRoll) => void;
  rollContext?: string;
}) {
  const context = (rest: string) => [rollContext, rest].filter(Boolean).join(':');
  return <>
    <JournalRoll tableId="t-item-rarity" value={rarityRoll} onValue={onRarity} rollContext={rollContext || undefined}
      resultText={rarity && `${rarity} · 속성 ${propertyCount(rarity)}개`} />
    {rarity && slots.map(({ selected, followUpId, fixedD10, choosesSkill, effect }, index) => (
      <div className="loot-property" key={`${rarity}-${index}`}>
        <JournalRoll tableId={propertiesId} label={`속성 ${index + 1}`} rollContext={context(rarity)} value={selected?.value ?? null}
          onValue={(value) => onProperty(index, { value, detail: null })}
          resultText={effect} />
        {selected && followUpId && (
          <JournalRoll key={`${selected.value}-${followUpId}`} tableId={followUpId} rollContext={context(`${rarity}:${index}:${selected.value}`)} value={selected.detail}
            onValue={(detail) => onProperty(index, { ...selected, detail })} />
        )}
        {selected && fixedD10 && (
          <JournalRoll key={selected.value} die="D10" label="속성 수치" rollContext={context(`${rarity}:${index}:${selected.value}`)} value={selected.detail}
            onValue={(detail) => onProperty(index, { ...selected, detail })} />
        )}
        {selected && choosesSkill && <ChoiceButtons label={`속성 ${index + 1}을 받을 Skill`} value={selected.skill ?? null}
          onChange={(skill) => onProperty(index, { ...selected, skill })}
          options={GROWTH_SKILLS.map((skill) => ({ value: skill, label: skill }))} />}
      </div>
    ))}
    {slots.length > 1 && <p className="loot-help">같은 속성이 나오면 중첩합니다.</p>}
  </>;
}

function MagicItemJournal({ onJournalChange }: { onJournalChange?: JournalResult }) {
  const [draft, setDraft] = usePlayDraftState<MagicDraft>('magic-item', EMPTY_MAGIC_DRAFT);
  const clear = useClearPlayDraftScope();
  const resetItem = (next: MagicDraft) => {
    clear('magic-reason');
    setDraft(next);
  };
  const item = journalRow('t-item', draft.item);
  const baseId = item?.next?.find(({ id }) => id === 't-random-weapon' || id === 't-random-armor')?.id;
  const base = baseId ? journalRow(baseId, draft.base) : undefined;
  const detailId = baseId === 't-random-armor' ? base?.next?.[0]?.id : undefined;
  const detail = detailId ? journalRow(detailId, draft.detail) : undefined;
  const mastery = item?.label === 'Amulet' ? journalRow('t-random-mastery', draft.mastery) : undefined;
  const baseReady = !!item && (!baseId || (!!base && (!detailId || !!detail)));
  const amulet = item?.label === 'Amulet';
  const propertiesId = item?.next?.find(({ id }) => id.startsWith('t-props-'))?.id;
  const attuned = draft.attuned === 'camp' || draft.attuned === 'reason';
  const rarity = attuned ? journalRarity(journalRow('t-item-rarity', draft.rarity)) : undefined;
  const lookups = (detail ?? base)?.next?.filter(({ id }) => tableById.get(id)?.dice === '—') ?? [];
  const { propertySlots, changeProperty } = attunementSlots(propertiesId, rarity, draft.properties, (properties) =>
    setDraft((previous) => ({ ...previous, properties: properties(previous.properties) })));
  const itemName = item && [journalRowName(item), base && journalRowName(base), detail && journalRowName(detail)].filter(Boolean).join(' ');
  const note = draft.peculiarity.trim();
  const text = itemName && baseReady && (amulet
    ? mastery && [`${itemName} · Mastery ${journalRowName(mastery)}`, note].filter(Boolean).join(' · ')
    : [itemName, rarity ?? (attuned ? '감정함' : '미조율'),
      ...propertySlots.flatMap(({ effect, complete }) => effect && complete ? [effect] : []),
      rarity && propertySlots.some(({ complete }) => !complete) ? '속성 확인 중' : '',
      note,
    ].filter(Boolean).join(' · '));
  useEffect(() => { onJournalChange?.(text || '', text && itemName ? gearCount(text, 1) : undefined); }, [onJournalChange, text, itemName]);

  return (
    <section className="loot-journal" aria-label="마법 아이템 기록">
      <div className="loot-journal-head">
        <h2>마법 아이템 기록</h2>
        {item && <button type="button" className="btn ghost" onClick={() => resetItem(EMPTY_MAGIC_DRAFT)}>새 아이템</button>}
      </div>
      <JournalRoll tableId="t-item" value={draft.item} onValue={(roll) => resetItem({ ...EMPTY_MAGIC_DRAFT, item: roll })} />
      {baseId && <JournalRoll key={`${draft.item}-base`} tableId={baseId} rollContext={String(draft.item)} value={draft.base} onValue={(roll) => {
        resetItem({ ...EMPTY_MAGIC_DRAFT, item: draft.item, base: roll, peculiarity: draft.peculiarity });
      }} />}
      {detailId && <JournalRoll key={`${base?.min}-detail`} tableId={detailId} rollContext={`${draft.item}:${draft.base}`} value={draft.detail} onValue={(roll) => {
        resetItem({ ...EMPTY_MAGIC_DRAFT, item: draft.item, base: draft.base, detail: roll, peculiarity: draft.peculiarity });
      }} />}
      {lookups.length > 0 && <div className="loot-refs">{lookups.map(({ id }) => <XRef key={id} id={id} />)}</div>}
      {amulet && <JournalRoll tableId="t-random-mastery" value={draft.mastery} onValue={(roll) => setDraft({ ...draft, mastery: roll })} />}
      {mastery?.next && <div className="loot-refs">{mastery.next.map(({ id }) => <XRef key={id} id={id} />)}</div>}
      {baseReady && propertiesId && (
        <>
          <label className="field loot-select">
            <span>아이템 조율</span>
            <select value={draft.attuned === 'reason' ? 'reason-roll' : draft.attuned} onChange={(event) => {
              const method = event.target.value as Attunement;
              clear('magic-reason');
              setDraft(method === 'camp' ? { ...draft, attuned: method } : { ...draft, attuned: method, rarity: null, properties: [] });
            }}>
              <option value="">미조율</option>
              <option value="camp">캠프에서 조율함</option>
              <option value="reason-roll">이미 굴린 Reason 판정 입력</option>
            </select>
          </label>
          {(draft.attuned === 'reason-roll' || draft.attuned === 'reason') && <>
            <p className="loot-help">앞서 굴린 Reason이 대성공이면 이 아이템을 즉시 감정할 수 있습니다.</p>
            <PlayDraftScope name="magic-reason">
              <PhysicalSkillRoll label="감정에 사용할 Reason 판정" skill="Reason" existingRoll readOnly={draft.attuned === 'reason'}
                onResult={(result) => {
                  setDraft((current) => ({ ...current, attuned: result.outcome === 'critical' ? 'reason' : 'reason-roll', rarity: null, properties: [] }));
                }} />
            </PlayDraftScope>
          </>}
          {!attuned && <p className="loot-help"><XRef id="attunement">조율</XRef>한 뒤 희귀도와 속성을 굴립니다.</p>}
          {attuned && propertiesId && <AttunementRolls rarityRoll={draft.rarity} rarity={rarity} slots={propertySlots} propertiesId={propertiesId}
            onRarity={(roll) => setDraft({ ...draft, rarity: roll, properties: [] })} onProperty={changeProperty} />}
        </>
      )}
      {baseReady && (
        <TogglePanel className="loot-appearance" label="외형 메모 (선택)" badge={draft.peculiarity.trim() ? '1' : undefined}>
          <XRef id="t-peculiarity">특이점 표 열기</XRef>
          <label className="field"><span>외형 한 줄</span>
            <input value={draft.peculiarity} onChange={(event) => setDraft({ ...draft, peculiarity: event.target.value })} />
          </label>
        </TogglePanel>
      )}
      {text && <JournalLine text={text} />}
    </section>
  );
}

export function LootJournal({ kind, onJournalChange }: { kind: 'potion' | 'magic-item'; onJournalChange?: JournalResult }) {
  return kind === 'potion' ? <PotionJournal onJournalChange={onJournalChange} /> : <MagicItemJournal onJournalChange={onJournalChange} />;
}
