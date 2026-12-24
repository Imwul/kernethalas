import type { ReactNode } from 'react';
import { useDiceTray } from '../../lib/dice-tray';
import '../../styles/roll-group.css';

/** A named roll with its result: a framed fieldset on pages, one line (name · die · result) on the play desk. */
export function RollGroup({ name, dice, className, children }: {
  name: ReactNode;
  dice: string;
  className: string;
  children: ReactNode;
}) {
  const tray = useDiceTray();
  if (!tray) return <fieldset className={className}><legend>{name} {dice}</legend>{children}</fieldset>;
  // The die is on the slot beside the name, so only screen readers hear it with the name.
  return <div className="roll-line" role="group" aria-label={`${name} ${dice}`}><span className="roll-line-name">{name}</span>{children}</div>;
}
