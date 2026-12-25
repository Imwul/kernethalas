import { useContext, useEffect, useId, useRef, useState } from 'react';
import { parseDice, rollDie } from '../../lib/dice';
import { PICK_DIE_EVENT, pickDie, setTrayShown, setTrayTarget } from '../../lib/dice-tray';
import { usePlayDraft } from '../../lib/play-draft';
import { planRollCorrection, type PlayRollEntry } from '../../lib/play-roll-history';
import { shortSessionText, type SessionPoint } from '../../lib/play-session';
import { PLAY_DRAWER_EVENT, PLAY_DRAWER_ID } from './PlayDrawer';
import { RollButton } from '../RollButton';
import { titleOf } from '../../content';
import { ruleForRoll } from '../../lib/roll-rules';
import { ReferenceContext } from '../ReferenceContext';

const FIELD = 'input[data-play-roll-field]';
const ACTION = '[data-play-next]';
type Stage = PlayRollEntry['stage'];

export function usePlayPreference(key: string, defaultOn = false) {
  const [enabled, setEnabled] = useState(() => {
    try {
      const stored = localStorage.getItem(key);
      return stored === null ? defaultOn : stored === '1';
    } catch { return defaultOn; }
  });
  const toggle = () => {
    setEnabled(!enabled);
    try { localStorage.setItem(key, enabled ? '0' : '1'); }
    catch { /* can still use the mode in this tab */ }
  };
  return [enabled, toggle] as const;
}

function canReach(element: HTMLElement) {
  return !element.matches(':disabled') && !element.closest('[hidden], details:not([open])')
    && element.getClientRects().length > 0;
}

function nextActionIn(root: HTMLElement) {
  // A finished fight keeps its dice for corrections, but nobody has to roll the ones it never needed.
  return Array.from(root.querySelectorAll<HTMLInputElement>(`${FIELD}[data-play-roll-pending]`))
    .find((field) => canReach(field) && !field.closest('[data-play-closed]'))
    ?? Array.from(root.querySelectorAll<HTMLElement>(ACTION)).find(canReach);
}

function nextAction(stage: HTMLElement) {
  // Death, Madness and the damage taken on entering come before any die that is still waiting.
  const urgent = stage.querySelector<HTMLElement>('[data-play-urgent]');
  // A Mastery being cast, or a flight the player chose (data-play-priority), comes before the turn's other dice.
  const chosen = Array.from(stage.querySelectorAll<HTMLElement>('.mastery-cast, [data-play-priority]')).filter(canReach);
  return (urgent && nextActionIn(urgent)) || chosen.map(nextActionIn).find(Boolean) || nextActionIn(stage);
}

export function readPlaySessionPoint(stage: Stage, previousField?: string): SessionPoint {
  const section = document.getElementById(`play-stage-${stage}`);
  if (!section) return { stage };
  const previous = previousField ? findRollField(section, previousField) : undefined;
  const action = previous?.matches('[data-play-roll-pending]') && canReach(previous) ? previous : nextAction(section);
  const label = action?.dataset.playRollLabel ?? action?.textContent?.trim();
  return { stage, ...(action?.dataset.playRollField ? { field: action.dataset.playRollField } : {}),
    ...(label ? { label: shortSessionText(label, 90) } : {}) };
}

/** A label as a screen reader says it: without the short form that only stands on screen. */
function spokenText(label?: HTMLElement) {
  const copy = label?.cloneNode(true) as HTMLElement | undefined;
  copy?.querySelectorAll('[aria-hidden="true"]').forEach((part) => part.remove());
  return copy?.textContent?.trim();
}

function focusControl(control: HTMLElement) {
  // A die in a card is typed in the tray: point the tray at it and bring its slot into view.
  const slot = control.matches(FIELD) && control.closest<HTMLElement>('[data-roll-channel]')?.parentElement;
  if (slot && control.dataset.playRollField) {
    pickDie(control.dataset.playRollField);
    slot.scrollIntoView({ block: 'center', inline: 'nearest' });
    return;
  }
  control.focus({ preventScroll: true });
  control.scrollIntoView({ block: 'center', inline: 'nearest' });
}

