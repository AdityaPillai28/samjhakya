import { useState } from 'react';
import { toast } from 'sonner';
import { Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import type { Role } from '@/types';
import { SamjhaKyaSettings } from '@/components/teachback/TeachBack';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/tabs';
import { Select } from '@/components/ui/select';
import { Switch } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/confirm';
import { ROLE_PROFILE, useUi, type Density, type Theme } from '@/store/ui';
import { useHospital } from '@/store/hospital';
import { HOSPITAL } from '@/data/reference';

function Row({ title, body, children, htmlFor }: { title: string; body: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:gap-8">
      <div className="min-w-0 flex-1">
        <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
          {title}
        </label>
        <p className="mt-0.5 text-sm text-ink-2">{body}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function Settings() {
  const ui = useUi();
  const reset = useHospital((s) => s.reset);
  const [confirm, setConfirm] = useState(false);

  return (
    <>
      <PageHeader sample={false} title="Settings" description="Preferences are saved in this browser." />
      <div className="max-w-[760px] space-y-10">
        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Appearance</h2>
          <div className="divide-y divide-line">
            <Row title="Theme" body="System follows your operating system’s light or dark setting.">
              <Segmented<Theme>
                ariaLabel="Theme"
                value={ui.theme}
                onChange={(theme) => ui.set({ theme })}
                options={[
                  { value: 'light', label: <><Sun /> Light</> },
                  { value: 'dark', label: <><Moon /> Dark</> },
                  { value: 'system', label: <><Monitor /> System</> },
                ]}
              />
            </Row>
            <Row title="Table density" body="Compact fits more rows on screen; comfortable is easier to scan.">
              <Segmented<Density>
                ariaLabel="Density"
                value={ui.density}
                onChange={(density) => ui.set({ density })}
                options={[
                  { value: 'comfortable', label: 'Comfortable' },
                  { value: 'compact', label: 'Compact' },
                ]}
              />
            </Row>
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Workspace</h2>
          <div className="divide-y divide-line">
            <Row title="Role (demo)" body="Changes what you can see and do: billing for administrators, prescribing for doctors." htmlFor="role">
              <Select<Role>
                id="role"
                value={ui.role}
                onChange={(role) => {
                  ui.set({ role });
                  toast.success(`Now viewing as ${ROLE_PROFILE[role].name}`);
                }}
                className="w-[240px]"
                options={(Object.keys(ROLE_PROFILE) as Role[]).map((r) => ({ value: r, label: `${ROLE_PROFILE[r].name} · ${ROLE_PROFILE[r].title}` }))}
              />
            </Row>
            <Row title="Branch" body="All branches share the same synthetic dataset in this demo." htmlFor="branch">
              <Select id="branch" value={ui.branch} onChange={(branch) => ui.set({ branch })} className="w-[240px]" options={HOSPITAL.branches.map((b) => ({ value: b, label: b }))} />
            </Row>
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Notifications</h2>
          <div className="divide-y divide-line">
            <Row title="Critical patient alerts" body="Notify when a patient becomes critical or a critical lab value is reported." htmlFor="n-crit">
              <Switch id="n-crit" checked={ui.notifyCritical} onCheckedChange={(v) => ui.set({ notifyCritical: v })} />
            </Row>
            <Row title="Appointment changes" body="Bookings, reschedules and cancellations for your clinics." htmlFor="n-appt">
              <Switch id="n-appt" checked={ui.notifyAppointments} onCheckedChange={(v) => ui.set({ notifyAppointments: v })} />
            </Row>
            <Row title="Lab results" body="When an order you placed is resulted." htmlFor="n-lab">
              <Switch id="n-lab" checked={ui.notifyLabs} onCheckedChange={(v) => ui.set({ notifyLabs: v })} />
            </Row>
            <Row title="Alarm sound on monitoring wall" body="Off by default in this demo." htmlFor="n-sound">
              <Switch id="n-sound" checked={ui.alertSound} onCheckedChange={(v) => ui.set({ alertSound: v })} />
            </Row>
          </div>
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">SamjhaKya teach-back</h2>
          <SamjhaKyaSettings />
        </section>

        <section>
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">Demo data</h2>
          <div className="divide-y divide-line">
            <Row title="Reset demo data" body="Rebuild the synthetic hospital from its seed. Every patient, bed and appointment change you made is discarded.">
              <Button variant="danger-ghost" onClick={() => setConfirm(true)}>
                <RotateCcw /> Reset…
              </Button>
            </Row>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink-3">
            Aether Health is a design demonstration. All people, records and figures are fictional. It is not a medical device and makes no claim of regulatory compliance.
          </p>
        </section>
      </div>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Reset all demo data?"
        description="This discards your changes and restores the original synthetic hospital. Preferences are kept."
        confirmLabel="Reset data"
        destructive
        onConfirm={() => {
          reset();
          toast.success('Demo data reset');
        }}
      />
    </>
  );
}
