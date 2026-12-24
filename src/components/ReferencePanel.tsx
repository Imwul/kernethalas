import { Suspense, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { hrefOf, tableById, titleOf } from '../content';
import { oraclePageHref, type OracleViewState } from '../lib/oracle';
import { Link } from '../lib/router';
import { BenchButton, PinButton } from './bits';
import { IClose } from './icons';
import { ErrorBoundary, lazyView } from './RouteBoundary';

// Rule entries, tables and tools load with the first preview, not with the first page.
const PreviewBody = lazyView(() => import('./ReferencePreview'), 'PreviewBody');

export interface ReferenceFrame extends OracleViewState {
  key: number;
  id: string;
  opener?: HTMLElement;
  fromSearch?: boolean;
}

const desktopQuery = '(min-width: 1200px)';
function subscribeDesktop(listener: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

interface PanelProps {
  stack: ReferenceFrame[];
  onBack: () => void;
  onClose: () => void;
  onNavigate: () => void;
  onViewChange: (key: number, change: OracleViewState) => void;
}

export function ReferencePanel({ stack, onBack, onClose, onNavigate, onViewChange }: PanelProps) {
  const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(desktopQuery).matches, () => false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const current = stack.at(-1);
  const currentKey = current?.key;
  const open = Boolean(current);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || !open) return;
    if (desktop && !document.querySelector('dialog:modal')) element.show();
    else element.showModal();
    return () => element.close();
  }, [open, desktop]);

  useLayoutEffect(() => {
    if (currentKey !== undefined) title.current?.focus({ preventScroll: true });
  }, [currentKey]);

  useEffect(() => {
    if (!open || !desktop) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog:modal')) return;
      event.preventDefault();
      onBack();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open, desktop, onBack]);

  const parent = stack.at(-2);
  const fullPage = !current ? '' : tableById.has(current.id)
    ? oraclePageHref(current.id, { ...current, only: current.only ?? (current.result !== undefined) })
    : hrefOf(current.id);
  return (
    <dialog
      ref={dialog}
      className="reference-panel"
      aria-labelledby="reference-panel-title"
      onCancel={(event) => { event.preventDefault(); onBack(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onBack(); }}
    >
      {current && (
        <div className="reference-panel-inner">
          <div className="reference-panel-bar">
            {parent || current.fromSearch ? (
              <button className="ref-back" onClick={onBack}>
                <span aria-hidden="true">‹</span> {current.fromSearch || !parent ? '검색 결과로' : titleOf(parent.id).ko}
              </button>
            ) : <span>참고 패널</span>}
            <button className="iconbtn" onClick={onClose} aria-label="참고 패널 닫기"><IClose /></button>
          </div>
          <div className="reference-panel-heading">
            <h2 id="reference-panel-title" tabIndex={-1} ref={title}>{titleOf(current.id).ko}</h2>
            <div className="reference-panel-tools">
              <Link className="ref-full" to={fullPage} onClick={(event) => {
                if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate();
              }}>전체 페이지</Link>
              <PinButton id={current.id} compact />
              <BenchButton key={current.key} id={current.id} compact oracleView={tableById.has(current.id) ? {
                result: current.result, only: current.only, encounterPlace: current.encounterPlace,
              } : undefined} />
            </div>
          </div>
          {stack.map((frame) => (
            <div className="reference-panel-scroll" key={frame.key} hidden={frame !== current}>
              <ErrorBoundary name="참고 패널" resetKey={frame.id}>
                <Suspense fallback={<p className="route-loading is-panel" role="status">불러오는 중…</p>}>
                  <PreviewBody frame={frame} onViewChange={(change) => onViewChange(frame.key, change)} />
                </Suspense>
              </ErrorBoundary>
            </div>
          ))}
        </div>
      )}
    </dialog>
  );
}
