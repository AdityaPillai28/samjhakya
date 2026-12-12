import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as M from '@radix-ui/react-dropdown-menu';
import { toast } from 'sonner';
import { CalendarPlus, ChevronRight, ExternalLink, LogOut, MoreHorizontal, Activity } from 'lucide-react';
import type { ClinicalStatus, Patient } from '@/types';
import { useHospital } from '@/store/hospital';
import { usePermissions } from '@/store/selectors';
import { ROLE_PROFILE, useUi } from '@/store/ui';
import { Button } from '../ui/button';
import { CLINICAL } from '../ui/badge';
import { ConfirmDialog } from '../ui/confirm';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import { BookingDialog } from '../appointments/BookingDialog';
import { dischargeNote, useTeachBack } from '@/services/samjhakya';

/** Status change with the side effects a clinician would expect (alerts, bed release). */
export function useStatusChange() {
  const setStatus = useHospital((s) => s.setPatientStatus);
  const role = useUi((s) => s.role);
  return (p: Patient, status: ClinicalStatus) => {
    const prev = p.status;
    setStatus(p.id, status, ROLE_PROFILE[role].name);
    toast.success(`${p.name}: ${CLINICAL[status].label.toLowerCase()}`, {
      description: status === 'critical' ? 'Critical alert raised; KPIs and bed board updated.' : 'Dashboard metrics updated.',
      action: prev !== 'discharged' && status !== 'discharged' ? { label: 'Undo', onClick: () => setStatus(p.id, prev) } : undefined,
    });
  };
}

export function PatientRowMenu({ patient, onOpen }: { patient: Patient; onOpen?: () => void }) {
  const navigate = useNavigate();
  const perms = usePermissions();
  const change = useStatusChange();
  const discharge = useHospital((s) => s.dischargePatient);
  const [confirm, setConfirm] = useState(false);
  const [booking, setBooking] = useState(false);
  const { conn: tbConn, tb } = useTeachBack(patient);
  const statuses: ClinicalStatus[] = ['stable', 'observation', 'critical'];

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${patient.name}`} onClick={(e) => e.stopPropagation()} className="opacity-70 group-hover:opacity-100">
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent className="w-56">
          {onOpen && (
            <MenuItem icon={<Activity />} onSelect={onOpen}>
              Quick view
            </MenuItem>
          )}
          <MenuItem icon={<ExternalLink />} onSelect={() => navigate(`/patients/${patient.id}`)}>
            Open profile
          </MenuItem>
          <MenuItem icon={<CalendarPlus />} onSelect={() => setBooking(true)}>
            Book appointment
          </MenuItem>
          {patient.status !== 'discharged' && (
            <>
              <MenuSeparator />
              <M.Sub>
                <M.SubTrigger
                  disabled={!perms.clinicalEdit}
                  className="flex h-8 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-sm text-ink outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-sunken data-[state=open]:bg-sunken"
                >
                  <span className="grid w-4 place-items-center text-ink-3 [&_svg]:size-4">{CLINICAL[patient.status].icon}</span>
                  <span className="flex-1">Change status</span>
                  <ChevronRight className="size-3.5 text-ink-3" />
                </M.SubTrigger>
                <M.Portal>
                  <M.SubContent sideOffset={6} className="z-[71] min-w-[190px] rounded-lg bg-surface p-1 shadow-pop">
                    {statuses.map((s) => (
                      <M.Item
                        key={s}
                        disabled={s === patient.status}
                        onSelect={() => change(patient, s)}
                        className="flex h-8 cursor-default select-none items-center gap-2.5 rounded-md px-2 text-sm text-ink outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-sunken [&_svg]:size-4"
                      >
                        <span className={`grid w-4 place-items-center text-${CLINICAL[s].tone}`}>{CLINICAL[s].icon}</span>
                        {CLINICAL[s].label}
                      </M.Item>
                    ))}
                  </M.SubContent>
                </M.Portal>
              </M.Sub>
              <MenuItem icon={<LogOut />} danger disabled={!perms.clinicalEdit} onSelect={() => setConfirm(true)}>
                Discharge…
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Discharge ${patient.name}?`}
        description={`The bed is released for cleaning and open alerts are closed. This can’t be undone from here.${dischargeNote(tbConn, tb, !!patient.samjhakyaId)}`}
        confirmLabel="Discharge"
        destructive
        onConfirm={() => {
          discharge(patient.id);
          toast.success(`${patient.name} discharged`, { description: 'Bed moved to cleaning.' });
        }}
      />
      <BookingDialog open={booking} onOpenChange={setBooking} defaults={{ doctorId: patient.doctorId, patient: { id: patient.id, name: patient.name } }} />
    </>
  );
}