function findRollField(root: HTMLElement | null, field: string) {
  const enabled = Array.from(root?.querySelectorAll<HTMLElement>(`${FIELD}:not(:disabled)`) ?? []);
  return enabled.find((element) => element.dataset.playRollField === field)
    ?? enabled.find((element) => element.dataset.playRollLegacyField === field)
    ?? root?.querySelector<HTMLElement>(`[data-play-attack-field="${CSS.escape(field)}"] button[aria-pressed="true"]:not(:disabled)`)
    ?? root?.querySelector<HTMLElement>(`[data-play-attack-field="${CSS.escape(field)}"] button:not(:disabled)`) ?? undefined;
}

export function focusPlayRoll(stage: Stage, field?: string, onResult?: (focused: boolean) => void) {
  const reveal = () => {
    const stageSection = document.getElementById(`play-stage-${stage}`);
    // Rolls made in the side drawer (domain dice, gear) are recorded under whichever stage was open.
    const drawer = document.getElementById(PLAY_DRAWER_ID);
    const stageInput = field ? findRollField(stageSection, field) : undefined;
    const drawerInput = field && !stageInput ? findRollField(drawer, field) : undefined;
    const section = drawerInput ? drawer : stageSection;
    const input = stageInput ?? drawerInput;
    if (drawerInput) {
      const pane = drawerInput.closest<HTMLElement>('.play-drawer-pane');
      if (pane) document.dispatchEvent(new CustomEvent(PLAY_DRAWER_EVENT, { detail: pane.id }));
    }
    if (!input) {
      section?.querySelector<HTMLElement>('.play-stage-heading')?.focus();
      onResult?.(false);
      return;
    }
    const parents: HTMLElement[] = [];
    for (let parent = input.parentElement; parent && parent !== section; parent = parent.parentElement) parents.unshift(parent);
    for (const parent of parents) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
      // The buttons that switch the attacking side stand in the turn row, outside the panes they open.
      const side = parent.hidden && parent.dataset.playAttackPane;
      if (side) section?.querySelector<HTMLButtonElement>(`button[data-play-attack-side="${side}"]`)?.click();
      else if (parent.hidden && parent.id && !parent.classList.contains('play-drawer-pane')) {
        section?.querySelector<HTMLButtonElement>(`button[aria-controls="${CSS.escape(parent.id)}"]`)?.click();
      }
    }
    // Two frames: the drawer pane opens through React state before the field can take focus.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const reached = canReach(input);
      if (reached) focusControl(input);
      else stageSection?.querySelector<HTMLElement>('.play-stage-heading')?.focus();
      onResult?.(reached);
    }));
  };
  requestAnimationFrame(() => {
    const target = field?.match(/^combat\/[^/]+\/target-([^/]+)\//)?.[1];
    if (!target) { reveal(); return; }
    const section = document.getElementById(`play-stage-${stage}`);
    const switchTo = (attribute: 'data-play-combat-target' | 'data-play-attack-side', value: string) => {
      const button = section?.querySelector<HTMLButtonElement>(`button[${attribute}="${CSS.escape(value)}"]`);
      if (!button || button.getAttribute('aria-pressed') === 'true') return false;
      button.click();
      return true;
    };
    const revealAttackSide = () => {
      const side = field?.match(/\/attack:(pc-attack|enemy-attack)$/)?.[1]
        ?? field?.match(/\/attack-follow-up:(pc|enemy):/)?.[1]?.concat('-attack');
      if (side && switchTo('data-play-attack-side', side)) requestAnimationFrame(reveal);
      else reveal();
    };
    if (switchTo('data-play-combat-target', target)) requestAnimationFrame(revealAttackSide);
    else revealAttackSide();
  });
}

