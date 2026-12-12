import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/layout/PageHeader';
import { Kbd } from '@/components/ui/misc';
import { useUi } from '@/store/ui';
import { Button } from '@/components/ui/button';
import { Command, Sparkles } from 'lucide-react';

const FAQ = [
  ['Is any of this real patient data?', 'No. Every person, record, reading and figure is synthetic, generated from a fixed seed so the demo is repeatable.'],
  ['What do “Simulated” labels mean?', 'Risk scores, forecasts, waveforms and assistant answers are illustrative model outputs over synthetic data. They are not validated and carry no accuracy claim.'],
  ['Why did a number on the overview change?', 'Every screen reads one shared data source. Discharging a patient, for example, frees a bed, updates occupancy and closes that patient’s alerts everywhere.'],
  ['Where are my changes saved?', 'In this browser’s local storage. Use Settings → Reset demo data to start again.'],
  ['Why can’t I see billing?', 'Billing is limited to the administrator role. Switch roles from the account menu or Settings.'],
];

export default function Help() {
  const set = useUi((s) => s.set);
  return (
    <>
      <PageHeader sample={false} title="Help" description="How the workspace behaves, and the shortcuts that make it faster." />
      <div className="grid max-w-[1100px] gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section>
          <h2 className="mb-2 text-md font-semibold text-ink">Questions</h2>
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="cursor-pointer list-none text-sm font-medium text-ink marker:hidden">
                  <span className="mr-2 inline-block text-ink-3 transition-transform group-open:rotate-90">›</span>
                  {q}
                </summary>
                <p className="mt-2 pl-4 text-sm text-ink-2">{a}</p>
              </details>
            ))}
          </div>
        </section>
        <aside className="space-y-8">
          <section>
            <h2 className="mb-3 text-md font-semibold text-ink">Keyboard</h2>
            <dl className="space-y-2.5 text-sm">
              {(
                [
                  [['⌘', 'K'], 'Search and commands'],
                  [['Space'], 'Pause monitoring wall'],
                  [['Esc'], 'Close dialog or panel'],
                  [['↑', '↓'], 'Move in lists and menus'],
                ] as const
              ).map(([keys, label]) => (
                <div key={label} className="flex items-center justify-between gap-4">
                  <dt className="text-ink-2">{label}</dt>
                  <dd className="flex gap-1">
                    {keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="flex flex-col gap-2">
            <Button onClick={() => set({ commandOpen: true })}>
              <Command /> Open command palette
            </Button>
            <Button onClick={() => set({ assistantOpen: true })}>
              <Sparkles /> Ask the assistant
            </Button>
          </div>
          <p className="text-xs text-ink-3">
            Need something else? Read the <Link to="/settings" className="text-brand hover:underline">settings</Link> or reset the demo data to start over.
          </p>
        </aside>
      </div>
    </>
  );
}
