import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, Clock3, ExternalLink, HeartHandshake, Loader2, MessageSquareQuote, Phone, ShieldAlert, ShieldCheck, UserPlus, Users } from 'lucide-react';
import type { Patient } from '@/types';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge, type Tone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, EmptyState, Panel, PanelHeader, Progress } from '@/components/ui/misc';
import { countTeachBack, EnrolDialog, LiveCallCard, SkOffline, TeachBackBadge, tbKey, useTeachBackActions } from '@/components/teachback/TeachBack';
import { useHospital } from '@/store/hospital';
import { DEPT } from '@/data/reference';
import { findSkPatient, skUrl, teachBackFor, useSk, type TeachBack } from '@/services/samjhakya';
import { fmtRelative } from '@/utils/format';
import { cn } from '@/utils/cn';

const ORDER = { alert: 0, gaps: 1, not_started: 2, in_progress: 3, ready: 4 } as Record<string, number>;

function Stat({ label, value, icon, tone }: { label: string; value: number; icon: React.ReactNode; tone: 'brand' | 'ok' | 'warn' | 'crit' }) {
  const t = { brand: 'bg-brand-soft text-brand', ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', crit: 'bg-crit-soft text-crit' }[tone];
  return (
    <Panel className="flex items-center gap-4 p-5">
      <span className={cn('grid size-10 place-items-center rounded-lg [&_svg]:size-5', t)}>{icon}</span>
      <div>
        <p className="num font-display text-[26px] font-semibold leading-none text-ink">{value}</p>
        <p className="mt-1 text-sm text-ink-2">{label}</p>
      </div>
    </Panel>
  );
}

export default function Discharge() {
  const patients = useHospital((s) => s.patients);
  const conn = useSk((s) => s.conn);
  const state = useSk((s) => s.state);
  const calls = useSk((s) => s.calls);
  const act = useTeachBackActions();
  const [enrolling, setEnrolling] = useState<Patient | null>(null);

  const rows = useMemo(() => {
    if (!state) return [];
    const out: { p: Patient; tb: TeachBack; key: string }[] = [];
    for (const p of patients) {
      const sk = findSkPatient(state, p);
      if (!sk) continue;
      const tb = teachBackFor(state, sk);
      out.push({ p, tb, key: tbKey('online', true, tb) });
    }
    return out.sort((a, b) => (ORDER[a.key] ?? 9) - (ORDER[b.key] ?? 9) || b.tb.risk.score - a.tb.risk.score);
  }, [patients, state]);

  const candidates = useMemo(
    () => (state ? patients.filter((p) => p.departmentId === 'cardiology' && p.status === 'stable' && !findSkPatient(state, p)).slice(0, 6) : []),
    [patients, state],
  );

  const counts = countTeachBack(rows.map((r) => r.tb));
  const linkedIds = new Set(rows.map((r) => r.tb.sk.id));
  const alerts = rows.flatMap((r) => r.tb.openAlerts.map((a) => ({ a, p: r.p }))).sort((x, y) => (x.a.kind === 'red_flag' ? -1 : 0) - (y.a.kind === 'red_flag' ? -1 : 0) || y.a.created_at.localeCompare(x.a.created_at));
  const liveCalls = calls.filter((c) => linkedIds.has(c.patientId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const onlyInSk = state ? state.patients.filter((x) => !linkedIds.has(x.id) && !x.cohort).length : 0;

  return (
    <>
      <PageHeader
        sample={false}
        title="Discharge follow-up"
        description="Whether each cardiac patient’s family understood the discharge plan, checked by voice in SamjhaKya before and after they go home."
        meta={
          <span className="flex items-center gap-1.5">
            <span className={cn('size-1.5 rounded-full', conn === 'online' ? 'bg-ok' : conn === 'connecting' ? 'bg-warn' : 'bg-ink-3')} aria-hidden />
            {conn === 'online' ? 'Live from SamjhaKya' : conn === 'connecting' ? 'Connecting to SamjhaKya…' : 'SamjhaKya offline'}
          </span>
        }
        actions={
          <Button asChild>
            <a href={skUrl('/nurse')} target="_blank" rel="noopener">
              <ExternalLink /> Open SamjhaKya
            </a>
          </Button>
        }
      />

      {!state ? (
        <SkOffline conn={conn} />
      ) : (
        <div className="space-y-5">
          {conn === 'offline' && (
            <p role="status" className="rounded-lg bg-warn-soft px-4 py-2.5 text-sm text-warn">
              Connection lost. Showing the last results received; reconnecting automatically.
            </p>
          )}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
            <Stat label="Understood the plan" value={counts.ready} icon={<ShieldCheck />} tone="ok" />
            <Stat label="Need re-teaching" value={counts.gaps} icon={<ShieldAlert />} tone="warn" />
            <Stat label="In progress" value={counts.in_progress} icon={<Clock3 />} tone="brand" />
            <Stat label="Not started" value={counts.not_started} icon={<Users />} tone="brand" />
            <Stat label="Danger signs" value={counts.danger} icon={<AlertOctagon />} tone="crit" />
          </div>
          <p className="-mt-2 text-sm text-ink-2">
            {rows.length} {rows.length === 1 ? 'family' : 'families'} enrolled. Each is counted once, in the first group that applies.
            {alerts.length > 0 && ` ${alerts.length} open ${alerts.length === 1 ? 'alert' : 'alerts'} from home.`}
          </p>

          <div className="grid grid-cols-1 gap-5 2xl:grid-cols-[minmax(0,1fr)_380px]">
            <Panel>
              <PanelHeader title="Families" subtitle="Danger signs and gaps first" />
              {rows.length === 0 ? (
                <EmptyState icon={<HeartHandshake />} title="No families enrolled yet" body="Enrol a cardiac patient below to start a teach-back." />
              ) : (
                <div className="relative mt-3 overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-y border-line bg-subtle text-left text-xs text-ink-3">
                        <th className="px-5 py-2 font-medium">Patient</th>
                        <th className="px-3 py-2 font-medium">Teach-back</th>
                        <th className="px-3 py-2 font-medium">Understood</th>
                        <th className="px-3 py-2 font-medium">Home risk</th>
                        <th className="px-5 py-2 text-right font-medium">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {rows.map(({ p, tb }) => {
                        const riskTone: Tone = tb.risk.tier === 'high' ? 'crit' : tb.risk.tier === 'medium' ? 'warn' : 'ok';
                        return (
                          <tr key={p.id} className="hover:bg-subtle/60">
                            <td className="px-5 py-3">
                              <Link to={`/patients/${p.id}?tab=discharge`} className="flex items-center gap-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                                <Avatar name={p.name} size={30} />
                                <span className="min-w-0">
                                  <span className="block truncate font-medium text-ink hover:underline">{p.name}</span>
                                  <span className="block truncate text-xs text-ink-3">
                                    {p.primaryDiagnosis} · {DEPT[p.departmentId].short}
                                  </span>
                                </span>
                              </Link>
                            </td>
                            <td className="px-3 py-3">
                              <TeachBackBadge conn="online" linked tb={tb} />
                            </td>
                            <td className="px-3 py-3">
                              <span className="num text-ink">
                                {tb.understood}/{tb.total}
                              </span>
                              <Progress value={tb.total ? (tb.understood / tb.total) * 100 : 0} tone={tb.ready ? 'ok' : 'warn'} className="mt-1 w-20" label={`${p.name}: instructions understood`} />
                            </td>
                            <td className="px-3 py-3">
                              <Badge tone={riskTone} className="capitalize">
                                {tb.risk.tier} · {tb.risk.score}
                              </Badge>
                            </td>
                            <td className="px-5 py-3">
                              <div className="flex justify-end gap-1.5">
                                <Button size="sm" variant="ghost" onClick={() => act.bedside(tb.sk.id)} aria-label={`Bedside check for ${p.name}`}>
                                  <MessageSquareQuote /> <span className="hidden sm:inline">Bedside</span>
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => act.day3(tb.sk.id, p.name)} disabled={act.busy === tb.sk.id} aria-label={`Day-3 call for ${p.name}`}>
                                  {act.busy === tb.sk.id ? <Loader2 className="animate-spin" /> : <Phone />} <span className="hidden sm:inline">Day 3</span>
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {onlyInSk > 0 && (
                <p className="border-t border-line px-5 py-3 text-xs text-ink-3">
                  {onlyInSk} more {onlyInSk === 1 ? 'family is' : 'families are'} enrolled directly in SamjhaKya without a hospital record here.
                </p>
              )}
            </Panel>

            <div className="grid grid-cols-1 content-start gap-5 lg:grid-cols-2 2xl:grid-cols-1">
              <Panel>
                <PanelHeader title="Alerts from home" subtitle={alerts.length ? `${alerts.length} open` : 'Nothing open'} />
                <div className="space-y-2 px-5 pb-4 pt-3">
                  {alerts.length === 0 && <p className="text-sm text-ink-2">No family has reported a problem.</p>}
                  {alerts.slice(0, 6).map(({ a, p }) => (
                    <div key={a.id} className={cn('flex items-start gap-2 rounded-lg p-3', a.kind === 'red_flag' ? 'bg-crit-soft' : 'bg-subtle')}>
                      {a.kind === 'red_flag' ? <AlertOctagon className="mt-0.5 size-4 shrink-0 text-crit" aria-hidden /> : <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />}
                      <div className="min-w-0 flex-1">
                        <Link to={`/patients/${p.id}?tab=discharge`} className="text-sm font-medium text-ink hover:underline">
                          {p.name}
                        </Link>
                        <p className={cn('text-sm', a.kind === 'red_flag' ? 'text-crit' : 'text-ink-2')}>{a.reason}</p>
                        <p className="text-xs text-ink-3">
                          {fmtRelative(a.created_at)}
                          {a.acknowledged_at ? ' · acknowledged' : ''}
                        </p>
                      </div>
                      {!a.acknowledged_at && (
                        <Button size="xs" onClick={() => act.ack(a.id)}>
                          Acknowledge
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel>
                <PanelHeader title="Calls" subtitle={liveCalls.length ? 'Live from SamjhaKya' : 'No phone calls yet'} />
                <div className="space-y-2 px-5 pb-4 pt-3">
                  {liveCalls.length === 0 && <p className="text-sm text-ink-2">Day-3 calls started here or in SamjhaKya appear as they happen.</p>}
                  {liveCalls.slice(0, 3).map((c) => (
                    <LiveCallCard key={c.id} call={c} />
                  ))}
                </div>
              </Panel>
            </div>
          </div>

          <Panel>
            <PanelHeader title="Cardiac patients without teach-back" subtitle="Stable cardiology inpatients who may go home soon" />
            {candidates.length === 0 ? (
              <EmptyState icon={<ShieldCheck />} title="Every stable cardiac patient is enrolled" />
            ) : (
              <ul className="mt-3 grid grid-cols-1 border-t border-line sm:grid-cols-2 xl:grid-cols-3">
                {candidates.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 border-b border-line px-5 py-3">
                    <Avatar name={p.name} size={30} />
                    <div className="min-w-0 flex-1">
                      <Link to={`/patients/${p.id}?tab=discharge`} className="block truncate text-sm font-medium text-ink hover:underline">
                        {p.name}
                      </Link>
                      <p className="truncate text-xs text-ink-3">{p.primaryDiagnosis}</p>
                    </div>
                    <Button size="sm" onClick={() => setEnrolling(p)}>
                      <UserPlus /> Enrol
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
      {enrolling && <EnrolDialog patient={enrolling} open={!!enrolling} onOpenChange={(o) => !o && setEnrolling(null)} />}
    </>
  );
}
