// Catches a render error below it, so one broken piece (the 3D orb, a stale code chunk) shows a fallback
// instead of unmounting the whole app into a blank page.
import { Component, type ReactNode } from 'react';

type Props = { fallback: (error: Error, reset: () => void) => ReactNode; children: ReactNode; resetKey?: unknown };

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[ui] caught a render error:', error);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    return this.state.error ? this.props.fallback(this.state.error, () => this.setState({ error: null })) : this.props.children;
  }
}

/** Whole-page fallback: says what broke and offers a reload, instead of a blank screen. */
export function PageCrash({ error }: { error: Error }) {
  return (
    <div className="night min-h-screen grid place-items-center px-6 text-center">
      <div className="max-w-md flex flex-col items-center gap-4">
        <p className="font-display text-2xl font-light text-paper">Something went wrong on this screen.</p>
        <p className="text-sm text-paper/55 break-words">{error.message}</p>
        <button className="btn-secondary !min-h-[44px] px-6" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    </div>
  );
}
