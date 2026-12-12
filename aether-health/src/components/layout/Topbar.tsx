import { Link, useLocation, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Bell, CalendarPlus, ChevronRight, FlaskConical, Menu as MenuIcon, Moon, Plus, Search, Siren, Sun, UserPlus, CheckCheck, Trash2 } from 'lucide-react';
import { cn } from '@/utils/cn';
import { fmtRelative } from '@/utils/format';
import { ROLE_PROFILE, useUi } from '@/store/ui';
import { useHospital } from '@/store/hospital';
import { usePatientMap } from '@/store/selectors';
import { useNow } from '@/hooks/useNow';
import { Button } from '../ui/button';
import { Avatar, Kbd, EmptyState } from '../ui/misc';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from '../ui/menu';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Tooltip } from '../ui/tooltip';
import { navFor } from './nav';

function Breadcrumbs() {
  const { pathname } = useLocation();
  const byId = usePatientMap();
  const item = navFor(pathname);
  const crumbs: { label: string; to?: string }[] = [{ label: item?.label ?? 'Not found', to: item && pathname !== item.to ? item.to : undefined }];
  const m = pathname.match(/^\/patients\/(.+)$/);
  if (m) crumbs.push({ label: byId.get(decodeURIComponent(m[1]))?.name ?? 'Patient' });
  if (pathname === '/help') crumbs.splice(0, 1, { label: 'Help & support' });
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
      <span className="hidden text-ink-3 sm:inline">{item?.group ?? 'Aether'}</span>
      <ChevronRight className="hidden size-3.5 text-ink-3/70 sm:inline" />
      {crumbs.map((c, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1.5">
          {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-ink-3/70" />}
          {c.to ? (
            <Link to={c.to} className="truncate text-ink-2 hover:text-ink">
              {c.label}
            </Link>
          ) : (
            <span className="truncate font-medium text-ink">{c.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

function LiveStatus() {
  const now = useNow(15_000);
  return (
    <Tooltip content={`All clinical feeds connected · last sync ${format(now, 'HH:mm:ss')}`}>
      <span className="hidden items-center gap-2 rounded-md px-2 py-1 text-xs font-medium text-ink-2 xl:flex">
        <span className="relative flex size-2">
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-ok/60" />
          <span className="relative size-2 rounded-full bg-ok" />
        </span>
        Live
      </span>
    </Tooltip>
  );
}

const KIND_DOT: Record<string, string> = { alert: 'bg-crit', lab: 'bg-warn', bed: 'bg-blue', appointment: 'bg-brand', system: 'bg-ink-3' };

function Notifications() {
  const notifications = useHospital((s) => s.notifications);
  const markRead = useHospital((s) => s.markNotificationRead);
  const markAll = useHospital((s) => s.markAllNotificationsRead);
  const clear = useHospital((s) => s.clearNotifications);
  const navigate = useNavigate();
  const unread = notifications.filter((n) => !n.read).length;
  return (
    <Popover>
      <Tooltip content="Notifications">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Notifications, ${unread} unread`} className="relative">
            <Bell />
            {unread > 0 && (
              <span className="num absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-crit px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-surface">{unread}</span>
            )}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent className="w-[380px] max-w-[calc(100vw-24px)] overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <p className="flex-1 text-sm font-semibold">Notifications</p>
          <Button size="xs" variant="ghost" onClick={markAll} disabled={!unread}>
            <CheckCheck /> Mark all read
          </Button>
          <Tooltip content="Clear all">
            <Button size="icon-sm" variant="ghost" onClick={clear} aria-label="Clear all notifications" disabled={!notifications.length}>
              <Trash2 />
            </Button>
          </Tooltip>
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {notifications.length === 0 ? (
            <EmptyState icon={<Bell />} title="You're all caught up" body="New alerts, results and bed changes appear here." />
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                onClick={() => {
                  markRead(n.id);
                  if (n.href) navigate(n.href);
                }}
                className={cn('flex w-full gap-3 border-b border-line/70 px-4 py-3 text-left last:border-0 hover:bg-subtle', !n.read && 'bg-brand-soft/30')}
              >
                <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read ? 'bg-line-strong' : KIND_DOT[n.kind])} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className={cn('flex-1 truncate text-sm', n.read ? 'text-ink-2' : 'font-medium text-ink')}>{n.title}</span>
                    <span className="shrink-0 text-2xs text-ink-3">{fmtRelative(n.at)}</span>
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-xs text-ink-2">{n.body}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function Topbar() {
  const ui = useUi();
  const profile = ROLE_PROFILE[ui.role];
  const now = useNow(60_000);
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-canvas/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
      <Button variant="ghost" size="icon" className="-ml-1 lg:hidden" aria-label="Open navigation" onClick={() => ui.set({ mobileNavOpen: true })}>
        <MenuIcon />
      </Button>
      <div className="min-w-0 flex-1">
        <Breadcrumbs />
      </div>

      <button
        onClick={() => ui.set({ commandOpen: true })}
        className="hidden h-8 w-[260px] items-center gap-2 rounded-md bg-surface px-2.5 text-sm text-ink-3 shadow-[0_0_0_1px_rgb(var(--line-strong))] transition-colors hover:text-ink-2 md:flex"
        aria-label="Search (Command K)"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search patients, pages…</span>
        <Kbd>⌘</Kbd>
        <Kbd>K</Kbd>
      </button>
      <Button variant="ghost" size="icon" className="md:hidden" aria-label="Search" onClick={() => ui.set({ commandOpen: true })}>
        <Search />
      </Button>

      <span className="num ml-2 hidden text-sm text-ink-2 2xl:inline">{format(now, 'EEE, d MMM')}</span>
      <LiveStatus />

      <div className="flex items-center gap-0.5">
        <Notifications />
        <Tooltip content={ui.theme === 'dark' ? 'Light theme' : 'Dark theme'}>
          <Button variant="ghost" size="icon" aria-label="Toggle theme" onClick={() => ui.set({ theme: ui.theme === 'dark' ? 'light' : 'dark' })}>
            {ui.theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
        </Tooltip>
      </div>

      <Menu>
        <MenuTrigger asChild>
          <Button variant="primary" size="sm" className="ml-1 w-8 px-0 sm:w-auto sm:px-2.5" aria-label="Quick actions">
            <Plus />
            <span className="hidden sm:inline">Quick action</span>
          </Button>
        </MenuTrigger>
        <MenuContent className="w-60">
          <MenuLabel>Create</MenuLabel>
          <MenuItem icon={<CalendarPlus />} onSelect={() => ui.set({ dialog: 'appointment' })}>
            New appointment
          </MenuItem>
          <MenuItem icon={<UserPlus />} onSelect={() => ui.set({ dialog: 'patient' })}>
            Register patient
          </MenuItem>
          <MenuItem icon={<FlaskConical />} onSelect={() => ui.set({ dialog: 'lab' })}>
            Order lab test
          </MenuItem>
          <MenuItem icon={<Siren />} onSelect={() => ui.set({ dialog: 'er' })}>
            Log emergency arrival
          </MenuItem>
        </MenuContent>
      </Menu>

      <div className="ml-2 hidden items-center gap-2.5 border-l border-line pl-3 lg:flex">
        <Avatar name={profile.name} size={30} />
        <div className="hidden leading-tight xl:block">
          <p className="text-sm font-medium text-ink">{profile.name}</p>
          <p className="text-xs text-ink-3">{profile.title}</p>
        </div>
      </div>
    </header>
  );
}
