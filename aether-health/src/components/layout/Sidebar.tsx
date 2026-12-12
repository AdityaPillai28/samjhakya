import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Building, ChevronsUpDown, LifeBuoy, LogOut, Moon, PanelLeftClose, PanelLeftOpen, RotateCcw, Settings, Sun, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useSk } from '@/services/samjhakya';
import { cn } from '@/utils/cn';
import { ROLE_PROFILE, useUi } from '@/store/ui';
import { useHospital } from '@/store/hospital';
import { useKpis } from '@/store/selectors';
import { HOSPITAL } from '@/data/reference';
import type { Role } from '@/types';
import { Avatar } from '../ui/misc';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger, MenuCheck } from '../ui/menu';
import { Tooltip } from '../ui/tooltip';
import { NAV, type NavItem } from './nav';
import { Wordmark } from './Logo';

const ROLE_LABEL: Record<Role, string> = { doctor: 'Doctor', nurse: 'Nurse', admin: 'Administrator' };

function useBadges(): Record<string, React.ReactNode> {
  const k = useKpis();
  const er = useHospital((s) => s.emergency.filter((c) => c.status === 'waiting').length);
  const homeAlerts = useSk((s) => (s.state ? s.state.alerts.filter((a) => !a.resolved && a.kind === 'red_flag' && !a.acknowledged_at).length : 0));
  return {
    '/monitoring': <span className="size-1.5 rounded-full bg-ok" aria-label="live" />,
    '/emergency': er ? <span className="num text-2xs font-semibold text-ink-3">{er}</span> : null,
    '/discharge': homeAlerts ? <span className="num text-2xs font-semibold text-crit" aria-label={`${homeAlerts} danger signs from home`}>{homeAlerts}</span> : null,
    '/ai': k.critical ? <span className="num text-2xs font-semibold text-crit">{k.critical}</span> : null,
  };
}

function NavRow({ item, collapsed, badge, onNavigate }: { item: NavItem; collapsed: boolean; badge?: React.ReactNode; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const active = item.to === '/' ? pathname === '/' : pathname.startsWith(item.to);
  const Icon = item.icon;
  const link = (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex h-8 items-center gap-2.5 rounded-md text-[13.5px] transition-colors',
        collapsed ? 'w-9 justify-center' : 'px-2.5',
        active ? 'bg-brand-soft font-semibold text-brand-ink' : 'font-medium text-ink-2 hover:bg-sunken hover:text-ink',
      )}
    >
      <Icon className={cn('size-[17px] shrink-0', active ? 'text-brand' : 'text-ink-3 group-hover:text-ink-2')} strokeWidth={active ? 2.2 : 1.8} />
      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
      {!collapsed && badge}
    </NavLink>
  );
  return collapsed ? (
    <Tooltip content={item.label} side="right">
      {link}
    </Tooltip>
  ) : (
    link
  );
}

