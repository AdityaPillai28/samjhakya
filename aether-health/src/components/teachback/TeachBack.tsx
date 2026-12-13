import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useHospital } from '@/store/hospital';
import { toast } from 'sonner';
import { AlertOctagon, ArrowRight, CheckCircle2, HeartHandshake, CircleDot, Clock3, ExternalLink, Loader2, MessageSquareQuote, Phone, PlugZap, RefreshCw, ShieldAlert, Sparkles, ShieldCheck, UserPlus, WifiOff } from 'lucide-react';
import type { Lang, LiveCallView } from '@sk/types';
import type { Patient } from '@/types';
import { Badge, type Tone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { EmptyState, Panel, PanelHeader, Progress, Skeleton } from '@/components/ui/misc';
import { fmtRelative } from '@/utils/format';
import { cn } from '@/utils/cn';
import {
  acknowledgeAlert,
  enrolPatient,
  fetchHandover,
  findSkPatient,
  teachBackFor,
  LANG_LABEL,
  reconnectSamjhaKya,
  signIn,
  signOut,
  skUrl,
  startCall,
  useSk,
  useTeachBack,
  VERDICT_LABEL,
  withNurseSignIn,
  type Handover,
  type SkConnection,
  type TeachBack,
} from '@/services/samjhakya';

// ---------- status ----------
type TbKey = 'offline' | 'connecting' | 'not_enrolled' | 'not_started' | 'in_progress' | 'ready' | 'gaps' | 'alert';
const TB: Record<TbKey, { label: string; tone: Tone; icon: React.ReactNode }> = {
  offline: { label: 'Teach-back offline', tone: 'neutral', icon: <WifiOff aria-hidden /> },
  connecting: { label: 'Connecting…', tone: 'neutral', icon: <Loader2 className="animate-spin" aria-hidden /> },
  not_enrolled: { label: 'No teach-back', tone: 'neutral', icon: <UserPlus aria-hidden /> },
  not_started: { label: 'Teach-back not started', tone: 'neutral', icon: <Clock3 aria-hidden /> },
  in_progress: { label: 'Teach-back in progress', tone: 'info', icon: <CircleDot aria-hidden /> },
  ready: { label: 'Family understood', tone: 'ok', icon: <ShieldCheck aria-hidden /> },
  gaps: { label: 'Gaps in understanding', tone: 'warn', icon: <ShieldAlert aria-hidden /> },
  alert: { label: 'Danger sign reported', tone: 'crit', icon: <AlertOctagon aria-hidden /> },
};

export function tbKey(conn: SkConnection, linked: boolean, tb?: TeachBack): TbKey {
  if (!tb) return conn === 'online' ? 'not_enrolled' : conn;
  if (tb.openAlerts.some((a) => a.kind === 'red_flag')) return 'alert';
  if (tb.sk.active_session) return 'in_progress';
  if (tb.ready) return 'ready';
  if (tb.criticalNotUnderstood.length || tb.sk.status === 'alert') return 'gaps';
  return tb.items.some((x) => x.latest) ? 'in_progress' : linked ? 'not_started' : 'not_enrolled';
}

export function TeachBackBadge({ conn, linked, tb, className }: { conn: SkConnection; linked: boolean; tb?: TeachBack; className?: string }) {
  const s = TB[tbKey(conn, linked, tb)];
  return (
    <Badge tone={s.tone} icon={s.icon} className={className}>
      {s.label}
    </Badge>
  );
}

/** Small badge for a patient, for headers and lists. Renders nothing for patients with no teach-back. */
export function PatientTeachBackBadge({ patient, className }: { patient: Patient; className?: string }) {
  const { conn, linked, tb } = useTeachBack(patient);
  if (!patient.samjhakyaId && !linked) return null;
  return <TeachBackBadge conn={conn} linked={linked || !!patient.samjhakyaId} tb={tb} className={className} />;
}

// ---------- sign-in ----------
export function SkSignInDialog() {
  const open = useSk((s) => s.signInOpen);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setPin('');
      setErr('');
    }
  }, [open]);
  const submit = async () => {
    if (!pin.trim()) return setErr('Enter the nurse PIN.');
    setBusy(true);
    try {
      await signIn(pin.trim());
      toast.success('Signed in to SamjhaKya');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && useSk.setState({ signInOpen: false, pending: null })}
      title="Sign in to SamjhaKya"
      description="Enrolling families, starting calls and acknowledging alerts change patient records in SamjhaKya, so they need the ward nurse PIN."
      width={420}
      footer={
        <>
          <Button variant="ghost" onClick={() => useSk.setState({ signInOpen: false, pending: null })}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Sign in
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Nurse PIN" htmlFor="sk-pin" error={err} hint="Set by NURSE_PIN on the SamjhaKya server (1234 in the demo).">
          <Input id="sk-pin" type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} aria-invalid={!!err} onChange={(e) => setPin(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

// ---------- enrolment ----------
export function EnrolDialog({ patient, open, onOpenChange }: { patient: Patient; open: boolean; onOpenChange: (o: boolean) => void }) {
  const [caregiver, setCaregiver] = useState('');
  const [relation, setRelation] = useState('');
  const [phone, setPhone] = useState('');
  const [language, setLanguage] = useState<Lang>('hi');
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setCaregiver('');
      setRelation('');
      setPhone(patient.phone);
      setLanguage('hi');
      setErr({});
    }
  }, [open, patient.phone]);

  const submit = () => {
    const e: Record<string, string> = {};
    if (!caregiver.trim()) e.caregiver = 'Who will look after the patient at home?';
    if (!relation.trim()) e.relation = 'Add the relation, e.g. son.';
    if (!/^\+?[\d\s-]{8,}$/.test(phone.trim())) e.phone = 'Enter a phone number, e.g. +91 98765 43210.';
    setErr(e);
    if (Object.keys(e).length) return;
    withNurseSignIn(async () => {
      setBusy(true);
      try {
        const sk = await enrolPatient(patient, { caregiver: caregiver.trim(), caregiver_relation: relation.trim(), phone: phone.trim(), language });
        toast.success(`${patient.name} enrolled in teach-back`, { description: `Standard cardiac plan created in SamjhaKya (${sk.id}).` });
        onOpenChange(false);
      } catch (x) {
        toast.error('Could not enrol', { description: (x as Error).message });
      } finally {
        setBusy(false);
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Enrol in discharge teach-back"
      description={`SamjhaKya will ask ${patient.name.split(' ')[0]}’s caregiver to explain the discharge plan back in their own words, and call home on day 3.`}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="animate-spin" />} Enrol
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Caregiver name" htmlFor="enrol-cg" error={err.caregiver}>
          <Input id="enrol-cg" value={caregiver} aria-invalid={!!err.caregiver} onChange={(e) => setCaregiver(e.target.value)} autoFocus />
        </Field>
        <Field label="Relation to patient" htmlFor="enrol-rel" error={err.relation}>
          <Input id="enrol-rel" value={relation} aria-invalid={!!err.relation} placeholder="son, wife…" onChange={(e) => setRelation(e.target.value)} />
        </Field>
        <Field label="Caregiver phone" htmlFor="enrol-ph" error={err.phone}>
          <Input id="enrol-ph" value={phone} aria-invalid={!!err.phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label="Language for calls" htmlFor="enrol-lang">
          <Select<Lang>
            id="enrol-lang"
            ariaLabel="Language for calls"
            value={language}
            onChange={setLanguage}
            options={(['hi', 'kn', 'en'] as Lang[]).map((l) => ({ value: l, label: LANG_LABEL[l] }))}
          />
        </Field>
      </div>
      <p className="mt-4 text-xs text-ink-3">The record is linked by this patient’s ID ({patient.id}), so its results appear here as they come in.</p>
    </Dialog>
  );
}

// ---------- call actions ----------
export function useTeachBackActions() {
  const [busy, setBusy] = useState<string | null>(null);
  const bedside = (skId: string) => window.open(skUrl(`/session/${encodeURIComponent(skId)}`), '_blank', 'noopener');
  const openRecord = (skId: string) => window.open(skUrl(`/patient/${encodeURIComponent(skId)}`), '_blank', 'noopener');
  const day3 = (skId: string, name: string) =>
    withNurseSignIn(async () => {
      setBusy(skId);
      try {
        const r = await startCall(skId, 'day3');
        if ('callUrl' in r && r.mode === 'simulated') {
          window.open(skUrl(r.callUrl), '_blank', 'noopener');
          toast('Opened the in-browser day-3 call', { description: 'No phone line is configured on the SamjhaKya server, so the call runs in a browser tab.' });
        } else toast.success(`Calling ${name}’s family`, { description: 'Follow the call live on this page.' });
      } catch (e) {
        toast.error('Call not started', { description: (e as Error).message });
      } finally {
        setBusy(null);
      }
    });
  const ack = (alertId: string) =>
    withNurseSignIn(async () => {
      try {
        await acknowledgeAlert(alertId);
        toast.success('Alert acknowledged in SamjhaKya');
      } catch (e) {
        toast.error('Not acknowledged', { description: (e as Error).message });
      }
    });
  return { bedside, day3, ack, openRecord, busy };
}

// ---------- AI handover ----------
const handoverCache = new Map<string, Handover>();

function HandoverPanel({ skId, language }: { skId: string; language: Lang }) {
  const [h, setH] = useState<Handover | undefined>(() => handoverCache.get(skId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setH(handoverCache.get(skId)), [skId]);

  const run = (refresh: boolean) =>
    withNurseSignIn(async () => {
      setBusy(true);
      setError(null);
      try {
        const r = await fetchHandover(skId, refresh);
        handoverCache.set(skId, r);
        setH(r);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    });

  return (
    <Panel aria-busy={busy}>
      <PanelHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Sparkles className="size-4 text-brand" aria-hidden /> Handover summary
          </span>
        }
        subtitle={h ? (h.source === 'ai' ? `Written by AI (${h.model ?? 'Gemini'}) from the teach-back results. Check before acting on it.` : 'Written from fixed rules: the AI is not configured or did not answer.') : 'What the family still needs, what to do before discharge, and a message for the family.'}
        actions={
          <Button variant={h ? 'ghost' : 'primary'} onClick={() => run(!!h)} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : h ? <RefreshCw /> : <Sparkles />} {h ? 'Regenerate' : 'Write summary'}
          </Button>
        }
      />
      <div className="px-5 pb-4 pt-3" aria-live="polite">
        {error && (
          <p className="rounded-lg bg-crit-soft px-3 py-2 text-sm text-crit" role="alert">
            {error}
          </p>
        )}
        {busy && !h && (
          <div className="space-y-2" aria-label="Writing summary">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        )}
        {h && (
          <div className={cn('space-y-4', busy && 'opacity-60')}>
            <p className={cn('rounded-lg px-3 py-2 text-sm font-medium', h.ready ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>{h.headline}</p>
            <div className="grid gap-4 md:grid-cols-2">
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3">Gaps</h3>
                {h.gaps.length ? (
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-ink">
                    {h.gaps.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-sm text-ink-2">None found.</p>
                )}
              </section>
              <section>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3">Before discharge</h3>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-sm text-ink">
                  {h.actions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ol>
              </section>
            </div>
            <section>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3">Message for the family ({LANG_LABEL[language]})</h3>
              <blockquote lang={language} className="mt-1.5 border-l-2 border-brand pl-3 text-sm text-ink">
                {h.family_message}
              </blockquote>
            </section>
            <p className="text-xs text-ink-3">Written {fmtRelative(h.generated_at)}. Names and phone numbers are not sent to the AI.</p>
          </div>
        )}
      </div>
    </Panel>
  );
}

// ---------- offline ----------
export function SkOffline({ conn, className }: { conn: SkConnection; className?: string }) {
  if (conn === 'connecting')
    return (
      <div className={cn('space-y-3', className)} aria-busy="true" aria-label="Connecting to SamjhaKya">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  return (
    <Panel className={className}>
      <EmptyState
        icon={<PlugZap />}
        title="Can’t reach SamjhaKya"
        body="Teach-back results come live from the SamjhaKya server. Start it with “npm run dev” in the repository root; this page reconnects on its own."
        action={
          <Button onClick={reconnectSamjhaKya}>
            <RefreshCw /> Try again
          </Button>
        }
      />
    </Panel>
  );
}

// ---------- live call ----------
const CALL_STATUS: Record<LiveCallView['status'], { label: string; tone: Tone }> = {
  queued: { label: 'Queued', tone: 'neutral' },
  ringing: { label: 'Ringing', tone: 'info' },
  in_progress: { label: 'On the call', tone: 'brand' },
  completed: { label: 'Completed', tone: 'ok' },
  red_flag: { label: 'Danger sign', tone: 'crit' },
  failed: { label: 'Failed', tone: 'warn' },
};

export function LiveCallCard({ call }: { call: LiveCallView }) {
  const s = CALL_STATUS[call.status];
  return (
    <div className="rounded-lg bg-subtle p-3">
      <div className="flex items-center gap-2">
        <Phone className="size-3.5 text-ink-3" aria-hidden />
        <span className="text-sm font-medium text-ink">{call.kind === 'day3' ? 'Day-3 call' : 'Discharge call'}</span>
        <span className="mono text-xs text-ink-3">{call.to}</span>
        <Badge tone={s.tone} className="ml-auto" dot>
          {s.label}
        </Badge>
      </div>
      {call.question && <p className="mt-2 text-xs text-ink-2">Asking: {call.question}</p>}
      <ol className="mt-2 space-y-1">
        {call.log.slice(-4).map((l, i) => (
          <li key={i} className="text-xs text-ink-2">
            <span className="font-medium text-ink">{l.who === 'family' ? 'Family' : l.who === 'app' ? 'SamjhaKya' : 'System'}:</span> {l.text}
            {l.verdict && <span className="text-ink-3"> · {VERDICT_LABEL[l.verdict]}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

// ---------- the profile tab ----------
const RESULT: Record<'understood' | 'partly' | 'wrong' | 'none', { label: string; tone: Tone; icon: React.ReactNode }> = {
  understood: { label: 'Understood', tone: 'ok', icon: <CheckCircle2 aria-hidden /> },
  partly: { label: 'Partly', tone: 'warn', icon: <ShieldAlert aria-hidden /> },
  wrong: { label: 'Not understood', tone: 'crit', icon: <AlertOctagon aria-hidden /> },
  none: { label: 'Not asked yet', tone: 'neutral', icon: <Clock3 aria-hidden /> },
};

export function DischargeReadiness({ patient }: { patient: Patient }) {
  const { conn, linked, tb } = useTeachBack(patient);
  const calls = useSk((s) => s.calls);
  const [enrol, setEnrol] = useState(false);
  const act = useTeachBackActions();

  if (!tb && conn !== 'online') return <SkOffline conn={conn} />;
  if (!tb)
    return (
      <Panel>
        <EmptyState
          icon={<UserPlus />}
          title="Not enrolled in discharge teach-back"
          body="Before this patient goes home, SamjhaKya can check by voice that the family understood the medicines, warning signs and follow-up, in Hindi, Kannada or English."
          action={
            patient.status === 'discharged' ? undefined : (
              <Button variant="primary" onClick={() => setEnrol(true)}>
                <UserPlus /> Enrol family
              </Button>
            )
          }
        />
        <EnrolDialog patient={patient} open={enrol} onOpenChange={setEnrol} />
      </Panel>
    );

  const sk = tb.sk;
  const myCalls = calls.filter((c) => c.patientId === sk.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const pct = tb.total ? (tb.understood / tb.total) * 100 : 0;
  const riskTone: Tone = tb.risk.tier === 'high' ? 'crit' : tb.risk.tier === 'medium' ? 'warn' : 'ok';

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-5">
        <Panel>
          <div className="flex flex-wrap items-start gap-4 px-5 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-md font-semibold text-ink">Discharge readiness</h2>
                <TeachBackBadge conn={conn} linked={linked} tb={tb} />
              </div>
              <p className="mt-1 text-sm text-ink-2">
                {tb.understood} of {tb.total} instructions explained back correctly by {sk.caregiver} ({sk.caregiver_relation}), in {LANG_LABEL[sk.language]}.
              </p>
              <Progress value={pct} tone={tb.ready ? 'ok' : tb.criticalNotUnderstood.length ? 'warn' : 'brand'} className="mt-3 max-w-md" label="Instructions understood" />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => act.bedside(sk.id)}>
                <MessageSquareQuote /> Bedside check
              </Button>
              <Button onClick={() => act.day3(sk.id, patient.name)} disabled={act.busy === sk.id}>
                {act.busy === sk.id ? <Loader2 className="animate-spin" /> : <Phone />} Day-3 call
              </Button>
              <Button variant="ghost" onClick={() => act.openRecord(sk.id)}>
                <ExternalLink /> Open in SamjhaKya
              </Button>
            </div>
          </div>
          {!tb.ready && (
            <p className="mx-5 mb-4 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn" role="note">
              {tb.criticalNotAsked
                ? `${tb.criticalNotAsked} critical instruction${tb.criticalNotAsked > 1 ? 's have' : ' has'} not been checked yet. `
                : ''}
              {tb.criticalNotUnderstood.length
                ? `${tb.criticalNotUnderstood.length} critical instruction${tb.criticalNotUnderstood.length > 1 ? 's were' : ' was'} not fully understood. `
                : ''}
              Re-explain before discharge.
            </p>
          )}
        </Panel>

        <HandoverPanel skId={sk.id} language={sk.language} />

        <Panel>
          <PanelHeader title="Instructions" subtitle="The latest answer from the family for each item of the discharge plan" />
          <ul className="mt-3 divide-y divide-line">
            {tb.items.map(({ item, latest, attempts }) => {
              const r = RESULT[latest?.verdict ?? 'none'];
              return (
                <li key={item.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3">
                  <span className="num mt-0.5 w-5 text-xs text-ink-3">{item.position}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-ink">
                      {item.text}
                      {item.critical && (
                        <Badge tone="crit" className="ml-2 align-middle">
                          Critical
                        </Badge>
                      )}
                    </p>
                    {latest?.transcript && <p className="mt-1 text-xs italic text-ink-2">“{latest.transcript}”</p>}
                    {latest && latest.missing.length > 0 && <p className="mt-1 text-xs text-warn">Missed: {latest.missing.join(', ')}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge tone={r.tone} icon={r.icon}>
                      {r.label}
                    </Badge>
                    {attempts > 1 && <span className="text-2xs text-ink-3">{attempts} attempts</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className="space-y-5">
        <Panel>
          <PanelHeader
            title="Readmission risk at home"
            subtitle="SamjhaKya’s score: LACE index plus what the family says"
            actions={
              <Badge tone={riskTone} className="capitalize">
                {tb.risk.tier} · {tb.risk.score}
              </Badge>
            }
          />
          <ul className="space-y-2 px-5 pb-4 pt-3">
            {tb.risk.factors.length === 0 && <li className="text-sm text-ink-2">No risk factors recorded.</li>}
            {tb.risk.factors.map((f) => (
              <li key={f.label} className="flex items-start gap-2 text-sm">
                <span className="num w-8 shrink-0 text-right font-semibold text-ink">+{f.points}</span>
                <span className="min-w-0 flex-1 text-ink-2">{f.label}</span>
                <span className="text-2xs uppercase tracking-wide text-ink-3">{f.source}</span>
              </li>
            ))}
          </ul>
          <p className="border-t border-line px-5 py-3 text-xs text-ink-3">Live-signal weights are heuristics, not fitted to outcome data.</p>
        </Panel>

        <Panel>
          <PanelHeader title="Alerts from home" subtitle={tb.openAlerts.length ? `${tb.openAlerts.length} open` : 'None open'} />
          <div className="space-y-2 px-5 pb-4 pt-3">
            {tb.openAlerts.length === 0 && <p className="text-sm text-ink-2">Nothing waiting for the ward.</p>}
            {tb.openAlerts.map((a) => (
              <div key={a.id} className={cn('rounded-lg p-3', a.kind === 'red_flag' ? 'bg-crit-soft' : 'bg-subtle')}>
                <div className="flex items-start gap-2">
                  {a.kind === 'red_flag' ? <AlertOctagon className="mt-0.5 size-4 shrink-0 text-crit" aria-hidden /> : <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm font-medium', a.kind === 'red_flag' ? 'text-crit' : 'text-ink')}>{a.reason}</p>
                    <p className="text-xs text-ink-3">
                      {a.kind === 'red_flag' ? 'Danger sign' : a.kind === 'not_understood' ? 'Not understood' : a.kind === 'dose_missed' ? 'Missed dose' : 'Question'} · {fmtRelative(a.created_at)}
                      {a.acknowledged_at ? ' · acknowledged' : ''}
                    </p>
                  </div>
                  {!a.acknowledged_at && (
                    <Button size="xs" onClick={() => act.ack(a.id)}>
                      Acknowledge
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Calls" subtitle={myCalls.length ? 'Live from SamjhaKya' : 'No phone calls yet'} />
          <div className="space-y-2 px-5 pb-4 pt-3">
            {myCalls.length === 0 && <p className="text-sm text-ink-2">Start a day-3 call to check the family still remembers the plan at home.</p>}
            {myCalls.slice(0, 2).map((c) => (
              <LiveCallCard key={c.id} call={c} />
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Family" />
          <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-2 px-5 pb-4 pt-3 text-sm">
            <dt className="text-ink-3">Caregiver</dt>
            <dd className="text-ink">
              {sk.caregiver} <span className="text-ink-2">({sk.caregiver_relation})</span>
            </dd>
            <dt className="text-ink-3">Phone</dt>
            <dd className="mono text-ink">{sk.phone}</dd>
            <dt className="text-ink-3">Consent to calls</dt>
            <dd className="text-ink">{sk.consent?.granted ? `Given by ${sk.consent.method === 'voice' ? 'voice' : 'nurse attestation'}, ${fmtRelative(sk.consent.at)}` : 'Not recorded yet'}</dd>
            {sk.asha && (
              <>
                <dt className="text-ink-3">ASHA worker</dt>
                <dd className="text-ink">
                  {sk.asha.name} · {sk.asha.area}
                </dd>
              </>
            )}
          </dl>
        </Panel>
      </div>
    </div>
  );
}

/**
 * Families by where they are, each counted once: danger signs (an open red flag), need re-teaching
 * (a critical instruction answered wrongly or partly), in progress, not started, understood.
 */
export function countTeachBack(tbs: TeachBack[]) {
  const c = { danger: 0, gaps: 0, in_progress: 0, not_started: 0, ready: 0 };
  for (const tb of tbs) {
    const k = tbKey('online', true, tb);
    if (k === 'alert') c.danger++;
    else if (k === 'gaps') c.gaps++;
    else if (k === 'in_progress') c.in_progress++;
    else if (k === 'ready') c.ready++;
    else c.not_started++;
  }
  return c;
}

// ---------- overview strip ----------
export function TeachBackStrip() {
  const conn = useSk((s) => s.conn);
  const state = useSk((s) => s.state);
  const patients = useHospital((s) => s.patients);
  const summary = useMemo(() => {
    if (!state) return null;
    const rows = patients.flatMap((p) => {
      const sk = findSkPatient(state, p);
      return sk ? [{ p, tb: teachBackFor(state, sk) }] : [];
    });
    const keyed = rows.map((r) => ({ ...r, k: tbKey('online', true, r.tb) }));
    const rank: Partial<Record<TbKey, number>> = { alert: 0, gaps: 1, in_progress: 2, not_started: 3 };
    const attention = keyed
      .filter((r) => r.k !== 'ready')
      .sort((a, b) => (rank[a.k] ?? 9) - (rank[b.k] ?? 9) || b.tb.risk.score - a.tb.risk.score)
      .slice(0, 3);
    return { total: rows.length, ...countTeachBack(rows.map((r) => r.tb)), attention };
  }, [state, patients]);

  return (
    <Panel className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
      <div className="flex min-w-[220px] items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-brand-soft text-brand [&_svg]:size-[18px]">
          <HeartHandshake aria-hidden />
        </span>
        <div>
          <p className="text-sm font-semibold text-ink">Discharge teach-back</p>
          <p className="flex items-center gap-1.5 text-xs text-ink-3">
            <span className={cn('size-1.5 rounded-full', conn === 'online' ? 'bg-ok' : conn === 'connecting' ? 'bg-warn' : 'bg-ink-3')} aria-hidden />
            {conn === 'online' ? 'Live from SamjhaKya' : conn === 'connecting' ? 'Connecting…' : 'SamjhaKya offline'}
          </p>
        </div>
      </div>
      {summary ? (
        <>
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {(
              [
                ['Understood', summary.ready, 'text-ok'],
                ['Need re-teaching', summary.gaps, summary.gaps ? 'text-warn' : 'text-ink'],
                ['In progress', summary.in_progress, 'text-ink'],
                ['Not started', summary.not_started, 'text-ink'],
                ['Danger signs', summary.danger, summary.danger ? 'text-crit' : 'text-ink'],
              ] as const
            ).map(([l, v, c]) => (
              <div key={l} className="flex items-baseline gap-1.5">
                <dt className="text-ink-2">{l}</dt>
                <dd className={cn('num font-semibold', c)}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
            {summary.attention.map(({ p, tb }) => {
              const st = TB[tbKey('online', true, tb)];
              const color = { ok: 'text-ok', warn: 'text-warn', crit: 'text-crit', info: 'text-info', neutral: 'text-ink-3', brand: 'text-brand' }[st.tone];
              return (
                <Link
                  key={p.id}
                  to={`/patients/${p.id}?tab=discharge`}
                  title={`${p.name}: ${st.label}`}
                  className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md bg-subtle px-2 text-xs font-medium text-ink hover:bg-sunken"
                >
                  <span className={cn('[&_svg]:size-3.5', color)}>{st.icon}</span>
                  <span className="truncate">{p.name}</span>
                  <span className="sr-only">: {st.label}</span>
                </Link>
              );
            })}
            <Button asChild size="sm" variant="ghost">
              <Link to="/discharge">
                View all <ArrowRight />
              </Link>
            </Button>
          </div>
        </>
      ) : (
        <p className="flex-1 text-sm text-ink-2">
          {conn === 'connecting' ? 'Loading teach-back results…' : 'Start the SamjhaKya server to see whether families understood their discharge plan.'}
        </p>
      )}
    </Panel>
  );
}

// ---------- AI insights: readmission signal from home ----------
export function TeachBackWatch() {
  const state = useSk((s) => s.state);
  const conn = useSk((s) => s.conn);
  const patients = useHospital((s) => s.patients);
  const rows = useMemo(() => {
    if (!state) return [];
    return patients
      .flatMap((p) => {
        const sk = findSkPatient(state, p);
        return sk ? [{ p, tb: teachBackFor(state, sk) }] : [];
      })
      .filter((r) => !r.tb.ready)
      .sort((a, b) => b.tb.risk.score - a.tb.risk.score)
      .slice(0, 4);
  }, [state, patients]);
  return (
    <div className="mt-6 border-t border-line pt-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
        <HeartHandshake className="size-4 text-brand" aria-hidden /> Family did not understand the plan
      </h3>
      <p className="mt-0.5 text-xs text-ink-2">From SamjhaKya teach-back · its home-risk score</p>
      {!state ? (
        <p className="mt-3 text-sm text-ink-3">{conn === 'connecting' ? 'Connecting to SamjhaKya…' : 'SamjhaKya is offline.'}</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3">Every enrolled family explained the plan back correctly.</p>
      ) : (
        <ol className="mt-2 divide-y divide-line">
          {rows.map(({ p, tb }) => (
            <li key={p.id}>
              <Link to={`/patients/${p.id}?tab=discharge`} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-surface">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{p.name}</span>
                  <span className="block truncate text-xs text-ink-3">
                    {tb.criticalNotUnderstood.length + tb.criticalNotAsked} of {tb.criticalTotal} critical items not understood
                  </span>
                </span>
                <span className="num text-sm font-semibold text-ink">{tb.risk.score}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------- settings ----------
export function SamjhaKyaSettings() {
  const conn = useSk((s) => s.conn);
  const token = useSk((s) => s.token);
  const lastSync = useSk((s) => s.lastSync);
  const count = useSk((s) => s.state?.patients.length ?? 0);
  return (
    <div className="divide-y divide-line">
      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:gap-8">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">Connection</p>
          <p className="mt-0.5 text-sm text-ink-2">
            {conn === 'online'
              ? `Live. ${count} families in SamjhaKya${lastSync ? `, last update ${fmtRelative(lastSync)}` : ''}.`
              : conn === 'connecting'
                ? 'Connecting to the SamjhaKya server…'
                : 'Not reachable. Start it with “npm run dev” in the repository root.'}
          </p>
        </div>
        <Button onClick={reconnectSamjhaKya}>
          <RefreshCw /> Reconnect
        </Button>
      </div>
      <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:gap-8">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">Nurse sign-in</p>
          <p className="mt-0.5 text-sm text-ink-2">{token ? 'Signed in for this browser tab.' : 'Needed to enrol families, start calls and acknowledge alerts.'}</p>
        </div>
        {token ? (
          <Button variant="ghost" onClick={signOut}>
            Sign out
          </Button>
        ) : (
          <Button onClick={() => withNurseSignIn(() => undefined)}>Sign in</Button>
        )}
      </div>
    </div>
  );
}
