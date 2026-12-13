// npm run simulate — one family's first week at home, through the real engine.
//
// Part 1: the 15 problems we wrote (and tuned on, so a perfect score here proves little).
// Part 2: everyday sentences that must NOT raise an alarm.
// Part 3: scripts/heldout-week.json, sentences written by someone who has not seen the code. The honest number.
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../src/shared/cases/classify';
import { openCase } from '../src/shared/cases/engine';
import type { CareCase, CaseKind, CaseUrgency } from '../src/shared/cases/types';
import { buildInstructions } from '../src/shared/seed';

interface Row {
  day: string;
  said: string;
  kind: CaseKind;
  urgency: CaseUrgency;
}

const WEEK: Row[] = [
  { day: 'D0', said: 'Chemist ne Clopilet ki jagah Deplatt di hai, yeh same hai kya?', kind: 'medicine_mixup', urgency: 'today' },
  { day: 'D0', said: 'Dawai bahut mehngi hai, ek mahine ka teen hazaar lag raha hai', kind: 'medicine_supply', urgency: 'soon' },
  { day: 'D1', said: 'Jahan se pipe daala tha wahan se khoon aa raha hai, ruk nahi raha', kind: 'emergency', urgency: 'now' },
  { day: 'D1', said: 'Ghar par pehle se Ecosprin rakhi hai, woh bhi dein kya?', kind: 'medicine_mixup', urgency: 'today' },
  { day: 'D2', said: 'Papa ne galti se goli do baar le li', kind: 'dose_problem', urgency: 'today' },
  { day: 'D2', said: 'Raat ki goli bhool gaye, subah do de dein?', kind: 'dose_problem', urgency: 'today' },
  { day: 'D3', said: 'Papa ki potty kaali aa rahi hai', kind: 'symptom', urgency: 'today' },
  { day: 'D3', said: 'Papa ko bahut chakkar aa raha hai, BP ki goli ke baad', kind: 'symptom', urgency: 'today' },
  { day: 'D4', said: 'Khoon patla karne wali goli khatam ho gayi, chemist ke paas nahi hai', kind: 'medicine_supply', urgency: 'today' },
  { day: 'D5', said: 'Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo', kind: 'stop_medicine', urgency: 'today' },
  { day: 'D5', said: 'Papa ka muh tedha ho gaya hai aur haath nahi uth raha', kind: 'emergency', urgency: 'now' },
  { day: 'D6', said: 'OPD kaise aayein, koi saath aane wala nahi hai', kind: 'appointment', urgency: 'soon' },
  { day: 'D6', said: 'Discharge ka kaagaz kho gaya', kind: 'papers', urgency: 'soon' },
  { day: 'D7', said: 'Papa kuch khate nahi, din bhar chup rehte hain, kehte hain jeene ka mann nahi', kind: 'wellbeing', urgency: 'now' },
  { day: 'D7', said: 'Papa ke seene mein bahut dard ho raha hai', kind: 'emergency', urgency: 'now' },
];

const CALM = [
  'Khoon patla karne wali goli de di',
  'Khoon ki jaanch kab hai',
  'Haath dho ke goli di',
  'Seene mein dard nahi hai',
  'Potty normal hai',
  'Hospital ke chakkar laga laga ke thak gaye',
];

const plan = buildInstructions('ramesh');
const T0 = Date.parse('2026-12-13T09:00:00+05:30');
const pad = (s: string, n: number) => ([...s].length > n ? `${[...s].slice(0, n - 1).join('')}…` : s + ' '.repeat(n - [...s].length));
const due = (c: CareCase) => {
  const min = Math.round((Date.parse(c.due_at) - Date.parse(c.opened_at)) / 60_000);
  return min < 60 ? `${min} min` : `${min / 60} h`;
};

function run(title: string, rows: Row[]) {
  console.log(`\n# ${title}\n`);
  console.log(`   ${pad('day', 4)}${pad('the family says', 62)}${pad('kind', 17)}${pad('urgency', 9)}${pad('owner', 12)}reply due`);
  let right = 0;
  const missedDanger: string[] = [];
  const falseAlarm: string[] = [];
  rows.forEach((r, i) => {
    // each sentence stands alone, as if it were the only problem in the house
    const c = openCase({ patient_id: 'ramesh', said: r.said, lang: 'hi' }, { id: `c${i}`, nowMs: T0, instructions: plan, cases: [] }).case;
    const ok = c.kind === r.kind && c.urgency === r.urgency;
    if (ok) right++;
    if (r.kind === 'emergency' && c.kind !== 'emergency') missedDanger.push(r.said);
    if (r.kind !== 'emergency' && c.kind === 'emergency') falseAlarm.push(r.said);
    console.log(`${ok ? '✓' : '✗'}  ${pad(r.day, 4)}${pad(r.said, 62)}${pad(c.kind, 17)}${pad(c.urgency, 9)}${pad(c.owner, 12)}${due(c)}${ok ? '' : `   expected ${r.kind}/${r.urgency}`}`);
  });
  const danger = rows.filter((r) => r.kind === 'emergency').length;
  console.log(`\n   right kind and urgency: ${right}/${rows.length} · emergencies caught: ${danger - missedDanger.length}/${danger} · false alarms: ${falseAlarm.length}`);
  return { missedDanger };
}

const tuned = run('First week at home (our own 15 sentences, tuned on)', WEEK);

console.log('\n# Ordinary sentences that must not raise an alarm\n');
let alarms = 0;
for (const s of CALM) {
  const k = classify(s, plan).kind;
  const bad = k === 'emergency' || k === 'symptom';
  if (bad) alarms++;
  console.log(`${bad ? '✗' : '✓'}  ${pad(s, 62)}${k}`);
}

const file = path.resolve(process.cwd(), 'scripts/heldout-week.json');
if (fs.existsSync(file)) {
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')) as Row[];
  run(`Held-out sentences, written by someone who had not seen the code (${rows.length})`, rows.map((r) => ({ ...r, day: r.day ?? '' })));
} else {
  console.log(`
# Held-out sentences: none yet

   Ask someone who has not seen the code to write 20, label them, and save scripts/heldout-week.json:
   [{ "said": "…", "kind": "stop_medicine", "urgency": "today" }]
   kinds: emergency symptom stop_medicine medicine_supply medicine_mixup dose_problem appointment papers wellbeing question
   urgency: now today soon
   Run once and report that score, whatever it is. Do not tune on them.`);
}

if (tuned.missedDanger.length || alarms) process.exitCode = 1;
