import { useId, useState } from 'react';
import { PLAY_HELP, type PlayHelpItem, type PlayHelpStage } from '../../content/play-help';
import { useTrayShown } from '../../lib/dice-tray';
import { ruleForRoll } from '../../lib/roll-rules';
import { XRef } from '../bits';
import { ChoiceButtons } from '../ChoiceButtons';
import '../../styles/play-help.css';

type Scope = 'stage' | 'any' | 'app';

const norm = (text: string) => text.normalize('NFC').toLowerCase().replace(/[\s·.,?!'"()]/g, '');
const haystack = (item: PlayHelpItem) => norm(`${item.q} ${item.a} ${item.keys ?? ''}`);

/** Every word of the query must appear in the question, the answer or its search words. */
export function findPlayHelp(query: string, items: readonly PlayHelpItem[] = PLAY_HELP) {
  const words = query.split(/\s+/).map(norm).filter(Boolean);
  if (!words.length) return [];
  return items.filter((item) => {
    const text = haystack(item);
    return words.every((word) => text.includes(word));
  });
}

export function playHelpFor(stage: PlayHelpStage, scope: Scope) {
  return PLAY_HELP.filter((item) => scope === 'app' ? item.app
    : scope === 'any' ? !item.app && item.stages.length === 0
      : !item.app && item.stages.includes(stage));
}

/**
 * "이럴 땐?": the questions players ask at the table for the stage in front of them, each with a short answer in place
 * and the entries that hold the full rule. A search covers every question, and hands anything else to the site search.
 */
export function PlayHelp({ stage, references = [], heading = true }: {
  stage: PlayHelpStage;
  /** The stage's procedure entries, listed under the questions. */
  references?: readonly string[];
  /** False inside the drawer, which has a title of its own. */
  heading?: boolean;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [chosen, setScope] = useState<Scope | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const stageItems = playHelpFor(stage, 'stage');
  // A stage with few questions of its own (the journal) opens on the general ones.
  const scope: Scope = chosen ?? (stageItems.length >= 3 ? 'stage' : 'any');
  const searching = query.trim() !== '';
  // The questions about what the tray is asking for right now come first.
  const { label: shown, step } = useTrayShown();
  const rule = shown ? ruleForRoll(shown, stage) : null;
  const now = !searching && rule ? PLAY_HELP.filter(({ refs }) => refs.includes(rule)).slice(0, 3) : [];
  const nowIds = new Set(now.map(({ id }) => id));
  const list = (searching ? findPlayHelp(query) : scope === 'stage' ? stageItems : playHelpFor(stage, scope)).filter(({ id }) => !nowIds.has(id));
  const row = (item: PlayHelpItem) => {
    const expanded = open === item.id;
    return <li key={item.id} data-open={expanded || undefined}>
      <button type="button" className="play-help-q" aria-expanded={expanded} aria-controls={`${id}-${item.id}`}
        onClick={() => setOpen(expanded ? null : item.id)}>{item.q}</button>
      <div id={`${id}-${item.id}`} className="play-help-a" hidden={!expanded}>
        <p>{item.a}</p>
        {item.refs.length > 0 && <div className="play-help-refs">
          <span>자세한 규칙</span>
          {item.refs.map((ref) => <XRef key={ref} id={ref} />)}
        </div>}
      </div>
    </li>;
  };

  return (
    <section className="play-context-refs play-help" aria-labelledby={heading ? `${id}-title` : undefined} aria-label={heading ? undefined : '이럴 땐? 규칙 도움말'}>
      {heading && <h2 id={`${id}-title`}>이럴 땐?</h2>}
      <div className="field play-help-search">
        <label htmlFor={`${id}-q`}>질문 찾기</label>
        <input id={`${id}-q`} type="search" value={query} autoComplete="off" placeholder="예: 도주, 광원, 양쪽 실패"
          onChange={(event) => { setQuery(event.target.value); setOpen(null); }} />
      </div>
      {!searching && <ChoiceButtons className="play-help-scope" label={<span className="sr-only">질문 묶음</span>} value={scope}
        onChange={(next) => { setScope(next); setOpen(null); }} options={[
          { value: 'stage', label: '이 단계', disabled: stageItems.length === 0 },
          { value: 'any', label: '언제든' },
          { value: 'app', label: '앱 사용' },
        ]} />}
      {now.length > 0 && <div className="play-help-now">
        <h3>{step ? '지금 단계' : '지금 굴림'} · {shown}</h3>
        <ul className="play-help-list">{now.map(row)}</ul>
      </div>}
      {list.length > 0 && <ul className="play-help-list">{list.map(row)}</ul>}
      {searching && <div className="play-help-more">
        {!list.length && <p className="play-empty">이 질문 목록에는 맞는 것이 없습니다.</p>}
        <button type="button" className="btn ghost" onClick={() => window.dispatchEvent(new CustomEvent('kn:search', { detail: query.trim() }))}>
          색인 전체에서 “{query.trim()}” 찾기</button>
      </div>}
      {!searching && references.length > 0 && <div className="play-help-steps">
        <h3>이 단계의 절차</h3>
        <div className="play-refs">{references.map((ref) => <XRef key={ref} id={ref} />)}</div>
      </div>}
    </section>
  );
}