export function focusNextPlayAction(stage: Stage) {
  const section = document.getElementById(`play-stage-${stage}`);
  const action = section && nextAction(section);
  if (action) focusControl(action);
  else focusPlayRoll(stage);
}

/** Faces for a die expression such as 'D100', '2D6' or 'D6+D6+2', in the order a typed entry lists them. */
function rollFaces(die: string) {
  const terms = die.split(/\+(?=\s*\d*d)/i).map(parseDice);
  if (!terms.length || terms.some((term) => term === null)) return null;
  const faces = terms.flatMap((term) => Array.from({ length: term!.count }, () => rollDie(term!.sides)));
  return faces.map(String);
}

/**
 * The roll button that belongs to this field: the nearest one around it, if only one is there. A box that also holds
 * another roll's field is too wide: a button in it re-rolls that other result (the room shape, the enemy's action).
 */
function ownRollButton(field: HTMLElement) {
  for (let node = field.parentElement; node && !node.matches('.play-stage, .play-drawer'); node = node.parentElement) {
    if (Array.from(node.querySelectorAll<HTMLElement>(FIELD)).some((other) => other !== field && canReach(other))) return null;
    const buttons = Array.from(node.querySelectorAll<HTMLButtonElement>('button.roll, button[data-play-own-roll]')).filter(canReach);
    if (buttons.length === 1) return buttons[0];
    if (buttons.length > 1) return null;
  }
  return null;
}

/**
 * Types a result into a tool's own field and submits it the way that tool expects: the tool's state takes the typed
 * value first, then its form is submitted a frame later, exactly as if the player had typed there and pressed Enter.
 */
function enterIntoField(field: HTMLInputElement, text: string, commit: (action: () => void) => void, done: () => void) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
  const type = () => { field.dispatchEvent(new Event('input', { bubbles: true })); };
  // A die that counts as soon as it is typed has no confirm step of its own to make it undoable.
  if (field.dataset.playRollLive === undefined) type();
  else commit(type);
  requestAnimationFrame(() => {
    if (field.isConnected) {
      if (field.form) field.form.requestSubmit();
      else field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }
    requestAnimationFrame(() => requestAnimationFrame(done));
  });
}

/** What the tray's box accepts: a single die's range, or the dice to type in order. */
function entryHint(die?: string) {
  const single = die && /^D(\d+)$/i.exec(die);
  if (single) return `1–${single[1]}`;
  return die ? `${die} · 공백으로 구분` : '결과';
}

type DockTarget = { label: string; die?: string; kind: 'roll' | 'step'; key: string; zero?: boolean; picked?: boolean };

