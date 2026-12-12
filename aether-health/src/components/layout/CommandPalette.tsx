import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import * as D from '@radix-ui/react-dialog';
import { CalendarPlus, CornerDownLeft, FlaskConical, Moon, PanelLeft, Search, Siren, Sparkles, Stethoscope, Sun, UserPlus, UserRound } from 'lucide-react';
import { useUi } from '@/store/ui';
import { useHospital } from '@/store/hospital';
import { DOCTORS } from '@/data/reference';
import { useHotkey } from '@/hooks/useHotkey';
import { CLINICAL } from '../ui/badge';
import { Kbd } from '../ui/misc';
import { ALL_NAV } from './nav';

const itemCls =
  'flex h-10 cursor-default select-none items-center gap-3 rounded-md px-3 text-sm text-ink outline-none data-[selected=true]:bg-sunken [&_svg]:size-4 [&_svg]:text-ink-3';
const groupCls =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-ink-3';

export function CommandPalette() {
  const open = useUi((s) => s.commandOpen);
  const role = useUi((s) => s.role);
  const set = useUi((s) => s.set);
  const theme = useUi((s) => s.theme);
  const patients = useHospital((s) => s.patients);
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  useHotkey('k', useCallback(() => set({ commandOpen: !useUi.getState().commandOpen }), [set]));

  const go = (to: string) => {
    set({ commandOpen: false });
    setQ('');
    navigate(to);
  };
  const run = (f: () => void) => {
    set({ commandOpen: false });
    setQ('');
    f();
  };

  // Search patients ourselves (1,284 rows): only the top matches are handed to cmdk.
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return patients.filter((p) => p.status === 'critical').slice(0, 5);
    return patients.filter((p) => p.name.toLowerCase().includes(s) || p.id.toLowerCase().includes(s)).slice(0, 8);
  }, [q, patients]);

  return (
    <D.Root open={open} onOpenChange={(o) => set({ commandOpen: o })}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-[60] bg-[rgb(10_20_30/0.28)]" />
        <D.Content className="fixed left-1/2 top-[14vh] z-[61] w-[calc(100vw-24px)] max-w-[620px] -translate-x-1/2 overflow-hidden rounded-xl bg-surface shadow-pop focus:outline-none data-[state=open]:animate-[menu-in_160ms_ease-out]">
          <D.Title className="sr-only">Command menu</D.Title>
          <D.Description className="sr-only">Search patients, pages and actions</D.Description>
          <Command
            label="Command menu"
            filter={(value, search, keywords) => {
              if (value.startsWith('patient:')) return 1;
              const hay = `${value} ${(keywords ?? []).join(' ')}`.toLowerCase();
              return search
                .toLowerCase()
                .split(/\s+/)
                .every((w) => hay.includes(w))
                ? 1
                : 0;
            }}
          >
      <div className="flex items-center gap-2.5 border-b border-line px-4">
        <Search className="size-4 text-ink-3" />
        <Command.Input value={q} onValueChange={setQ} placeholder="Search patients by name or ID, pages, actions…" className="h-12 flex-1 bg-transparent text-md text-ink outline-none placeholder:text-ink-3" />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className="max-h-[min(440px,60vh)] overflow-y-auto p-2">
        <Command.Empty className="py-10 text-center text-sm text-ink-2">No matches for “{q}”.</Command.Empty>

        {matches.length > 0 && (
          <Command.Group heading={q.trim().length < 2 ? 'Critical patients' : 'Patients'} className={groupCls}>
            {matches.map((p) => (
              <Command.Item key={p.id} value={`patient:${p.id}`} onSelect={() => go(`/patients/${p.id}`)} className={itemCls}>
                <UserRound />
                <span className="flex-1 truncate">
                  {p.name} <span className="mono text-xs text-ink-3">{p.id}</span>
                </span>
                <span className="text-xs text-ink-3">{CLINICAL[p.status].label}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}

        <Command.Group heading="Actions" className={groupCls}>
          <Command.Item value="New appointment" keywords={['book', 'schedule']} onSelect={() => run(() => set({ dialog: 'appointment' }))} className={itemCls}>
            <CalendarPlus /> New appointment
          </Command.Item>
          <Command.Item value="Register patient" keywords={['admit', 'add', 'new']} onSelect={() => run(() => set({ dialog: 'patient' }))} className={itemCls}>
            <UserPlus /> Register or admit patient
          </Command.Item>
          <Command.Item value="Order lab test" keywords={['laboratory']} onSelect={() => run(() => set({ dialog: 'lab' }))} className={itemCls}>
            <FlaskConical /> Order lab test
          </Command.Item>
          <Command.Item value="Log emergency arrival" keywords={['er', 'triage']} onSelect={() => run(() => set({ dialog: 'er' }))} className={itemCls}>
            <Siren /> Log emergency arrival
          </Command.Item>
          <Command.Item value="Ask clinical assistant" keywords={['ai', 'copilot']} onSelect={() => run(() => set({ assistantOpen: true }))} className={itemCls}>
            <Sparkles /> Ask the clinical assistant
          </Command.Item>
          <Command.Item value="Toggle theme" keywords={['dark', 'light', 'mode']} onSelect={() => run(() => set({ theme: theme === 'dark' ? 'light' : 'dark' }))} className={itemCls}>
            {theme === 'dark' ? <Sun /> : <Moon />} Switch to {theme === 'dark' ? 'light' : 'dark'} theme
          </Command.Item>
          <Command.Item value="Toggle sidebar" keywords={['collapse']} onSelect={() => run(() => set({ sidebarCollapsed: !useUi.getState().sidebarCollapsed }))} className={itemCls}>
            <PanelLeft /> Collapse or expand sidebar
          </Command.Item>
        </Command.Group>

        <Command.Group heading="Pages" className={groupCls}>
          {ALL_NAV.filter((n) => !n.roles || n.roles.includes(role)).map((n) => (
            <Command.Item key={n.to} value={n.label} keywords={[n.group, n.keywords ?? '']} onSelect={() => go(n.to)} className={itemCls}>
              <n.icon /> <span className="flex-1">{n.label}</span>
              <span className="text-xs text-ink-3">{n.group}</span>
            </Command.Item>
          ))}
        </Command.Group>

        <Command.Group heading="Doctors" className={groupCls}>
          {DOCTORS.map((d) => (
            <Command.Item key={d.id} value={d.name} keywords={[d.specialization]} onSelect={() => go(`/doctors?d=${d.id}`)} className={itemCls}>
              <Stethoscope /> <span className="flex-1">{d.name}</span>
              <span className="text-xs text-ink-3">{d.specialization}</span>
            </Command.Item>
          ))}
        </Command.Group>
      </Command.List>
      <div className="flex items-center gap-4 border-t border-line bg-subtle px-4 py-2 text-2xs text-ink-3">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> navigate
        </span>
        <span className="flex items-center gap-1">
          <Kbd>
            <CornerDownLeft className="size-3" />
          </Kbd>
          open
        </span>
        <span className="ml-auto">Synthetic data only</span>
      </div>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
