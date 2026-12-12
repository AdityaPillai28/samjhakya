import { useEffect } from 'react';

/** Cmd/Ctrl + key shortcut. Ignores typing in inputs unless `allowInInputs`. */
export function useHotkey(key: string, handler: (e: KeyboardEvent) => void, opts: { meta?: boolean; allowInInputs?: boolean } = { meta: true }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (opts.meta && !(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() !== key.toLowerCase()) return;
      const t = e.target as HTMLElement | null;
      if (!opts.allowInInputs && !opts.meta && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      handler(e);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [key, handler, opts.meta, opts.allowInInputs]);
}
