// Jury mode. /jury (nurse, on the projector): a QR code and a live ward of every judge who scanned it.
// /j (public, on the judge's phone): pick a language, then a 30-second voice teach-back of the blood thinner.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import qrcode from 'qrcode-generator';
import { api, useNurseSignedIn, useStore } from '../api';
import { NurseShell, StatusPill, VerdictPill, Wordmark, playChime } from '../components/common';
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
      <path d={cells.dark.map(([r, c]) => `M${c + m} ${r + m}h1v1h-1z`).join('')} fill="#121A3A" />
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
      <section className="grid gap-6 lg:grid-cols-[460px_minmax(0,1fr)] items-start">
        <div className="rounded-[28px] bg-marigold p-7 sm:p-9">
          <h1 className="font-display text-[60px] leading-[0.92]">Samjha kya?</h1>
          <p className="mt-4 text-[20px] leading-snug max-w-[30ch]">Scan, pick your language, and explain the blood thinner back out loud.</p>
          <div className={`mt-6 w-fit rounded-[20px] bg-white p-4 ${open.open ? '' : 'opacity-40'}`}>
            <QrCode text={joinUrl} />
          </div>
          <p className="mt-4 text-[22px] font-semibold break-all">{joinUrl.replace(/^https?:\/\//, '')}</p>
          {local && (
            <p className="mt-2 text-[16px] max-w-[38ch]">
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
            <p className="mt-3 text-[16px]">Closes itself at {new Date(open.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
          )}
          {err && <p className="mt-2 text-[16px] font-semibold">{err}</p>}
        </div>

        <div>
          <p className="max-w-[18ch] font-display text-[44px] leading-[1.02] sm:text-[72px]">
            <span className="tabular-nums text-ember-600">{caught}</span> {caught === 1 ? 'misunderstanding' : 'misunderstandings'} caught.
          </p>
          <p className="mt-4 text-[22px] text-ink-500">
            {judges.length} joined, in {langs.size} {langs.size === 1 ? 'language' : 'languages'}. <b className="font-semibold text-sage">{understood} understood in the end.</b>
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {judges.length === 0 && (
              <div className="text-[20px] text-ink-500 sm:col-span-2 2xl:col-span-3">
                Waiting for the first scan.
              </div>
            )}
            {[...judges]
              .sort((a, b) => (latestBy.get(b.id)?.created_at ?? '').localeCompare(latestBy.get(a.id)?.created_at ?? ''))
              .map((j) => {
                const last = latestBy.get(j.id);
                const n = attempts.filter((a) => a.patient_id === j.id).length;
                return (
                  <Link key={j.id} to={`/patient/${j.id}`} className="animate-panel block rounded-[20px] rounded-bl-[4px] bg-white p-5 hover:bg-marigold-50">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-ink mr-auto truncate">{j.name}</p>
                      <span className="text-xs text-ink-400">{LANG_NAME[j.language]}</span>
                      <StatusPill status={j.status} />
                    </div>
                    {last ? (
                      <div className="mt-2">
                        <p className="text-[20px] font-semibold leading-snug line-clamp-3">“{last.transcript || '(silence)'}”</p>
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
    <div className="min-h-[100dvh] bg-marigold text-ink px-6 py-7 flex flex-col">
      <Wordmark onMarigold size="sm" />
      <h1 className="mt-9 font-display text-[60px] leading-[0.92]">Samjha kya?</h1>
      <p className="mt-5 text-[20px] leading-snug">
        Your father just got a heart stent. A nurse will explain one medicine. Then explain it back, <b>out loud</b>, in your own words.
      </p>
      {status === 'loading' && <p className="mt-10 text-[20px]">One moment…</p>}
      {status === 'closed' && <p className="mt-10 text-[20px] font-semibold">Jury mode is closed right now. Ask the team on stage to open it.</p>}
      {status === 'open' && (
        <>
          <label className="mt-7 block text-[17px] font-semibold">
            Your name (optional, shown on the big screen)
            <input
              className="mt-2 w-full rounded-xl border-0 bg-white px-4 py-3.5 text-[19px] text-ink placeholder:text-ink-400"
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Priya"
            />
          </label>
          <p className="mt-6 text-[17px] font-semibold">Choose your language</p>
          <div className="mt-2 grid gap-3">
            {(['hi', 'kn', 'en'] as Lang[]).map((l) => (
              <button
                key={l}
                disabled={!!busy}
                onClick={() => void join(l)}
                className="rounded-2xl bg-ink text-white text-[28px] font-semibold py-5 active:scale-[0.98] transition disabled:opacity-50"
              >
                {busy === l ? '…' : LANG_NAME[l]}
              </button>
            ))}
          </div>
          {err && <p className="mt-4 font-semibold">{err}</p>}
          <p className="mt-auto pt-8 text-[15px]">
            Uses your microphone. Nothing is recorded: only the words the browser hears are kept, for this demo. Sample plan, not medical advice.
            {signedIn && ' (You are signed in as a nurse on this device.)'}
          </p>
        </>
      )}
    </div>
  );
}
