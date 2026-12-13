// The fictional ward's plans, as signed orders, so a change on stage is a real version 2 of a real version 1.
import type { Instruction } from '../types';
import { orderKey } from './compile';
import { RULEBOOK } from './library';
import { parseOrder } from './parse';
import type { PlanVersion } from './types';

const LINES: Record<string, string> = {
  'i1': 'Clopidogrel 75 mg once daily after breakfast for 12 months',
  'i2': 'Aspirin 75 mg once daily after lunch, ongoing',
  'i3': 'Atorvastatin 40 mg once daily at night, ongoing',
  'i4': 'Metoprolol 25 mg twice daily, morning and night, ongoing',
  'i6': 'Follow-up in Cardiology OPD after 7 days',
  'lakshmi-custom-1': 'Furosemide 40 mg once daily after breakfast, ongoing',
  'fatima-i1': 'Warfarin 5 mg once daily at night, ongoing',
};

/** Version 1 for one sample patient. Also stamps each instruction with the order it stands for. */
export function samplePlan(patientId: string, instructions: Instruction[], at: string): PlanVersion {
  const orders = instructions.flatMap((ins) => {
    const line = LINES[ins.id] ?? LINES[ins.template_key ?? ''];
    if (!line) return [];
    const o = parseOrder(line, `o${ins.position}`, 'sample');
    ins.order = { key: orderKey(o), action: 'new', slots: o.slots };
    return [o];
  });
  return {
    id: `${patientId}-v1`,
    patient_id: patientId,
    version: 1,
    rev: 1,
    state: 'published',
    orders,
    home_meds: [],
    rulebook: RULEBOOK.version,
    checked_by: 'Sample nurse',
    signed_by: 'Sample doctor',
    signed_at: at,
    taught: instructions.filter((i) => i.order).map((i) => i.id),
    events: [{ at, who: 'Sample data', what: 'Version 1, part of the fictional ward. No real doctor signed it.' }],
  };
}
