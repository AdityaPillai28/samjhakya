import { useCallback, useEffect, useState } from 'react';
import { mockFetch } from '@/services/api';

const loaded = new Set<string>();

/**
 * First-load gate for a screen or panel: shows its skeleton while the mock API "fetches",
 * once per session per key (later visits are instant, like a cached client). Data itself is read
 * live from the store, so it never goes stale behind a cache.
 */
export function useLoad(key: string) {
  const [loading, setLoading] = useState(() => !loaded.has(key));
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (loaded.has(key)) return;
    let alive = true;
    setLoading(true);
    setError(null);
    mockFetch(() => true)
      .then(() => {
        if (!alive) return;
        loaded.add(key);
        setLoading(false);
      })
      .catch((e: Error) => {
        if (!alive) return;
        setError(e.message);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [key, attempt]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { loading, error, retry };
}
