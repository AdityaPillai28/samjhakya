import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Sparkles, X, ShieldAlert } from 'lucide-react';
import { useUi } from '@/store/ui';
import { useHospital } from '@/store/hospital';
import { answer, SUGGESTED, type AssistantAnswer } from '@/services/assistant';
import { cn } from '@/utils/cn';
import { Button } from '../ui/button';
import { SimTag } from '../ui/misc';

type Msg = { role: 'user'; text: string } | { role: 'assistant'; a: AssistantAnswer };

const TONE_BAR = { crit: 'bg-crit', warn: 'bg-warn', ok: 'bg-ok', neutral: 'bg-line-strong' };

function AnswerView({ a, onAsk }: { a: AssistantAnswer; onAsk: (q: string) => void }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="leading-relaxed text-ink">{a.intro}</p>
      {a.items && (
        <ul className="space-y-1.5">
          {a.items.map((it, i) => {
            const body = (
              <>
                <span className={cn('mt-1 w-[3px] shrink-0 self-stretch rounded-full', TONE_BAR[it.tone ?? 'neutral'])} />
                <span className="min-w-0">
                  <span className="block font-medium text-ink">{it.title}</span>
                  <span className="block text-xs leading-relaxed text-ink-2">{it.detail}</span>
                </span>
              </>
            );
            return (
              <li key={i}>
                {it.href ? (
                  <Link to={it.href} className="flex gap-2.5 rounded-md px-2 py-1.5 hover:bg-sunken">
                    {body}
                  </Link>
                ) : (
                  <div className="flex gap-2.5 px-2 py-1.5">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {(a.measured || a.estimated) && (
        <div className="space-y-1 rounded-md bg-subtle px-3 py-2 text-xs">
          {a.measured && (
            <p className="text-ink-2">
              <span className="font-semibold text-ink">Measured · </span>
              {a.measured}
            </p>
          )}
          {a.estimated && (
            <p className="text-ink-2">
              <span className="font-semibold text-ink">Simulated estimate · </span>
              {a.estimated}
            </p>
          )}
        </div>
      )}
      {a.followUps && (
        <div className="flex flex-wrap gap-1.5">
          {a.followUps.map((f) => (
            <button key={f} onClick={() => onAsk(f)} className="rounded-full bg-surface px-2.5 py-1 text-xs text-ink-2 shadow-[0_0_0_1px_rgb(var(--line-strong))] hover:text-ink">
              {f}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AssistantPanel() {
  const open = useUi((s) => s.assistantOpen);
  const set = useUi((s) => s.set);
  const { pathname } = useLocation();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const ctxPatient = pathname.match(/^\/patients\/(.+)$/)?.[1];

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, thinking]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && set({ assistantOpen: false });
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, set]);

  const ask = (q: string) => {
    const text = q.trim();
    if (!text || thinking) return;
    setMsgs((m) => [...m, { role: 'user', text }]);
    setInput('');
    setThinking(true);
    setTimeout(() => {
      const a = answer(text, useHospital.getState(), ctxPatient ? decodeURIComponent(ctxPatient) : undefined);
      setMsgs((m) => [...m, { role: 'assistant', a }]);
      setThinking(false);
    }, 650 + Math.random() * 500);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          role="complementary"
          aria-label="Clinical assistant"
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[420px] flex-col border-l border-line bg-surface shadow-drawer"
          initial={{ x: 32, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 32, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <header className="flex items-center gap-3 border-b border-line px-5 py-3.5">
            <span className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">
              <Sparkles className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Clinical assistant</p>
              <p className="text-xs text-ink-3">Reads live ward data · rule-based</p>
            </div>
            <SimTag />
            <Button size="icon" variant="ghost" aria-label="Close assistant" onClick={() => set({ assistantOpen: false })}>
              <X />
            </Button>
          </header>

          <div ref={scroller} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
            <div className="flex gap-2.5 rounded-lg bg-warn-soft/60 px-3 py-2.5 text-xs text-ink-2">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warn" />
              <p>
                Decision support only. Outputs are simulated from synthetic data and must be reviewed by a clinician before acting.
              </p>
            </div>
            {msgs.length === 0 && (
              <div>
                <p className="eyebrow mb-2">Try asking</p>
                <div className="space-y-1.5">
                  {SUGGESTED.map((s) => (
                    <button key={s} onClick={() => ask(s)} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink shadow-[0_0_0_1px_rgb(var(--line))] hover:bg-subtle">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-brand px-3.5 py-2 text-sm text-white">{m.text}</p>
                </div>
              ) : (
                <AnswerView key={i} a={m.a} onAsk={ask} />
              ),
            )}
            {thinking && (
              <div className="flex items-center gap-1.5 text-xs text-ink-3" aria-live="polite">
                <span className="flex gap-1">
                  {[0, 1, 2].map((d) => (
                    <motion.span key={d} className="size-1.5 rounded-full bg-ink-3" animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1, repeat: Infinity, delay: d * 0.15 }} />
                  ))}
                </span>
                Reading ward data…
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="border-t border-line p-3"
          >
            <div className="flex items-end gap-2 rounded-xl bg-subtle p-1.5 shadow-[0_0_0_1px_rgb(var(--line))] focus-within:shadow-[0_0_0_1px_rgb(var(--brand)),0_0_0_4px_rgb(var(--brand)/0.12)]">
              <textarea
                value={input}
                rows={1}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    ask(input);
                  }
                }}
                placeholder={ctxPatient ? 'Ask about this patient or the ward…' : 'Ask about the ward…'}
                aria-label="Ask the clinical assistant"
                className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-ink outline-none placeholder:text-ink-3"
              />
              <Button type="submit" variant="primary" size="icon" aria-label="Send" disabled={!input.trim() || thinking}>
                <ArrowUp />
              </Button>
            </div>
          </form>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
