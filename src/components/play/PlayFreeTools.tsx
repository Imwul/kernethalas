import { useId, useState } from 'react';
import { parseDice, type CheckResult, type RollResult } from '../../lib/dice';
import { PlayDraftScope, usePlayDraftState } from '../../lib/play-draft';
import { PLAY_SKILL_PRESETS } from '../../lib/play-skill';
import { PhysicalDiceRoll } from '../PhysicalDiceRoll';
import { PhysicalSkillRoll } from '../PhysicalSkillRoll';
import '../../styles/play-help.css';

const QUICK_DICE = ['D4', 'D6', 'D8', 'D10', 'D12', 'D20', 'D100', '2D6'] as const;
const OUTCOME = { critical: '대성공', success: '성공', failure: '실패', fumble: '대실패' } as const;

/** "2d6 + 1" → "2D6+1"; null when it cannot be rolled. */
export function readDiceExpression(text: string) {
  const compact = text.replace(/\s+/g, '').toUpperCase();
  if (!compact) return null;
  const terms = compact.split(/\+(?=\d*D)/);
  return terms.every((term) => parseDice(term)) ? compact : null;
}

/**
 * For whatever the app does not model: an event that asks for a check, a house rule, a die the book names in passing.
 * Each check and roll lands in the place's roll history like any other, and can go into the journal note in one tap.
 */
export function PlayFreeTools({ onNote }: { onNote?: (line: string) => void }) {
  const id = useId();
  const [skill, setSkill] = usePlayDraftState<string>('free-skill', 'Perception');
  const [checkRun, setCheckRun] = usePlayDraftState('free-check-run', 0);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [exprText, setExprText] = usePlayDraftState('free-dice', 'D6');
  const [diceRun, setDiceRun] = usePlayDraftState('free-dice-run', 0);
  const [rolled, setRolled] = usePlayDraftState<RollResult | undefined>('free-dice-roll', undefined);
  const [noted, setNoted] = useState('');
  const expr = readDiceExpression(exprText);
  const note = (line: string) => {
    onNote?.(line);
    setNoted(line);
  };
  const checkLine = check && `${skill} 판정 · D100 ${check.read.value}${check.flippedRead ? '(뒤집음)' : ''} / ${check.skill} · ${OUTCOME[check.outcome]}`;
  const diceLine = rolled && rolled.expr === expr && `${rolled.expr} · ${rolled.dice.join(' + ')}${rolled.mod ? ` ${rolled.mod > 0 ? '+' : '−'} ${Math.abs(rolled.mod)}` : ''} = ${rolled.total}`;

  return (
    <section className="play-free-tools" aria-label="자유 굴림과 판정">
      <p className="play-free-note">앱이 다루지 않는 판정이나 주사위가 필요할 때 씁니다. 결과는 굴림 이력에 남고, 저널 메모로 보낼 수 있습니다.</p>

      <div className="play-free-block">
        <h3>Skill · 저항 판정</h3>
        <div className="field">
          <label htmlFor={`${id}-skill`}>판정할 수치</label>
          <select id={`${id}-skill`} value={skill} onChange={(event) => { setSkill(event.target.value); setCheck(null); setCheckRun((run) => run + 1); }}>
            {PLAY_SKILL_PRESETS.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        <PlayDraftScope name={`free-check-${checkRun}`} key={`${skill}-${checkRun}`}>
          <PhysicalSkillRoll label={`자유 판정 · ${skill}`} skill={skill} onResult={setCheck} onClear={() => setCheck(null)} />
        </PlayDraftScope>
        <div className="play-free-actions">
          {checkLine && onNote && <button type="button" className="btn ghost" disabled={noted === checkLine} onClick={() => note(checkLine)}>
            {noted === checkLine ? '저널 메모에 남김' : '저널 메모에 남기기'}</button>}
          <button type="button" className="btn ghost" onClick={() => { setCheck(null); setCheckRun((run) => run + 1); }}>새 판정</button>
        </div>
      </div>

      <div className="play-free-block">
        <h3>주사위</h3>
        <div className="tray play-free-dice" role="group" aria-label="자주 쓰는 주사위">
          {QUICK_DICE.map((die) => <button key={die} type="button" aria-pressed={expr === die}
            onClick={() => { setExprText(die); setRolled(undefined); setDiceRun((run) => run + 1); }}>{die}</button>)}
        </div>
        <div className="field">
          <label htmlFor={`${id}-expr`}>주사위 식</label>
          <input id={`${id}-expr`} value={exprText} autoComplete="off" placeholder="예: 2D6+1, D4+D6"
            aria-invalid={exprText.trim() !== '' && !expr || undefined} aria-describedby={`${id}-expr-hint`}
            onChange={(event) => { setExprText(event.target.value); setRolled(undefined); }} />
          <small id={`${id}-expr-hint`} className="choice-hint">{expr ? '굴린 주사위를 모두 더합니다. 피해 풀이라면 하나만 고르세요.'
            : 'D6, 2D6+1, D4+D6처럼 적어 주세요.'}</small>
        </div>
        {expr && <PlayDraftScope name={`free-dice-${diceRun}`} key={`${expr}-${diceRun}`}>
          <PhysicalDiceRoll label="자유 굴림" dice={expr} value={rolled} onValue={setRolled}
            resultText={(value) => value.dice.length > 1 ? `합계 · ${value.dice.join(' + ')}${value.mod ? ` ${value.mod > 0 ? '+' : '−'} ${Math.abs(value.mod)}` : ''}` : undefined} />
        </PlayDraftScope>}
        <div className="play-free-actions">
          {diceLine && onNote && <button type="button" className="btn ghost" disabled={noted === diceLine} onClick={() => note(diceLine)}>
            {noted === diceLine ? '저널 메모에 남김' : '저널 메모에 남기기'}</button>}
          {rolled && <button type="button" className="btn ghost" onClick={() => { setRolled(undefined); setDiceRun((run) => run + 1); }}>다시 굴리기</button>}
        </div>
      </div>
    </section>
  );
}