export function SidebarContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const ui = useUi();
  const navigate = useNavigate();
  const reset = useHospital((s) => s.reset);
  const badges = useBadges();
  const profile = ROLE_PROFILE[ui.role];

  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'px-4')}>
        <NavLink to="/" onClick={onNavigate} aria-label="Aether Health home">
          <Wordmark collapsed={collapsed} />
        </NavLink>
      </div>

      <nav className={cn('min-h-0 flex-1 overflow-y-auto pb-4 pt-1', collapsed ? 'px-3.5' : 'px-3')} aria-label="Main">
        {NAV.map((g) => {
          const items = g.items.filter((i) => !i.roles || i.roles.includes(ui.role));
          if (!items.length) return null;
          return (
            <div key={g.group} className="mt-4 first:mt-1">
              {collapsed ? <div className="mx-auto mb-2 h-px w-5 bg-line" /> : <p className="mb-1 px-2.5 text-2xs font-semibold uppercase tracking-[0.09em] text-ink-3">{g.group}</p>}
              <div className="space-y-px">
                {items.map((i) => (
                  <NavRow key={i.to} item={i} collapsed={collapsed} badge={badges[i.to]} onNavigate={onNavigate} />
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      <div className={cn('shrink-0 space-y-1 border-t border-line py-3', collapsed ? 'px-3.5' : 'px-3')}>
        <NavRow item={{ to: '/help', label: 'Help & support', icon: LifeBuoy }} collapsed={collapsed} onNavigate={onNavigate} />

        <Menu>
          <Tooltip content={`Branch: ${ui.branch}`} side="right" disabled={!collapsed}>
            <MenuTrigger
              className={cn('flex h-8 w-full items-center gap-2.5 rounded-md text-[13.5px] font-medium text-ink-2 hover:bg-sunken hover:text-ink', collapsed ? 'w-9 justify-center' : 'px-2.5')}
              aria-label="Switch hospital branch"
            >
              <Building className="size-[17px] text-ink-3" strokeWidth={1.8} />
              {!collapsed && (
                <>
                  <span className="flex-1 truncate text-left">{ui.branch}</span>
                  <ChevronsUpDown className="size-3.5 text-ink-3" />
                </>
              )}
            </MenuTrigger>
          </Tooltip>
          <MenuContent align="start" className="w-56">
            <MenuLabel>Hospital branch</MenuLabel>
            {HOSPITAL.branches.map((b) => (
              <MenuCheck
                key={b}
                checked={ui.branch === b}
                onSelect={() => {
                  ui.set({ branch: b });
                  toast.success(`Switched to ${b}`, { description: 'Demo data is shared across branches.' });
                }}
              >
                {b}
              </MenuCheck>
            ))}
          </MenuContent>
        </Menu>

        <Menu>
          <MenuTrigger
            className={cn('mt-1 flex w-full items-center gap-2.5 rounded-md text-left hover:bg-sunken', collapsed ? 'h-9 w-9 justify-center' : 'h-11 px-2')}
            aria-label="Account menu"
          >
            <Avatar name={profile.name} size={28} />
            {!collapsed && (
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-semibold text-ink">{profile.name}</span>
                <span className="block truncate text-xs text-ink-3">{profile.title}</span>
              </span>
            )}
            {!collapsed && <ChevronsUpDown className="size-3.5 text-ink-3" />}
          </MenuTrigger>
          <MenuContent align="start" className="w-60">
            <MenuLabel>View as role</MenuLabel>
            {(['doctor', 'nurse', 'admin'] as Role[]).map((r) => (
              <MenuCheck
                key={r}
                checked={ui.role === r}
                onSelect={() => {
                  ui.set({ role: r });
                  toast(`Viewing as ${ROLE_LABEL[r]}`, { description: `${ROLE_PROFILE[r].name} · navigation adapted to this role` });
                }}
              >
                <span className="flex items-center justify-between gap-2">
                  {ROLE_LABEL[r]}
                  <span className="text-xs text-ink-3">{ROLE_PROFILE[r].name.split(' ').slice(-1)}</span>
                </span>
              </MenuCheck>
            ))}
            <MenuSeparator />
            <MenuItem icon={<UserRound />} onSelect={() => navigate('/settings')}>
              Profile & preferences
            </MenuItem>
            <MenuItem icon={ui.theme === 'dark' ? <Sun /> : <Moon />} onSelect={() => ui.set({ theme: ui.theme === 'dark' ? 'light' : 'dark' })}>
              {ui.theme === 'dark' ? 'Light theme' : 'Dark theme'}
            </MenuItem>
            <MenuItem icon={<Settings />} onSelect={() => navigate('/settings')}>
              Settings
            </MenuItem>
            <MenuItem
              icon={<RotateCcw />}
              onSelect={() => {
                reset();
                toast.success('Demo data reset', { description: 'The synthetic hospital was rebuilt from its seed.' });
              }}
            >
              Reset demo data
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={<LogOut />} onSelect={() => navigate('/signed-out')}>
              Sign out
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </div>
  );
}

export function Sidebar() {
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const toggle = useUi((s) => s.toggle);
  return (
    <motion.aside
      className="sticky top-0 z-30 hidden h-screen shrink-0 border-r border-line bg-surface lg:block"
      animate={{ width: collapsed ? 64 : 240 }}
      initial={false}
      transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <SidebarContent collapsed={collapsed} />
      <Tooltip content={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} side="right">
        <button
          onClick={() => toggle('sidebarCollapsed')}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="absolute -right-3 top-[18px] grid size-6 place-items-center rounded-full bg-surface text-ink-3 shadow-[0_0_0_1px_rgb(var(--line-strong)),0_1px_2px_rgb(16_24_40/0.08)] hover:text-ink"
        >
          {collapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
        </button>
      </Tooltip>
    </motion.aside>
  );
}

