import { CHARACTER_LOG_SLOT, usePlayCharacter } from '../../lib/play-character';
import { PlayDraftScope, usePlayDraft, usePlayRoll } from '../../lib/play-draft';
import type { PaperChange } from '../../lib/play-inventory';
import { playAction } from '../../lib/play-roll-history';
import { NO_SHEET_EFFECTS, SHEET_EFFECTS_SLOT, sheetEffectRule, type SheetEffect } from '../../lib/skill-effects';
import { PhysicalDiceRoll } from '../PhysicalDiceRoll';

/** Criticals and fumbles whose die changes the sheet. They stay here until rolled, even after the check itself is gone. */
export function PlaySheetEffects() {
  const play = usePlayDraft();
  const pc = usePlayCharacter();
  const commit = usePlayRoll();
  const effects = (play?.slots[SHEET_EFFECTS_SLOT] as readonly SheetEffect[] | undefined) ?? NO_SHEET_EFFECTS;
  if (!play || !effects.length) return null;
  const finish = (id: string) => play.write(play.generation, SHEET_EFFECTS_SLOT,
    (previous: readonly SheetEffect[]) => previous.filter((effect) => effect.id !== id), NO_SHEET_EFFECTS);
  return (
    <section className="play-sheet-effects" aria-label="대성공·대실패 효과">
      {effects.map(({ id, rule }) => {
        const { title, dice, text } = sheetEffectRule(rule);
        return <PlayDraftScope key={id} name={`sheet-effect-${id}`} root>
          <PhysicalDiceRoll label={title} dice={dice} onValue={({ total }) => {
            play.write(play.generation, CHARACTER_LOG_SLOT, (previous: PaperChange[]) => [...previous, { id: `critical-${id}`, text: text(total, pc) }], []);
            finish(id);
          }} />
          <button type="button" className="btn ghost" onClick={() => commit(() => finish(id), playAction(`${title} · 건너뛰기`))}>이 효과 건너뛰기</button>
        </PlayDraftScope>;
      })}
    </section>
  );
}