export function PlayActionBar({ stage, onHistory, onPick, onTools }: {
  stage: Stage;
  onHistory: () => void;
  /** Opens the drawer with the stage's questions and the free check and dice. */
  onTools?: () => void;
  /** The player tapped a die in a card: the desk remembers it as the place to come back to. */
  onPick?: (field: string) => void;
}) {
  const draft = usePlayDraft()!;
  const preview = useContext(ReferenceContext);
  const [target, setTarget] = useState<DockTarget | null>(null);
  const [entry, setEntry] = useState('');
  const [note, setNote] = useState('');
  const entryId = useId();
  const entryRef = useRef<HTMLInputElement>(null);
  const jumpRef = useRef<HTMLButtonElement>(null);
  const element = useRef<HTMLElement | null>(null);
  /** A die the player tapped in a card, taken before the ones still waiting until it has a result. */
  const picked = useRef<string | null>(null);
  const refresh = useRef(() => {});
  const wantsEntry = useRef(false);
  /** A die typed before the score it is checked against: Enter in that score field sends the same die again. */
  const waiting = useRef<{ input: HTMLInputElement; text: string } | null>(null);
  const latestPick = useRef(onPick);
  latestPick.current = onPick;
  const barRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = barRef.current;
    const desk = bar?.closest<HTMLElement>('.play-desk');
    if (!bar || !desk) return;
    let frame = 0;
    let pressing = false;
    const pointerDown = () => { pressing = true; };
    const pointerDone = () => { pressing = false; };
    const revealFocus = (event: FocusEvent) => {
      const focused = event.target;
      // A pointer target has already been placed under the pointer. Moving it before pointerup can swallow the click.
      if (pressing || !(focused instanceof HTMLElement) || bar.contains(focused)
        || focused.matches('h1, h2, h3, h4, h5, h6') || focused.closest('dialog:modal')) return;
      cancelAnimationFrame(frame);
      // Wait for the browser's own focus scrolling before checking the fixed bar.
      frame = requestAnimationFrame(() => {
        if (document.activeElement !== focused || !bar.getClientRects().length || getComputedStyle(bar).position !== 'fixed') return;
        const bounds = focused.getBoundingClientRect();
        let limit = bar.getBoundingClientRect().top;
        const journalFooter = focused.closest('.play-journal')?.querySelector('.play-journal-advance');
        if (journalFooter && !journalFooter.contains(focused)) limit = Math.min(limit, journalFooter.getBoundingClientRect().top);
        const overlap = bounds.bottom + 6 - limit;
        if (overlap > 0) window.scrollBy({ top: overlap });
      });
    };
    document.addEventListener('pointerdown', pointerDown, true);
    document.addEventListener('pointerup', pointerDone, true);
    document.addEventListener('pointercancel', pointerDone, true);
    document.addEventListener('focusin', revealFocus);
    return () => {
      document.removeEventListener('pointerdown', pointerDown, true);
      document.removeEventListener('pointerup', pointerDone, true);
      document.removeEventListener('pointercancel', pointerDone, true);
      document.removeEventListener('focusin', revealFocus);
      cancelAnimationFrame(frame);
    };
  }, []);
  useEffect(() => {
    const section = document.getElementById(`play-stage-${stage}`);
    if (!section) return;
    let frame = 0;
    picked.current = null;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const chosen = picked.current ? findRollField(section, picked.current) : undefined;
        const reachable = chosen && canReach(chosen) ? chosen : undefined;
        if (!reachable) picked.current = null;
        const action = reachable ?? nextAction(section);
        element.current = action ?? null;
        const label = action?.dataset.playRollLabel ?? action?.textContent?.trim();
        const die = action?.dataset.playRollDie;
        const kind = action instanceof HTMLInputElement ? 'roll' : 'step';
        const key = `${kind}:${action?.dataset.playRollField ?? label ?? ''}`;
        const zero = action?.dataset.playRollZero !== undefined;
        setTrayTarget(kind === 'roll' ? action?.dataset.playRollField ?? null : null);
        setTarget((previous) => !label ? null
          : previous && previous.key === key && previous.label === label && previous.die === (die || undefined)
            && previous.zero === zero && previous.picked === !!reachable ? previous
            : { label, die: die || undefined, kind, key, zero, picked: !!reachable });
        if (!wantsEntry.current) return;
        // The box appears with this render when the tray was showing a step before.
        wantsEntry.current = false;
        requestAnimationFrame(() => (entryRef.current ?? jumpRef.current)?.focus({ preventScroll: true }));
      });
    };
    refresh.current = update;
    const pick = (event: Event) => {
      const field = (event as CustomEvent<string>).detail;
      if (!findRollField(section, field)) return;
      picked.current = field;
      wantsEntry.current = true;
      latestPick.current?.(field);
      setEntry('');
      update();
    };
    document.addEventListener(PICK_DIE_EVENT, pick);
    const observer = new MutationObserver(update);
    observer.observe(section, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['open', 'hidden', 'disabled', 'data-play-next', 'data-play-urgent', 'data-play-roll-pending', 'data-play-roll-die'] });
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      document.removeEventListener(PICK_DIE_EVENT, pick);
      cancelAnimationFrame(frame);
      setTrayTarget(null);
    };
  }, [stage]);

  const jump = () => {
    // From a die picked by hand, this returns to the one the tools are waiting for.
    picked.current = null;
    focusNextPlayAction(stage);
  };
  useEffect(() => { setNote(''); waiting.current = null; }, [target?.key]);

  /**
   * Usually a score the check needs (Spellward 수치, 공격자 수치) is empty: points at that field, not the die. The die
   * already typed is kept, in the tray and for Enter in that field, so it never has to be typed twice.
   */
  const pointAtMissing = (field: HTMLElement, anchor: HTMLElement, text?: string) => {
    const missing = Array.from(anchor.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"]):not([type="radio"]):not([data-play-roll-field])'))
      .find((input) => input !== field && canReach(input) && input.value.trim() === '');
    if (!missing) return false;
    const name = spokenText(missing.labels?.[0]) || missing.getAttribute('aria-label');
    if (text) {
      waiting.current = { input: missing, text };
      setEntry(text);
    }
    setNote(name ? `먼저 입력할 값 · ${name}${text ? ` · 넣고 Enter를 누르면 굴린 ${text}(으)로 판정합니다` : ''}`
      : '이 판정에 필요한 값을 도구에서 확인하세요.');
    focusControl(missing);
    return true;
  };

  // The dock takes the result for whichever tool asks next, so the player never hunts for the field.
  const enter = (text: string, backToTray = false) => {
    const field = element.current;
    if (!(field instanceof HTMLInputElement) || !field.isConnected || !text) return;
    waiting.current = null;
    const keepTyping = backToTray || document.activeElement === entryRef.current;
    const anchor = field.closest<HTMLElement>('form, fieldset, section') ?? field;
    const fieldKey = field.dataset.playRollField;
    setEntry('');
    enterIntoField(field, text, draft.commitRoll, () => {
      const stuck = field.isConnected && (field.getAttribute('aria-invalid') === 'true'
        || (field.dataset.playRollField === fieldKey && field.matches('[data-play-roll-pending]') && field.value.trim() !== ''));
      if (stuck) {
        if (pointAtMissing(field, anchor, text)) return;
        setEntry(text);
        const problem = field.closest('form, .dice-channel')?.querySelector('.field-err')?.textContent?.trim();
        setNote(problem || '굴림 범위와 주사위 개수를 확인하세요.');
        if (keepTyping) entryRef.current?.focus({ preventScroll: true });
        return;
      }
      picked.current = null;
      refresh.current();
      if (keepTyping) (entryRef.current ?? jumpRef.current)?.focus({ preventScroll: true });
    });
  };
  const rollForMe = () => {
    const field = element.current;
    if (!(field instanceof HTMLInputElement) || !field.isConnected) return;
    const button = ownRollButton(field);
    if (button) {
      setEntry('');
      setNote('');
      button.click();
      picked.current = null;
      refresh.current();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (field.isConnected && field.getAttribute('aria-invalid') === 'true') {
          pointAtMissing(field, field.closest<HTMLElement>('form, fieldset, section') ?? field);
        }
      }));
      return;
    }
    // A field without a button of its own (an attack's D100) takes the rolled faces as if they had been typed.
    const faces = target?.die ? rollFaces(target.die) : null;
    if (faces) enter(faces.join(' '));
  };
  const runStep = () => {
    const step = element.current;
    if (step && step.isConnected && !(step instanceof HTMLInputElement)) step.click();
  };

  // Enter in the score the tray pointed at sends the die typed before it.
  const latestEnter = useRef(enter);
  latestEnter.current = enter;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const pending = waiting.current;
      if (event.key !== 'Enter' || event.isComposing || !pending || event.target !== pending.input || !pending.input.value.trim()) return;
      event.preventDefault();
      event.stopPropagation();
      waiting.current = null;
      // Let the score reach the tool's state before the die is sent.
      requestAnimationFrame(() => latestEnter.current(pending.text, true));
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);

  // Hardware keyboards (iPad, laptop): N jumps to the next action, U undoes the last roll.
  const shortcuts = useRef({ jump, undo: draft.undoRoll, canUndo: draft.canUndo, rolling: false });
  shortcuts.current = { jump, undo: draft.undoRoll, canUndo: draft.canUndo, rolling: target?.kind === 'roll' };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog:modal')) return;
      const key = event.key.toLowerCase();
      if (key === 'n') { event.preventDefault(); shortcuts.current.jump(); }
      // Typing a number anywhere on the desk starts the next roll's entry in the tray.
      else if (/^[0-9]$/.test(key) && shortcuts.current.rolling && entryRef.current) {
        event.preventDefault();
        setEntry(key);
        entryRef.current.focus({ preventScroll: true });
      }
      else if (key === 'u' && shortcuts.current.canUndo) { event.preventDefault(); shortcuts.current.undo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // What the shown roll or step is for, one tap away (the stage's procedure when the label names no rule).
  const rule = ruleForRoll(target?.label ?? '', stage);
  useEffect(() => { setTrayShown(target?.label ?? '', target?.kind ?? ''); }, [target?.label, target?.kind]);
  useEffect(() => () => setTrayShown(''), []);

  return (
    <section className="play-action-bar play-dock" aria-label="다음 행동 바로가기" ref={barRef} data-kind={target?.kind ?? 'idle'}>
      <button className="play-jump-roll" ref={jumpRef} aria-label={target ? '다음 행동' : '현재 단계로 이동'}
        aria-keyshortcuts="N" title="단축키 N"
        aria-describedby="play-jump-roll-target" type="button" onClick={jump}>
        <span>{target?.kind === 'step' ? '다음 단계' : target?.picked ? '고른 굴림' : '다음 굴림'}</span>
        <strong id="play-jump-roll-target">
          {target ? target.label : '남은 굴림 없음'}
          {target?.die && <> <span className="play-jump-die"><span className="sr-only">· </span>{target.die}</span></>}
        </strong>
      </button>
      {target?.kind === 'roll' && <form className="play-dock-entry" onSubmit={(event) => {
        event.preventDefault();
        enter(entry.trim());
      }} noValidate>
        <label className="sr-only" htmlFor={entryId}>다음 굴림 결과 입력</label>
        <input id={entryId} ref={entryRef} value={entry} onChange={(event) => { setEntry(event.target.value); setNote(''); }}
          inputMode={target.die && /^D\d+$/i.test(target.die) ? 'numeric' : 'text'}
          autoComplete="off" placeholder={entryHint(target.die)} aria-describedby={note ? `${entryId}-note` : undefined} />
        {target.zero && <button className="btn play-dock-zero" type="button" aria-label="00으로 입력" onClick={() => enter('00')}>00</button>}
        <button className="btn" type="submit" aria-label="다음 굴림 결과 확인" disabled={!entry.trim()}>확인</button>
        <RollButton className="play-dock-roll" aria-label="다음 굴림 자동 굴리기" onClick={rollForMe}>
          <span className="play-dock-roll-text">굴리기</span></RollButton>
      </form>}
      {!target && onTools && <button className="btn ghost play-dock-free" type="button" onClick={onTools}>자유 굴림 · 도움말</button>}
      {target?.kind === 'step' && <button className="btn primary play-dock-step" type="button" aria-label="다음 단계 진행"
        aria-describedby="play-jump-roll-target" onClick={runStep}>진행</button>}
      <div className="play-action-bar-tools">
        {rule && <button className="btn ghost play-dock-rule" type="button" aria-label={`이 ${target?.kind === 'step' ? '단계' : '굴림'}의 규칙 · ${titleOf(rule).ko}`}
          title={titleOf(rule).ko} onClick={(event) => preview?.(rule, { opener: event.currentTarget })}><span aria-hidden="true">?</span><span className="play-dock-tool-text">규칙</span></button>}
        <button className="btn ghost" type="button" aria-label="직전 굴림 되돌리기" aria-keyshortcuts="U" title="단축키 U"
          disabled={!draft.canUndo} onClick={draft.undoRoll}><span aria-hidden="true">↶</span><span className="play-dock-tool-text">되돌리기</span></button>
        <button className="btn ghost play-dock-history" type="button" aria-label="이번 장소 굴림 이력으로 이동" onClick={onHistory}>굴림 이력</button>
      </div>
      {note && <p className="play-dock-note" id={`${entryId}-note`} role="status">{note}</p>}
    </section>
  );
}

