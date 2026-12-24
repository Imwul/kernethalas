import type { ReactNode } from 'react';
import { pickDie, useDiceTray, useIsTrayTarget } from '../../lib/dice-tray';
import type { usePlayRollField } from '../../lib/play-draft';
import { IDie } from '../icons';
import '../../styles/dice-slot.css';

/**
 * One die of a tool. With a dice tray on screen it is a small chip that names the die and shows its result; tapping it
 * points the tray at this die. The tool's own field, confirm and roll buttons (`children`) stay in the page as the
 * channel the tray writes through, out of sight and out of the tab order. Without a tray, `children` is all there is.
 */
export function DiceSlot({ field, value, disabled, children }: {
  field: ReturnType<typeof usePlayRollField>;
  /** The result, when the card does not already show it beside the slot. */
  value?: ReactNode;
  /** The die cannot be rolled yet (its size is not chosen). */
  disabled?: boolean;
  children: ReactNode;
}) {
  const tray = useDiceTray();
  const key = field['data-play-roll-field'];
  const current = useIsTrayTarget(key);
  if (!tray) return <>{children}</>;
  const pending = field['data-play-roll-pending'] !== undefined;
  const die = field['data-play-roll-die'];
  const shown = value !== undefined && value !== null && value !== '';
  const note = current ? '아래에서 입력' : pending ? '대기' : shown ? '' : '다시 입력';
  return (
    <div className="dice-slot" data-state={current ? 'next' : pending ? 'waiting' : 'done'}>
      <button type="button" className="dice-slot-face" disabled={disabled} aria-pressed={current}
        aria-label={`${field['data-play-roll-label']} ${die} · ${shown ? `${typeof value === 'string' || typeof value === 'number' ? `${value} · ` : ''}고치기` : pending ? '트레이에서 입력' : '다시 입력'}`}
        onClick={() => pickDie(key)}>
        <IDie /><span className="dice-slot-die">{die}</span>
        {shown && <span className="readout readout-inline">{value}</span>}
        {note && <span className="dice-slot-note">{note}</span>}
      </button>
      <div className="dice-channel" data-roll-channel="">{children}</div>
    </div>
  );
}
