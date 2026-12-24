import { useId, type ReactNode } from 'react';
import '../../styles/check-row.css';

/**
 * One side of a check on one line, in the order it is read: who rolls, the score, Advantage/Disadvantage, the die.
 * The columns have fixed widths, so the rows of an opposed check line up under each other.
 */
export function CheckRow({ name, note, label, children }: {
  name: ReactNode;
  /** What the score is, under the name (e.g. the Skill). */
  note?: ReactNode;
  /** The group's accessible name, when the visible name alone is not enough. */
  label?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="check-row" role="group" aria-label={label} aria-labelledby={label ? undefined : id}>
      <div className="check-row-name"><span id={id}>{name}</span>{note && <small>{note}</small>}</div>
      {children}
    </div>
  );
}
