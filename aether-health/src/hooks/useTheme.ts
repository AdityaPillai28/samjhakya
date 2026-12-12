import { useEffect, useMemo, useState } from 'react';
import { useUi } from '@/store/ui';

/** Applies the theme class to <html> and tracks the resolved light/dark mode. */
export function useApplyTheme() {
  const theme = useUi((s) => s.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0A0F14' : '#F5F7FA');
      window.dispatchEvent(new Event('aether-theme'));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

export function useIsDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const on = () => setDark(document.documentElement.classList.contains('dark'));
    window.addEventListener('aether-theme', on);
    return () => window.removeEventListener('aether-theme', on);
  }, []);
  return dark;
}

const read = (name: string) => `rgb(${getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim().replace(/\s+/g, ',')})`;

/** Concrete colours for SVG charts (SVG attributes do not reliably resolve CSS variables). */
export function useTokens() {
  const dark = useIsDark();
  return useMemo(
    () => ({
      dark,
      brand: read('brand'),
      blue: read('blue'),
      gray: read('chart-3'),
      grid: read('chart-grid'),
      ink: read('ink'),
      ink2: read('ink-2'),
      ink3: read('ink-3'),
      surface: read('surface'),
      line: read('line'),
      ok: read('ok'),
      warn: read('warn'),
      crit: read('crit'),
      sunken: read('sunken'),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dark],
  );
}
