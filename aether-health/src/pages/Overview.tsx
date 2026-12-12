import { useState } from 'react';
import { format } from 'date-fns';
import { CalendarPlus, Download, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { KpiRow } from '@/components/dashboard/KpiRow';
import { PatientFlowPanel } from '@/components/dashboard/PatientFlowPanel';
import { OccupancyDonut } from '@/components/dashboard/OccupancyDonut';
import { RecentPatients } from '@/components/dashboard/RecentPatients';
import { TodaySchedule } from '@/components/dashboard/TodaySchedule';
import { CriticalAlerts, DepartmentPerformance, DoctorAvailability } from '@/components/dashboard/OperationsPanels';
import { Button } from '@/components/ui/button';
import { TeachBackStrip } from '@/components/teachback/TeachBack';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/misc';
import { Tooltip } from '@/components/ui/tooltip';
import { ROLE_PROFILE, useUi, type DateRangeKey } from '@/store/ui';
import { useDeptOccupancy, useKpis } from '@/store/selectors';
import { useHospital } from '@/store/hospital';
import { useLoad } from '@/hooks/useLoad';
import { useNow } from '@/hooks/useNow';
import { downloadCsv, toCsv } from '@/utils/csv';

const greeting = (h: number) => (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

function OverviewSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading overview">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[146px] rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        <Skeleton className="h-[440px] rounded-xl" />
        <Skeleton className="h-[440px] rounded-xl" />
      </div>
    </div>
  );
}

export default function Overview() {
  const role = useUi((s) => s.role);
  const dateRange = useUi((s) => s.dateRange);
  const setUi = useUi((s) => s.set);
  const k = useKpis();
  const occ = useDeptOccupancy();
  const alerts = useHospital((s) => s.alerts);
  const now = useNow(60_000);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const { loading } = useLoad('overview');

  const exportReport = () => {
    const rows = [
      { section: 'Summary', item: 'Total patients', value: k.totalPatients },
      { section: 'Summary', item: 'Change vs last month (%)', value: k.monthChangePct.toFixed(1) },
      { section: 'Summary', item: 'Appointments today', value: k.appointmentsToday },
      { section: 'Summary', item: 'Appointments remaining', value: k.appointmentsRemaining },
      { section: 'Summary', item: 'Beds occupied', value: `${k.occupied}/${k.totalBeds}` },
      { section: 'Summary', item: 'Occupancy (%)', value: k.occupancyPct.toFixed(1) },
      { section: 'Summary', item: 'Critical patients', value: k.critical },
      { section: 'Summary', item: 'Open alerts', value: k.openAlerts },
      ...occ.map((d) => ({ section: 'Occupancy', item: d.name, value: `${d.occupied}/${d.total} (${d.pct.toFixed(0)}%), ${d.available} free` })),
      ...alerts.filter((a) => !a.acknowledgedAt).map((a) => ({ section: 'Open alert', item: a.title, value: `${a.patientId} · ${a.severity}` })),
    ];
    downloadCsv(`aether-overview-${format(new Date(), 'yyyy-MM-dd-HHmm')}.csv`, toCsv(rows, [
      { key: 'section', label: 'Section' },
      { key: 'item', label: 'Item' },
      { key: 'value', label: 'Value' },
    ]));
    toast.success('Report exported', { description: 'Overview summary saved as CSV.' });
  };

  return (
    <>
      <PageHeader
        title={`${greeting(now.getHours())}, ${ROLE_PROFILE[role].greeting}`}
        description="Here’s what’s happening across your hospital today."
        meta={
          <span className="flex items-center gap-1.5">
            Updated {format(updatedAt, 'HH:mm')}
            <Tooltip content="Refresh">
              <button
                className="grid size-5 place-items-center rounded text-ink-3 hover:bg-sunken hover:text-ink"
                aria-label="Refresh data"
                onClick={() => {
                  setUpdatedAt(new Date());
                  toast('Data refreshed', { description: 'All panels are showing the latest synthetic data.' });
                }}
              >
                <RefreshCw className="size-3" />
              </button>
            </Tooltip>
          </span>
        }
        actions={
          <>
            <Select<DateRangeKey>
              ariaLabel="Date range"
              value={dateRange}
              onChange={(v) => setUi({ dateRange: v })}
              className="w-[150px]"
              options={[
                { value: 'today', label: 'Today' },
                { value: '7d', label: 'Last 7 days' },
                { value: '30d', label: 'Last 30 days' },
                { value: '12m', label: 'Last 12 months' },
              ]}
            />
            <Button onClick={exportReport}>
              <Download /> Export
            </Button>
            <Button variant="primary" onClick={() => setUi({ dialog: 'appointment' })}>
              <CalendarPlus /> New appointment
            </Button>
          </>
        }
      />

      {loading ? (
        <OverviewSkeleton />
      ) : (
        <div className="space-y-5">
          <KpiRow />
          <TeachBackStrip />
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
            <PatientFlowPanel />
            <OccupancyDonut />
          </div>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
            <RecentPatients />
            <TodaySchedule />
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 2xl:grid-cols-3">
            <CriticalAlerts />
            <DoctorAvailability />
            <DepartmentPerformance className="lg:col-span-2 2xl:col-span-1" />
          </div>
        </div>
      )}
    </>
  );
}
