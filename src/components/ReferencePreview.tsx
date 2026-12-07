import { entryById, procById, rulingById, tableById } from '../content';
import type { OracleViewState } from '../lib/oracle';
import { OracleBody } from '../views/Oracle';
import { Cite, Notes, VChip, XRef } from './bits';
import { EntryBody } from './EntryBody';
import type { ReferenceFrame } from './ReferencePanel';
import { RulingBody } from './RulingBody';
import { RulingNote } from './RulingNote';
import { procedureTools } from './procedure-tools';

/** What the reference panel shows for one frame: a rule entry, a table, a procedure with its tool, or a ruling. */
export function PreviewBody({ frame, onViewChange }: { frame: ReferenceFrame; onViewChange: (change: OracleViewState) => void }) {
  const { id } = frame;
  const e = entryById.get(id);
  if (e) return <EntryBody e={e} compact hideTitle />;
  const table = tableById.get(id);
  if (table) return (
    <article className="preview-detail">
      <div className="marks"><VChip v={table.verification} /> <Cite source={table.source} /></div>
      <p className="usage">{table.usage}</p>
      <RulingNote id={table.id} />
      <OracleBody t={table} value={frame.result ?? null} onValue={(value) => onViewChange({ result: value ?? undefined })}
        only={frame.only ?? true} onOnly={(only) => onViewChange({ only })}
        encounterPlace={frame.encounterPlace ?? null} onEncounterPlace={(encounterPlace) => onViewChange({ encounterPlace })} compact />
    </article>
  );
  const procedure = procById.get(id);
  const Tool = procedureTools[id];
  if (procedure) return (
    <article className="preview-detail">
      <div className="marks"><VChip v={procedure.verification} /> <Cite source={procedure.source} /></div>
      <p className="summary">{procedure.summary}</p>
      {Tool && <Tool />}
      <ol className="steps">
        {[...procedure.nodes].sort((a, b) => a.row - b.row || a.col - b.col).map((node) => (
          <li key={node.id}>
            <strong>{node.title}</strong>
            <p>{node.body}</p>
            <div className="preview-links">{[...(node.refs ?? []), ...(node.tables ?? [])].map((target) => <XRef key={target} id={target} showKind />)}</div>
          </li>
        ))}
      </ol>
      <Notes notes={procedure.notes} />
    </article>
  );
  const ruling = rulingById.get(id);
  if (!ruling) return null;
  return (
    <article className="preview-detail">
      <RulingBody ruling={ruling} showVerification compare />
    </article>
  );
}
