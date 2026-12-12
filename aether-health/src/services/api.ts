// Mock API layer. Every call goes through here, so swapping in a real backend later means
// replacing these functions, not the screens. Latency is realistic but short.
export const LATENCY_MS = { min: 280, max: 620 };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function mockFetch<T>(fn: () => T, opts: { failRate?: number } = {}): Promise<T> {
  await wait(LATENCY_MS.min + Math.random() * (LATENCY_MS.max - LATENCY_MS.min));
  if (opts.failRate && Math.random() < opts.failRate) throw new Error('The server did not respond. Check your connection and try again.');
  return fn();
}

export async function mockMutation<T>(fn: () => T): Promise<T> {
  await wait(220 + Math.random() * 260);
  return fn();
}
