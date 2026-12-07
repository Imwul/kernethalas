import { Component, lazy, type ComponentType, type ReactNode } from 'react';

const RELOAD_KEY = 'kn-chunk-reload';

/**
 * Loads a page's code on first visit. After a deploy, a tab still running the old build can ask for a file that is
 * gone; the page then reloads once to pick up the new build instead of failing.
 */
function loadOnce<T>(load: () => Promise<T>): Promise<T> {
  // Storage can be off (private modes); then the error shows instead of a reload that could repeat.
  const storage = (() => { try { return sessionStorage; } catch { return null; } })();
  return load().then((module) => {
    try { storage?.removeItem(RELOAD_KEY); } catch { /* nothing to clear */ }
    return module;
  }, (error: unknown) => {
    try {
      if (!storage || storage.getItem(RELOAD_KEY)) throw error;
      storage.setItem(RELOAD_KEY, '1');
    } catch {
      throw error;
    }
    location.reload();
    return new Promise<T>(() => {});
  });
}

// Any props: each page keeps its own prop types through M[K].
type AnyComponent = ComponentType<any>;

/** A named export of a lazily loaded module as a lazy component. */
export function lazyView<M extends Record<K, AnyComponent>, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazy(() => loadOnce(load).then((module) => ({ default: module[name] })));
}

/** Shown in place of a page while its code loads; it appears only if loading takes a moment. */
export function RouteLoading() {
  return <p className="route-loading" role="status">페이지를 불러오는 중…</p>;
}

/** If a page's code cannot load (offline before it was ever cached), say so and offer to try again. */
export class RouteBoundary extends Component<{ path: string; children: ReactNode }, { failed: string | null }> {
  state = { failed: null as string | null };

  static getDerivedStateFromError() {
    return { failed: 'failed' };
  }

  componentDidUpdate(previous: { path: string }) {
    if (previous.path !== this.props.path && this.state.failed) this.setState({ failed: null });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="route-failed" role="alert">
        <p>이 페이지를 불러오지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.</p>
        <button type="button" className="btn" onClick={() => location.reload()}>다시 불러오기</button>
      </div>
    );
  }
}
