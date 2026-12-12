// Interface preferences (persisted) and transient UI state (not persisted).
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Role } from '@/types';

export type Theme = 'light' | 'dark' | 'system';
export type Density = 'comfortable' | 'compact';
export type DateRangeKey = 'today' | '7d' | '30d' | '12m';
export type GlobalDialog = 'patient' | 'appointment' | 'lab' | 'er' | null;

interface UiState {
  theme: Theme;
  sidebarCollapsed: boolean;
  role: Role;
  branch: string;
  density: Density;
  dateRange: DateRangeKey;
  alertSound: boolean;
  notifyCritical: boolean;
  notifyAppointments: boolean;
  notifyLabs: boolean;
  monitorColumns: 1 | 2 | 3;
  // transient
  commandOpen: boolean;
  mobileNavOpen: boolean;
  assistantOpen: boolean;
  dialog: GlobalDialog;
  set: (patch: Partial<Omit<UiState, 'set' | 'toggle'>>) => void;
  toggle: (key: 'sidebarCollapsed' | 'commandOpen' | 'mobileNavOpen' | 'assistantOpen') => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: 'light',
      sidebarCollapsed: false,
      role: 'doctor',
      branch: 'Bengaluru Central',
      density: 'comfortable',
      dateRange: '7d',
      alertSound: false,
      notifyCritical: true,
      notifyAppointments: true,
      notifyLabs: true,
      monitorColumns: 2,
      commandOpen: false,
      mobileNavOpen: false,
      assistantOpen: false,
      dialog: null,
      set: (patch) => set(patch),
      toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<UiState>),
    }),
    {
      name: 'aether.ui',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ commandOpen: _c, mobileNavOpen: _m, assistantOpen: _a, dialog: _d, set: _s, toggle: _t, ...rest }) => rest,
    },
  ),
);

export const ROLE_PROFILE: Record<Role, { name: string; title: string; initials: string; greeting: string }> = {
  doctor: { name: 'Dr. Ananya Sharma', title: 'Chief Medical Officer', initials: 'AS', greeting: 'Dr. Sharma' },
  nurse: { name: 'Sr. Asha Thomas', title: 'Nursing Superintendent', initials: 'AT', greeting: 'Sister Asha' },
  admin: { name: 'Rahul Verma', title: 'Hospital Administrator', initials: 'RV', greeting: 'Rahul' },
};
