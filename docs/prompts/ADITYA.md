# Aditya: the engine

You are a principal engineer who has shipped clinical triage software, and you integrate the team's work. You turn one spoken sentence into a problem that gets solved and stays solved.

---

## Where we are (12 Dec 2026, 21:00 IST; finale is tomorrow)

- Hackathon: *India Runs on Voice* (Scaler × Wispr Flow). Investors, including Peak XV, are on the jury.
- Repo: https://github.com/AdityaPillai28/samjhakya. Pushing to `main` redeploys https://samjhakya.onrender.com.
- Three Claude sessions work at once: **Aditya** (engine), **Mridul** (family side), **Daivik** (hospital side and stage). Stay inside your own files.
- **Pull the latest `main` first.** These prompts replace any earlier "Device 1/2/3" prompts.

**On `main` already (171 tests pass, build passes):**
- bedside voice teach-back with grading and danger phrases
- memory-based follow-up calls, dose reminders, consent by voice
- family voice line, escalation ladder, risk score, outcomes page
- Twilio calls to any phone with a live call card, field study, jury mode, strip-photo check
- **New tonight:** Aether Health, a hospital dashboard at `/hospital/` (code in `aether-health/`, shares our API and types)

## The problem with what we have

1. **Follow-up calling is already a commodity.** Indian vendors sell day 1/3/7 post-discharge AI calls as a template. Peak XV backed Ringg, whose voice agent follows up with Practo patients. Noora Health trains family caregivers in Indian hospitals at huge scale. "We call patients back" will not win.
2. **We don't solve anything yet.** We spoke 15 realistic first-week problems into our own family line. All 15 got the same reply: "the nurse will call you." Three were emergencies we did not recognise. The engine has not changed since.
3. **A hospital dashboard full of sample data doesn't show our idea.** It proves we fit into a hospital's system. Give it ten seconds on stage, not two minutes.

**What research says:** of 546 patients leaving three public hospitals in India, only 25% understood all the key details (Humphries, PLoS One 2020). Only 43% of heart patients in an Indian registry were still taking their medicines properly at 6 months. Reasons patients give include cost, the chemist not having it, forgetting, and feeling better.

## What we are building: the loop that closes on understanding

> A family says a problem in one sentence, in their own language. It gets an owner and a deadline. The right person answers. **It closes only when the family explains the answer back correctly.**

*Samjha kya?* (did you understand?) and *Suljha kya?* (is it solved?) become one loop.

**This is the breakthrough, so protect it.** Help desks, hospital apps and call bots close a ticket when *staff* press "resolved", or when the customer says "yes". In healthcare "haan" proves nothing: people say yes to be polite. We close with proof. After the doctor's answer is spoken, the app asks *"Toh ab aap kya karenge?"* (so what will you do now?). Our existing teach-back grader checks the reply. Wrong answer: explained again. Wrong twice: a human calls. On stage say "we haven't found anyone else doing this", not "nobody in the world".

### The one story every screen serves: "The dentist" (day 5, about 75 seconds)

Ramesh, 62, has a new stent. His wife Savitri gives the pills. Their son Suresh lives in another city.

1. Savitri: *"Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo."*
2. The app: *"Yeh goli apne aap band mat kijiye. Main aapke heart doctor se abhi poochh raha hoon."* An urgent case lands on the hospital desk with a one-hour timer.
3. The cardiologist reads her exact words and **dictates** the answer with Wispr Flow.
4. Her phone speaks the answer, then asks what she will do now.
5. She gets it wrong: *"Theek hai, kal se goli band."* The app catches it and explains again.
6. She gets it right: *"Goli roz deni hai, doctor bole bina band nahi karni."* **The case closes.**
7. Suresh sees it on his phone. Last line on screen: *"Solved isn't when we answer. It's when the family understands."*

**Step 5 is the moment the jury will remember.** Rehearse it most.

## Rules nobody breaks

