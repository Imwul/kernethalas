import { ChoiceButtons } from './ChoiceButtons';
import { DiceSlot } from './ui/DiceSlot';
import { useDiceTray } from '../lib/dice-tray';
import { useId, useState } from 'react';
import { rollDie } from '../lib/dice';
import { readOracleValue } from '../lib/oracle';
import { usePlayDraftState, usePlayRoll, usePlayRollField, usePlayRollInput } from '../lib/play-draft';
import { usePlayCharacter } from '../lib/play-character';
import type { PlayRollDetails } from '../lib/play-roll-history';
import { XRef } from './bits';
import '../styles/tension-tool.css';

const TENSION_DICE = [10, 8, 6, 4] as const;

export type TensionDie = (typeof TENSION_DICE)[number];

/** The die the Tension Die starts and resets at: D8, or D10 with Tracker “Avoid Danger” (Core pp.50, 120). */
export function useTensionStart(): TensionDie {
  return usePlayCharacter()?.mastery.has('Avoid Danger') ? 10 : 8;
}

/** One step down the chain (D10 → D8 → D6 → D4); after D4 it resets to the starting die. */
export function nextTensionDie(die: TensionDie, start: TensionDie): TensionDie {
  return die === 10 ? 8 : die === 8 ? 6 : die === 6 ? 4 : start;
}

export interface TensionResult {
  sides: TensionDie;
  value: number;
  nextDie: TensionDie;
  darkness: boolean;
}

export function TensionTool({ onResult, showDarknessLink = true, initialSides, value, rollContext }: {
  onResult?: (result: TensionResult) => void;
  showDarknessLink?: boolean;
  initialSides?: TensionDie;
  value?: TensionResult | null;
  rollContext?: string;
} = {}) {
  const id = useId();
  const start = useTensionStart();
  const dice = TENSION_DICE.filter((die) => die !== 10 || start === 10);
  const suffix = rollContext ? `:${rollContext}` : '';
  const [selected, setSelected] = usePlayDraftState<TensionDie | null>(`tension-selected${suffix}`, null);
  const [manual, setManual] = usePlayRollInput(`tension${suffix}`);
  const [invalid, setInvalid] = useState(false);
  const [localResult, setLocalResult] = useState<TensionResult | null>(null);
  const commitRoll = usePlayRoll();
  const result = value === undefined ? localResult : value;
  const sides = selected ?? result?.sides ?? initialSides ?? start;
  const field = usePlayRollField('tension', '긴장 주사위', `D${sides}`, !!result && !manual);
  const tray = useDiceTray();
  const apply = (die: TensionDie, rolled: number, source: PlayRollDetails['source']) => {
    const next = { sides: die, value: rolled, nextDie: rolled <= 2 ? nextTensionDie(die, start) : die, darkness: die === 4 && rolled <= 2 };
    commitRoll(() => {
      if (value === undefined) setLocalResult(next);
      onResult?.(next);
    }, { label: '긴장 주사위', dice: `D${die}`, value: String(rolled), source, field: field['data-play-roll-field'] });
    setSelected(null);
    setManual('');
    setInvalid(false);
  };

  return (
    <div className="tension-tool">
      {!tray && <div className="tension-rolls" role="group" aria-label="긴장 주사위 굴리기">
        {dice.map((die) => (
          <button key={die} type="button" className="btn ghost" aria-label={`D${die} 굴리기`}
            data-play-own-roll={die === sides ? '' : undefined} onClick={() => apply(die, rollDie(die), 'app')}>
            D{die}
          </button>
        ))}
      </div>}
      <form className={tray ? 'dice-row' : 'tension-manual'} data-play-roll noValidate onSubmit={(event) => {
        event.preventDefault();
        const value = readOracleValue(manual.trim(), sides);
        if (value === null) setInvalid(true);
        else apply(sides, value, 'manual');
      }}>
        {tray ? <ChoiceButtons label="긴장 주사위 크기" value={sides} onChange={(die) => { setSelected(die); setInvalid(false); }}
          options={(dice.includes(sides) ? dice : [sides, ...dice]).map((die) => ({ value: die, label: `D${die}` }))} />
          : <label className="field"><span>현재 주사위</span>
          <select aria-label="긴장 주사위 크기" value={sides} onChange={(event) => {
            setSelected(Number(event.target.value) as TensionDie);
            setInvalid(false);
          }}>{(dice.includes(sides) ? dice : [sides, ...dice]).map((die) => <option key={die} value={die}>D{die}</option>)}</select>
        </label>}
        <DiceSlot field={field}>
        <label className="field"><span>굴린 값</span>
          <input aria-label="긴장 주사위 굴린 값" value={manual} inputMode="numeric" {...field} autoComplete="off" placeholder={`1–${sides}`}
            aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined}
            onChange={(event) => {
              setManual(event.target.value);
              setInvalid(false);
            }} />
        </label>
        <button type="submit" className="btn ghost" aria-label="긴장 주사위 확인">확인</button>
        {tray && <button type="button" data-play-own-roll="" onClick={() => apply(sides, rollDie(sides), 'app')}>굴리기</button>}
        </DiceSlot>
        {invalid && <p className="field-err" id={`${id}-error`} role="alert">1에서 {sides} 사이의 정수를 입력하세요.</p>}
      </form>
      <div className="tension-result" role="status">
        {result && (
          <>
            <div className="tension-value">
              <span>D{result.sides} 결과</span>
              <span className="readout">{result.value}</span>
            </div>
            <div className="tension-next">
              {result.darkness && showDarknessLink && <XRef id="t-growing-darkness">짙어지는 어둠 표 열기</XRef>}
              <span>{result.darkness && '표를 굴린 뒤 '}다음 긴장 주사위 <strong>D{result.nextDie}</strong>{result.darkness && start === 10 && ' (Avoid Danger)'}</span>
            </div>
          </>
        )}
      </div>
      <div className="tension-refs">
        <XRef id="tension-die">긴장 주사위 규칙</XRef>
        <XRef id="growing-darkness">짙어지는 어둠 규칙</XRef>
      </div>
    </div>
  );
}
