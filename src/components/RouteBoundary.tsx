import { Component, lazy, type ComponentType, type ErrorInfo, type ReactNode } from 'react';
import { CopyButton } from './bits';

/** One marker per page, so another page's code arriving does not clear it and start the reload over and over. */
const RELOAD_KEY = 'kn-chunk-reload:';

/** A page's code did not arrive (offline, or an old tab after a deploy); everything else a boundary catches is a bug here. */
class PageLoadError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

/**
 * Loads a page's code on first visit. After a deploy, a tab still running the old build can ask for a file that is
 * gone; the page then reloads once to pick up the new build instead of failing.
 */
function loadOnce<T>(load: () => Promise<T>, name: string): Promise<T> {
  const key = RELOAD_KEY + name;
  // Storage can be off (private modes); then the error shows instead of a reload that could repeat.
  const storage = (() => { try { return sessionStorage; } catch { return null; } })();
  return load().then((module) => {
    try { storage?.removeItem(key); } catch { /* nothing to clear */ }
    return module;
  }, (error: unknown) => {
    try {
      if (!storage || storage.getItem(key)) throw new PageLoadError(error);
      storage.setItem(key, '1');
    } catch {
      throw new PageLoadError(error);
    }
    location.reload();
    return new Promise<T>(() => {});
  });
}

// Any props: each page keeps its own prop types through M[K].
type AnyComponent = ComponentType<any>;

/** A named export of a lazily loaded module as a lazy component. */
export function lazyView<M extends Record<K, AnyComponent>, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazy(() => loadOnce(load, String(name)).then((module) => ({ default: module[name] })));
}

/** Shown in place of a page while its code loads; it appears only if loading takes a moment. */
export function RouteLoading() {
  return <p className="route-loading" role="status">페이지를 불러오는 중…</p>;
}

type Failure = { error: Error; where: string };

/**
 * Keeps a failure where it happened, and says which kind it is. Code that could not load asks for a connection.
 * A bug says so, leaves the rest of the app working, and hands over the message to report.
 */
export class ErrorBoundary extends Component<{
  /** What this part is called on screen. */
  name: string;
  /** A change (another page, another creature) means there is something new to try. */
  resetKey?: string | null;
  /**
   * The last resort when saved input itself breaks this part again on every opening: clears that part's input (which
   * the caller keeps undoable) and opens it fresh.
   */
  onClear?: () => void;
  children: ReactNode;
}, { failure: Failure | null; retried: boolean }> {
  state = { failure: null as Failure | null, retried: false };

  static getDerivedStateFromError(error: unknown) {
    return { failure: { error: error instanceof Error ? error : new Error(String(error)), where: '' } };
  }

  componentDidCatch(_error: unknown, info: ErrorInfo) {
    const where = info.componentStack?.trim().split('\n').slice(0, 4).map((line) => line.trim()).join('\n') ?? '';
    this.setState(({ failure }) => failure && { failure: { ...failure, where } });
  }

  componentDidUpdate(previous: { resetKey?: string | null }) {
    if (previous.resetKey !== this.props.resetKey && this.state.failure) this.setState({ failure: null, retried: false });
  }

  render() {
    const { failure, retried } = this.state;
    const { name, onClear } = this.props;
    if (!failure) return this.props.children;
    if (failure.error instanceof PageLoadError) return (
      <div className="route-failed" role="alert">
        <p>{name}의 파일을 받지 못했습니다. 연결을 확인한 뒤 다시 불러오세요.</p>
        <button type="button" className="btn" onClick={() => location.reload()}>다시 불러오기</button>
      </div>
    );
    return (
      <div className="route-failed" role="alert">
        <p><strong>{name}에서 오류가 났습니다.</strong> 연결 문제가 아니라 사이트의 버그입니다. 지금까지의 기록은 이 기기에 그대로 있습니다.</p>
        <p>직전 굴림 뒤에 생겼다면 그 굴림을 되돌린 다음 다시 열어 보세요.</p>
        {onClear && retried && <p>다시 열어도 같은 오류가 나면 이 화면에 입력한 값만 비우고 열 수 있습니다. 캐릭터, 장비, 다른 단계의 기록은 그대로이고, 비운 직후에는 아래 트레이의 “되돌리기”로 되살릴 수 있습니다.</p>}
        <p className="route-failed-detail" lang="en">{failure.error.message}</p>
        <div className="route-failed-actions">
          <button type="button" className="btn" onClick={() => this.setState({ failure: null, retried: true })}>다시 열기</button>
          {onClear && retried && <button type="button" className="btn ghost" onClick={() => {
            onClear();
            this.setState({ failure: null, retried: false });
          }}>이 화면의 입력 비우고 다시 열기</button>}
          <button type="button" className="btn ghost" onClick={() => location.reload()}>페이지 새로 고침</button>
          <CopyButton label="오류 내용 복사" text={`${name} · ${location.pathname}\n${failure.error.name}: ${failure.error.message}\n${failure.where}`} />
        </div>
      </div>
    );
  }
}