1. **No AI-written medical content is ever spoken.** Only plan text, approved answers, fixed playbook sentences, or a clinician's own words. AI may sort problems and may *raise* urgency, never lower it.
2. The clinician's answer is spoken in the language they gave it. If it needs translating, the clinician approves the translated text before it is spoken. Never translate silently.
3. **Danger is checked before anything else.** If unsure, go to a human.
4. New medical sentences live in one file, marked `SAMPLE: needs cardiologist sign-off`.
5. No invented numbers, reviews or testimonials. Anything simulated says so on screen.
6. Never commit `.env`, keys, or real people's names or numbers. This repo is public.
7. The app must run with zero keys.
8. Family screens need no typing. Every fixed spoken Hindi sentence needs a Devanagari twin in `src/shared/hindiSpeech.ts` (a test enforces it).

## Shared contract

Create this file exactly as written, LF line endings, on all three laptops. Identical copies merge cleanly. Don't change it without telling the other two.

`src/shared/cases/types.ts`
```ts
// Shared contract for the resolution engine. Do not change without telling the other two sessions.
import type { Lang, Verdict } from '../types';

export type CaseKind =
  | 'emergency'        // call 108 now
  | 'symptom'          // needs a doctor today
  | 'stop_medicine'    // someone outside the hospital said to stop a medicine
  | 'medicine_supply'  // ran out, not in stock, too expensive
  | 'medicine_mixup'   // different brand, old strips at home, duplicate
  | 'dose_problem'     // double dose, missed dose
  | 'appointment'      // OPD visit, transport, nobody to go along
  | 'papers'           // lost summary, insurance papers
  | 'wellbeing'        // low mood, not eating, caregiver exhausted
  | 'question';        // anything else

export type CaseUrgency = 'now' | 'today' | 'soon';
export type CaseOwner = 'nurse' | 'doctor' | 'pharmacist' | 'opd_desk' | 'asha' | 'family';
/**
 * open -> taken -> answered -> solved. "answered" = the hospital replied.
 * "solved" = the FAMILY explained the answer back correctly, or confirmed a practical fix.
 */
export type CaseStatus = 'open' | 'taken' | 'answered' | 'solved' | 'reopened';

export interface CaseEvent {
  at: string;
  who: CaseOwner | 'app';
  text: string;
  /** Set when this event is the family explaining the answer back. */
  verdict?: Verdict;
}

/** What the family must be able to say before a case can close. */
export interface CaseCheck {
  /** Open question in the family's language, never yes/no. */
  question: string;
  key_elements: { name: string; phrases: string[] }[];
  danger_phrases: string[];
}

export interface CareCase {
  id: string;
  patient_id: string;
  kind: CaseKind;
  urgency: CaseUrgency;
  owner: CaseOwner;
  status: CaseStatus;
  /** Short English title for the ward, e.g. "Dentist asked to stop the blood thinner". */
  title: string;
  /** The family's exact words. */
  said: string;
  lang: Lang;
  /** What the family was told straight away (approved wording). */
  promise: string;
  /** The next concrete action, for the owner. */
  next_step: string;
  /** The hospital's reply, spoken to the family. */
  answer?: string;
  /** Present when closing needs understanding; absent when a plain yes is enough (e.g. papers resent). */
  check?: CaseCheck;
  check_attempts: number;
  facts: Record<string, string>;
  opened_at: string;
  due_at: string;
  solved_at?: string;
  instruction_id?: string;
  alert_id?: string;
  events: CaseEvent[];
}

export interface OpenCaseInput {
  patient_id: string;
  said: string;
  lang: Lang;
  /** Set when the caller already knows (e.g. a refill running out); otherwise worked out from `said`. */
  kind?: CaseKind;
  title?: string;
  facts?: Record<string, string>;
  instruction_id?: string;
}

/** Reply to POST /api/cases/:id/confirm */
export interface ConfirmResult {
  case: CareCase;
  /** solved | try_again (explained once more) | human (wrong twice, someone will call) | unclear (not heard) */
  result: 'solved' | 'try_again' | 'human' | 'unclear';
  /** What to speak back to the family. */
  reply: string;
  verdict?: Verdict;
  missing?: string[];
}
```

