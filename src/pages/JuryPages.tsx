// Jury mode. /jury (nurse, on the projector): a QR code and a live ward of every judge who scanned it.
// /j (public, on the judge's phone): pick a language, then a 30-second voice teach-back of the blood thinner.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import { api, useNurseSignedIn, useStore } from '../api';
import { NurseShell, StatusPill, VerdictPill, playChime } from '../components/common';
import type { Attempt, Lang } from '../shared/types';

const LANG_NAME: Record<Lang, string> = { hi: 'हिंदी', kn: 'ಕನ್ನಡ', en: 'English' };

function QrCode({ text, size = 320 }: { text: string; size?: number }) {
  const cells = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const dark: [number, number][] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) dark.push([r, c]);
    return { n, dark };
  }, [text]);
  const m = 4; // quiet zone
  const total = cells.n + m * 2;
  return (
    <svg viewBox={`0 0 ${total} ${total}`} width={size} height={size} role="img" aria-label={`QR code for ${text}`} shapeRendering="crispEdges">
      <rect width={total} height={total} fill="#fff" />
      <path d={cells.dark.map(([r, c]) => `M${c + m} ${r + m}h1v1h-1z`).join('')} fill="#0E1B2E" />
    </svg>
  );
}

/** Projector view: QR code + the live jury ward. */
export function JuryBoardPage() {
  const { state } = useStore();
  const [open, setOpen] = useState<{ open: boolean; until: string | null }>({ open: false, until: null });
  const [err, setErr] = useState('');
  const joinUrl = `${window.location.origin}/j`;
  const local = /localhost|127\.0\.0\.1|^http:\/\/192\.168/.test(window.location.origin) || window.location.protocol !== 'https:';

  useEffect(() => {
    void api.jury().then(setOpen).catch(() => {});
  }, []);

  const judges = useMemo(() => (state?.patients ?? []).filter((p) => p.cohort === 'jury'), [state]);
  const ids = useMemo(() => new Set(judges.map((j) => j.id)), [judges]);
  const attempts = useMemo(() => (state?.attempts ?? []).filter((a) => ids.has(a.patient_id)), [state, ids]);
  const latestBy = useMemo(() => {
    const m = new Map<string, Attempt>();
    for (const a of attempts) {
      const prev = m.get(a.patient_id);
      if (!prev || prev.created_at < a.created_at) m.set(a.patient_id, a);
    }
    return m;
  }, [attempts]);

  // A chime whenever a judge gets the blood thinner wrong: the misunderstanding was caught.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const wrongs = attempts.filter((a) => a.verdict !== 'understood').map((a) => a.id);
    if (seen.current === null) {
      seen.current = new Set(wrongs);
      return;
    }
    if (wrongs.some((id) => !seen.current!.has(id))) playChime();
    wrongs.forEach((id) => seen.current!.add(id));
  }, [attempts]);

  const caught = attempts.filter((a) => a.verdict !== 'understood').length;
  const understood = judges.filter((j) => j.status === 'all_clear').length;
  const langs = new Set(judges.filter((j) => latestBy.has(j.id)).map((j) => j.language));

  const toggle = async () => {
    setErr('');
    try {
      setOpen(await api.setJuryOpen(!open.open));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <NurseShell>
      <section className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)] items-start">
        <div className="card p-6 flex flex-col items-center text-center">
          <p className="eyebrow">Jury mode</p>
          <h1 className="text-3xl font-semibold tracking-tight text-ink mt-1">Samjha kya? Try it.</h1>
          <p className="text-sm text-ink-500 mt-1 max-w-[30ch]">Scan, pick your language, and explain the blood thinner back out loud.</p>
          <div className={`mt-4 rounded-2xl p-3 border-2 ${open.open ? 'border-med-600' : 'border-paper-300 opacity-40'}`}>
            <QrCode text={joinUrl} />
          </div>
          <p className="mt-2 font-mono text-sm text-ink-700">{joinUrl.replace(/^https?:\/\//, '')}</p>
          {local && (
            <p className="mt-2 text-xs text-ember-700 max-w-[34ch]">
              Phones need a public HTTPS address for the microphone. Open this page from your Render or ngrok URL.
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button className={open.open ? 'btn-secondary' : 'btn-primary'} onClick={() => void toggle()}>
              {open.open ? 'Close jury mode' : 'Open jury mode'}
            </button>
            <button
              className="btn-secondary"
              disabled={judges.length === 0}
              onClick={() => {
                if (confirm(`Remove all ${judges.length} jury sessions?`)) void api.clearJury();
              }}
            >
              Clear
            </button>
          </div>
          {open.open && open.until && (
            <p className="mt-2 text-xs text-ink-400">Closes itself at {new Date(open.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
          )}
          {err && <p className="mt-2 text-xs text-ember-700 font-semibold">{err}</p>}
        </div>

        <div>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {[
              ['Judges joined', judges.length],
              ['Languages', langs.size],
              ['Misunderstandings caught', caught],
              ['Understood in the end', understood],
            ].map(([l, v]) => (
              <div key={l} className="card p-4">
                <p className="kpi-label">{l}</p>
                <p className="text-[40px] font-semibold tabular-nums leading-none mt-2 text-ink">{v}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {judges.length === 0 && (
              <div className="card p-8 text-center text-sm text-ink-400 sm:col-span-2 2xl:col-span-3">
                Waiting for the first scan…
              </div>
            )}
            {[...judges]
              .sort((a, b) => (latestBy.get(b.id)?.created_at ?? '').localeCompare(latestBy.get(a.id)?.created_at ?? ''))
              .map((j) => {
                const last = latestBy.get(j.id);
                const n = attempts.filter((a) => a.patient_id === j.id).length;
                return (
                  <Link key={j.id} to={`/patient/${j.id}`} className="card p-4 block hover:border-med-300 animate-panel">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-ink mr-auto truncate">{j.name}</p>
                      <span className="text-xs text-ink-400">{LANG_NAME[j.language]}</span>
                      <StatusPill status={j.status} />
                    </div>
                    {last ? (
                      <div className="mt-2">
                        <p className="text-sm text-ink-700 line-clamp-2">“{last.transcript || '(silence)'}”</p>
                        <p className="mt-1.5 flex items-center gap-2 text-xs text-ink-400">
                          <VerdictPill verdict={last.verdict} /> attempt {last.attempt_no} · {n} answer{n === 1 ? '' : 's'}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-ink-400">Listening to the explanation…</p>
                    )}
                  </Link>
                );
              })}
          </div>
        </div>
      </section>
    </NurseShell>
  );
}

/** The judge's phone: no sign-in, one choice, then straight into the voice session. */
export function JuryJoinPage() {
  const navigate = useNavigate();
  const signedIn = useNurseSignedIn();
  const [status, setStatus] = useState<'loading' | 'open' | 'closed'>('loading');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<Lang | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    void api
      .jury()
      .then((j) => setStatus(j.open ? 'open' : 'closed'))
      .catch(() => setStatus('closed'));
  }, []);

  const join = async (lang: Lang) => {
    setBusy(lang);
    setErr('');
    try {
      const r = await api.joinJury(lang, name.trim());
      navigate(`/session/${r.id}`, { replace: true });
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#071226] text-white px-6 py-10 flex flex-col">
      <p className="text-xs font-bold uppercase tracking-[0.25em] text-med-300">SamjhaKya</p>
      <h1 className="mt-3 text-4xl font-semibold leading-tight">Samjha kya?</h1>
      <p className="mt-3 text-white/75 text-lg leading-snug">
        Your father just got a heart stent. A nurse will explain one medicine. Then explain it back, <b>out loud</b>, in your own words.
      </p>
      {status === 'loading' && <p className="mt-10 text-white/60">One moment…</p>}
      {status === 'closed' && <p className="mt-10 text-white/80">Jury mode is closed right now. Ask the team on stage to open it.</p>}
      {status === 'open' && (
        <>
          <label className="mt-8 block text-sm text-white/70">
            Your name (optional, shown on the big screen)
            <input
              className="mt-2 w-full rounded-xl bg-white/10 border border-white/20 px-4 py-3 text-lg text-white placeholder-white/30"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Priya"
            />
          </label>
          <p className="mt-6 text-sm text-white/70">Choose your language</p>
          <div className="mt-2 grid gap-3">
            {(['hi', 'kn', 'en'] as Lang[]).map((l) => (
              <button
                key={l}
                disabled={!!busy}
                onClick={() => void join(l)}
                className="rounded-2xl bg-white text-ink text-2xl font-semibold py-5 active:scale-[0.98] transition disabled:opacity-50"
              >
                {busy === l ? '…' : LANG_NAME[l]}
              </button>
            ))}
          </div>
          {err && <p className="mt-4 text-[#FDA29B] font-semibold">{err}</p>}
          <p className="mt-auto pt-8 text-xs text-white/40">
            Uses your microphone. Nothing is recorded: only the words the browser hears are kept, for this demo. Sample plan, not medical advice.
            {signedIn && ' (You are signed in as a nurse on this device.)'}
          </p>
        </>
      )}
    </div>
  );
}