function recordedValue(entry: PlayRollEntry) {
  return entry.action ? '' : `${entry.dice} ${entry.value}`;
}

export function PlayRollHistory({ onCorrection, paperCommitted }: {
  onCorrection: (entry: PlayRollEntry) => void;
  paperCommitted: boolean;
}) {
  const draft = usePlayDraft()!;
  const [selection, setSelection] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const preview = selection ? planRollCorrection(draft.slots, draft.history, selection) : null;
  return (
    <section id="play-roll-history" className="play-roll-history" aria-labelledby="play-roll-log-title">
      <h3 id="play-roll-log-title" className="sr-only" tabIndex={-1} ref={heading}>이번 장소 굴림 이력</h3>
      {draft.history.length ? (
        <ol className="play-roll-log">
          {[...draft.history].reverse().map((entry) => (
            <li key={entry.id}>
              <span><strong>{entry.label}</strong> <span>{entry.action ? '상태 기록' : entry.source === 'manual' ? '직접 입력' : '앱 굴림'}</span>
                {entry.breakdown && <small className="play-skill-total">{entry.breakdown}</small>}
              </span>
              <span className={entry.action ? 'play-roll-log-value' : 'play-roll-log-value readout readout-inline'}>{recordedValue(entry)}</span>
              <button className="btn ghost" type="button" aria-expanded={selection === entry.id}
                aria-label={[entry.label, entry.action ? '' : recordedValue(entry), '수정 미리보기'].filter(Boolean).join(' ')}
                onClick={() => {
                  const next = selection === entry.id ? null : entry.id;
                  setSelection(next);
                  setFailed(false);
                  if (next) requestAnimationFrame(() => {
                    review.current?.focus({ preventScroll: true });
                    review.current?.scrollIntoView({ block: 'center' });
                  });
                }}>수정</button>
            </li>
          ))}
        </ol>
      ) : <p className="play-empty">이 장소의 판정을 확인하면 굴림이 여기에 모입니다.</p>}
      {preview && (
        <div className="play-roll-correction" role="group" aria-label="굴림 수정 미리보기" ref={review} tabIndex={-1}>
          <p><strong>{preview.origin.label} {recordedValue(preview.origin)}</strong>부터 {preview.origin.action ? '다시 확인합니다.' : '다시 입력합니다.'}</p>
          {preview.affected.length > 1 && <ul>
            {preview.affected.slice(1).map((entry) => <li key={entry.id}>{entry.label} {recordedValue(entry)} 다시 확인</li>)}
          </ul>}
          {paperCommitted && <p>종이 시트나 장비 장부에 옮긴 결과도 다시 대조하세요.</p>}
          {(failed || preview.conflicts.length > 0) && <p className="field-err" role="alert">
            이 굴림 뒤에 수동 변경된 결과가 있습니다{preview.conflicts.length ? ` (${preview.conflicts.join(', ')})` : ''}. 해당 도구에서 값을 확인하세요.
          </p>}
          <div className="play-action-bar-tools">
            <button className="btn primary" type="button" disabled={preview.conflicts.length > 0} onClick={() => {
              if (!draft.rewindRoll(preview.origin.id)) { setFailed(true); return; }
              setSelection(null);
              onCorrection(preview.origin);
            }}>{preview.origin.action ? '이 기록부터 되돌리기' : '이 굴림부터 다시 입력'}</button>
            <button className="btn ghost" type="button" onClick={() => { setSelection(null); heading.current?.focus(); }}>취소</button>
          </div>
        </div>
      )}
    </section>
  );
}