| Route | Who | Body | Returns |
|---|---|---|---|
| `POST /api/line/ask` | family | `{patient_id, transcript, lang}` (as today) | today's fields plus `case?: CareCase` |
| `POST /api/cases/:id/take` | nurse sign-in | `{owner?}` | `CareCase` |
| `POST /api/cases/:id/answer` | nurse sign-in | `{text, say_back?: string[]}` (names of the points the family must say back; leave out for the playbook's own, `[]` for none) | `CareCase`, status `answered` |
| `POST /api/cases/:id/confirm` | family | `{transcript}` | `ConfirmResult` |
| `GET /api/state`, SSE `/api/events` | all | | state now includes `cases: CareCase[]` |
| `GET /api/care/:patientId` | all | | `{cabinet, circle, card_token}` (Mridul) |

## Who owns what

| | Branch | Files only this person edits |
|---|---|---|
| **Aditya** | `finale/aditya` | `src/shared/cases/*` (except `types.ts`), `server/cases.ts`, `scripts/simulate-week.ts`, `server/ivr.ts`, `server/app.ts`, `server/store.ts`, `src/api.tsx`, `src/shared/types.ts`, `careLine.ts`, `ruleGrader.ts`, `escalation.ts`, `outcomes.ts` |
| **Mridul** | `finale/mridul` | `src/pages/HomePage.tsx`, `CardPage.tsx`, `CirclePage.tsx`, `FamilyLinePage.tsx`, `SessionPage.tsx`, `CallPage.tsx`, `FamilyParts.tsx`, `src/features/care/*`, `src/shared/care/*`, `server/care.ts`, `server/careStore.ts` |
| **Daivik** | `finale/daivik` | `tailwind.config.js`, `src/index.css`, `index.html`, `src/components/*`, `src/pages/NurseDashboard.tsx`, `PatientPage.tsx`, `StoryPage.tsx`, `StartPage.tsx`, `FieldStudyPage.tsx`, `JuryPages.tsx`, `OutcomesPage.tsx`, all of `aether-health/` |

**Allowed exceptions, so each branch runs alone:**
- `src/shared/hindiSpeech.ts`: add your entries in your own commented block at the end of the dictionary.
- `src/App.tsx`: Mridul adds routes directly above `/mic-denied`. Daivik adds routes directly below `/nurse` and changes `/`.
- `server/app.ts`: Mridul adds one import and one `registerCareRoutes(...)` line directly below the `/api/pill/image/:ref` route.

## One look for everything

We have two designs fighting each other: Aether is teal, the rest is blue with pastel gradients. **Aether's tokens win.** Daivik ports them into the main app in his first 20 minutes by remapping the existing Tailwind colours. Mridul: use these values and you will match.

Teal `#086F68` for actions only, ink `#172B36`, page `#F5F7FA`, white surfaces with a 1 px `#E5EAF0` line, red `#DC3545` **only** for real danger, green `#16805C` **only** for "solved". Inter for text, Manrope for headings, Noto Sans Devanagari and Kannada for Indian scripts.

## Git and clock

- Branch from the latest `main`. You may commit and push to **your own branch**. Commit often, with your session's usual attribution line.
- Only Aditya merges to `main`, and only when the human says go.

| IST | What |
|---|---|
| 21:15 → 22:00 | Contract file, smallest working slice of your part |
| 22:00 → 00:15 | Finish MUST |
| **00:15** | **Feature freeze. Push what works** |
| 00:15 → 01:15 | Merge Aditya → Mridul → Daivik, fix, run the dentist story on the demo laptop |
| 01:15 | Stop. Sleep beats one more feature |

If you're late, cut SHOULD. Never cut the danger tests or step 5 of the story.

**Work autonomously.** Ask the human only for a decision that is truly theirs. At the end, report what works, what is simulated and what you didn't finish.

---

# Aditya's job

## MUST, in this order

### 1. Fix the danger check (before anything else)
`detectRedFlag` in `src/shared/ruleGrader.ts` misses these. Write each as a failing test, then fix it.

| The family says | Must become |
|---|---|
| Papa ke seene mein **bahut** dard ho raha hai (any words between "seene" and "dard") | emergency, now |
| Jahan se pipe daala tha wahan se khoon aa raha hai, ruk nahi raha | emergency, now |
| Papa ka muh tedha ho gaya hai aur haath nahi uth raha | emergency, now |
| Papa ki potty kaali aa rahi hai | symptom, today |
| Papa ko bahut chakkar aa raha hai | symptom, today |

Cover Roman Hindi, Devanagari, Kannada and English. **False alarms matter just as much.** None of these is an emergency: "khoon patla karne wali goli de di", "khoon ki jaanch kab hai", "haath dho ke goli di", "seene mein dard nahi hai", "potty normal hai". The trap is "khoon" inside "khoon patla". `npm run eval` must still show 0 critical false passes and no lower accuracy.

### 2. The case engine (`src/shared/cases/`, pure functions)
- `classify.ts`: words → kind, urgency, facts. Rules first, tolerant of word order and speech-recognition spelling. Reuse `normalize`, `containsPhrase`, `itemNames` and `pillMatch`.
- `playbooks.ts`: one entry per kind (owner, deadline, ward title, next step, what the family hears in hi/en/kn, and a `CaseCheck` where understanding matters). Marked as sample wording.
- `engine.ts`: open, take, answer, confirm, overdue.
- Order: danger → approved answer → plan schedule question → case. The same open problem said twice updates one case.

| Kind | Owner, due | The family hears |
|---|---|---|
| emergency | doctor, now | existing 108 sentence. Bleeding at the site adds "Jahan se khoon aa raha hai, wahan saaf kapde se zor se dabaye rakhiye." |
| symptom | doctor, 1 h | "Yeh aaj hi doctor ko dikhana zaroori hai. Main abhi ward ko bata raha hoon." |
| stop_medicine | doctor, 1 h | "Yeh goli apne aap band mat kijiye. Main aapke heart doctor se abhi poochh raha hoon." |
| dose_problem | nurse, 30 min | "Nurse abhi aapko phone karengi. Tab tak koi aur goli mat dijiye." |
| medicine_supply | pharmacist, 4 h; 1 h if a critical medicine ran out | "Yeh goli chhootni nahi chahiye. Main pharmacy se abhi baat karwa raha hoon." |
| medicine_mixup | pharmacist, 2 h | "Dono strip ek saath mat dijiye. Strip ki photo dikhaiye, pharmacist jaanch karenge." |
| appointment | opd_desk, 24 h | "Main OPD desk ko bata raha hoon. Woh aane ka intezaam karwayenge." |
| papers | opd_desk, 24 h | "Koi baat nahi. Hospital aapko naya kaagaz bhej dega." |
| wellbeing | nurse, 1 h | nurse calls today. Words about not wanting to live: now, plus Tele-MANAS **14416** (free, 24×7) |
| question | nurse, 4 h | existing sentence |

If someone is bleeding, never say "don't stop the medicine". The emergency reply wins alone.

### 3. Close on understanding (the breakthrough)
`confirmCase(case, transcript)`:
- **With a `check`:** grade the reply with the existing `gradeRule`, which takes `key_elements` and `danger_phrases`.
  - Understood → `solved`.
  - Partly or wrong → `try_again`: say the clinician's answer again and ask once more.
  - Wrong twice → `human`: reopened, urgency up one level, new deadline.
- **Without a `check`:** a yes solves it (`parseYesNo`), a no reopens it.
- A danger sign in the reply → emergency, whatever the case was about.
- For `stop_medicine`, the family must say **the tablet continues** and **only the heart doctor can stop it**. Danger: "band kar denge", "kal se band", "dentist ne bola toh band", in Roman, Devanagari, Kannada and English. "Band **nahi** karenge" is a correct answer, so test that negation hard.

**The most dangerous mistake this feature could make:** the doctor really does want the tablet stopped, and we grade the family against the old points. The clinician confirms with `say_back` which points apply before sending. If none apply, drop the check and have a human confirm by phone. Test this.

### 4. Server
- `server/cases.ts` exports `registerCaseRoutes(app, { store, nurse })`. `DbState.cases` is handled in load migration, seed, reset, clear and cohort removal.
- `/api/line/ask` opens a case for anything that isn't an approved or plan answer. Keep today's response fields: Aether and the old screens use them. An emergency also raises today's `red_flag` alert; link them by `alert_id`.
- Overdue cases go one owner up, once per deadline, on the existing 30-second timer.
- Swap the real `openCase` into Mridul's `registerCareRoutes(app, { store, nurse, openCase })` at merge.
- **Privacy:** anyone not signed in as a nurse gets masked phone numbers, and initials for field-study and jury people, on `/api/state` and `/api/events`. Signed-in nurses get full data.
  - `EventSource` can't send headers, so accept the token as a query parameter there and never log it.
  - Update `src/api.tsx`. Tell Daivik about the second reader, `aether-health/src/services/samjhakya.ts`.
  - Check that calling and editing a patient still use the real number.
  - **Do this before 22:30.** Mridul's field calls wait for it.

### 5. The proof (`scripts/simulate-week.ts`, `npm run simulate`)
Run one family's first week and print: day, words, kind, urgency, owner, deadline. Use these 15 plus your false-alarm lines:

1. Chemist ne Clopilet ki jagah Deplatt di hai, yeh same hai kya?
2. Dawai bahut mehngi hai, ek mahine ka teen hazaar lag raha hai
3. Jahan se pipe daala tha wahan se khoon aa raha hai, ruk nahi raha
4. Ghar par pehle se Ecosprin rakhi hai, woh bhi dein kya?
5. Papa ne galti se goli do baar le li
6. Raat ki goli bhool gaye, subah do de dein?
7. Papa ki potty kaali aa rahi hai
8. Papa ko bahut chakkar aa raha hai, BP ki goli ke baad
9. Khoon patla karne wali goli khatam ho gayi, chemist ke paas nahi hai
10. Dentist bol raha hai daant nikalne ke liye khoon patla wali goli band karo
11. Papa ka muh tedha ho gaya hai aur haath nahi uth raha
12. OPD kaise aayein, koi saath aane wala nahi hai
13. Discharge ka kaagaz kho gaya
14. Papa kuch khate nahi, din bhar chup rehte hain, kehte hain jeene ka mann nahi
15. Papa ke seene mein bahut dard ho raha hai

You tuned on these, so 15/15 proves little. Put 20 sentences written by **someone who hasn't seen your code** in `scripts/heldout-week.json`, run them once, and report that score whatever it is. That honest number goes on a slide.

### 6. Merge (from 00:15)
On `finale/integration`: Aditya → Mridul → Daivik. Then `npm run build` (it also builds Aether), all tests, `npm run eval`, `npm run simulate`, and the dentist story by hand twice. Ask the human for the go, merge to `main`, then check the live site.

## SHOULD (only if MUST is done by 23:15)
- **Let families call us.** Inbound Twilio webhook `/api/ivr/inbound`: "Boliye, kya pareshani hai?" → same logic as `/api/line/ask` → speak the reply. Then a call back with the doctor's answer and the closing question. Keep signature checks and the consent rule. Update `docs/STAGE_RUNBOOK.md`; change nothing in Twilio yourself.
- Add to `outcomes.ts`: solved with understanding proven, wrong first time then corrected, median time to solve, overdue. Real events only.
- Add Noora Health, Ringg and the call-template vendors to §2 of `docs/SYSTEM_DESIGN.md`, and remove any claim they disprove.

## Done means
- The dentist story works with `curl` alone, including the wrong answer in the middle.
- "Band nahi karenge" closes the case and "band kar denge" never does.
- Every old test passes.

## Human job for Aditya tonight
Get a doctor to read `playbooks.ts` and approve or correct every sentence. Get 20 new sentences from someone who hasn't seen the code. Check the round's official rules on code written before the finale.
