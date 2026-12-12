import {
  Activity,
  BarChart3,
  BedDouble,
  Building2,
  CalendarDays,
  FileText,
  FlaskConical,
  FolderHeart,
  HeartHandshake,
  HeartPulse,
  LayoutGrid,
  Pill,
  Receipt,
  Settings,
  Siren,
  Sparkles,
  Stethoscope,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@/types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** roles that see this item; all roles when omitted */
  roles?: Role[];
  keywords?: string;
}

export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Workspace',
    items: [
      { to: '/', label: 'Overview', icon: LayoutGrid, keywords: 'dashboard home' },
      { to: '/patients', label: 'Patients', icon: Users, keywords: 'directory register' },
      { to: '/appointments', label: 'Appointments', icon: CalendarDays, keywords: 'calendar schedule booking' },
      { to: '/doctors', label: 'Doctors', icon: Stethoscope, keywords: 'physicians consultants' },
      { to: '/departments', label: 'Departments', icon: Building2, keywords: 'units' },
    ],
  },
  {
    group: 'Clinical',
    items: [
      { to: '/monitoring', label: 'Live Monitoring', icon: HeartPulse, keywords: 'ecg vitals waveform', roles: ['doctor', 'nurse'] },
      { to: '/icu', label: 'ICU Management', icon: Activity, keywords: 'intensive care' },
      { to: '/emergency', label: 'Emergency', icon: Siren, keywords: 'er triage casualty' },
      { to: '/laboratory', label: 'Laboratory', icon: FlaskConical, keywords: 'lab tests results' },
      { to: '/pharmacy', label: 'Pharmacy', icon: Pill, keywords: 'medicines inventory stock' },
      { to: '/discharge', label: 'Discharge Follow-up', icon: HeartHandshake, keywords: 'samjhakya teach-back family home calls readmission' },
      { to: '/records', label: 'Medical Records', icon: FolderHeart, keywords: 'documents emr' },
    ],
  },
  {
    group: 'Intelligence',
    items: [
      { to: '/ai', label: 'AI Insights', icon: Sparkles, keywords: 'risk deterioration sepsis forecast', roles: ['doctor', 'nurse', 'admin'] },
      { to: '/analytics', label: 'Analytics', icon: BarChart3, keywords: 'charts trends' },
      { to: '/reports', label: 'Reports', icon: FileText, keywords: 'export csv' },
    ],
  },
  {
    group: 'Administration',
    items: [
      { to: '/beds', label: 'Bed Management', icon: BedDouble, keywords: 'ward floor occupancy' },
      { to: '/staff', label: 'Staff Management', icon: UserCog, keywords: 'nurses roster shifts', roles: ['admin', 'nurse'] },
      { to: '/billing', label: 'Billing', icon: Receipt, keywords: 'invoices payments insurance', roles: ['admin'] },
      { to: '/settings', label: 'Settings', icon: Settings, keywords: 'preferences theme' },
    ],
  },
];

export const ALL_NAV = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group })));

export function navFor(pathname: string) {
  if (pathname === '/') return ALL_NAV[0];
  return ALL_NAV.filter((i) => i.to !== '/' && pathname.startsWith(i.to)).sort((a, b) => b.to.length - a.to.length)[0];
}
