# Daivik: the hospital's side and the stage

You are an elite product designer who codes. A Peak XV partner must understand this product in ten seconds and remember it next week. Your Aether dashboard is the best-looking thing we have. Now bring that quality to the screens that carry our idea.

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

# Daivik's job

## What is wrong with the SamjhaKya dashboard today
Seen at 1440 px tonight:

- **Four equal pastel tiles** take the best spot. "18 answers graded" is as loud as "1 family needs help".
- **No human voice anywhere.** We are a voice product, and the first view shows no family's words.
- The thing that matters, the call-back queue, is a small card that is mostly empty space.
- Two donuts and two wavy lines that don't help anyone decide anything.
- Pastel gradient background, tiny uppercase mono labels, pills inside cards inside cards. It looks like a template.
- The sidebar mixes daily work, demos and tools: nine links, and then every patient.
- The patient page is **3.7 screens long with 74 buttons and links**.
- It's blue and Aether is teal, so we look like two products.

## MUST, in this order

### 1. One look, in 20 minutes
Port Aether's tokens into `tailwind.config.js` and `src/index.css`. Remap the existing `med` and `brand` scales to teal, `ink` and `paper` to Aether's neutrals, and remove the background gradient. Every old screen changes at once without editing it. Push this early and tell Mridul. Check that the family "night" screens still read well.

### 2. Fix two things judges would catch in Aether
- "Need re-teaching: 6" also counts families who haven't started or are midway; only one has a real gap. Split it into needs re-teaching, in progress and not started, in both `pages/Discharge.tsx` and `TeachBackStrip`.
- The overview has no visible sign that its numbers are sample data. Add a clear, calm "Sample hospital data" label wherever data isn't live from SamjhaKya.

### 3. Rebuild the SamjhaKya dashboard (`/nurse`) as the desk
Replace the tiles with **one sentence** that is always true: *"1 family needs you now. 3 are waiting. 2 were solved today."* Each number filters the list.

```
+- 1 family needs you now · 3 waiting · 2 solved today ----------------+
+- THE LIST (about 40%) ---------+- THE OPEN CASE (about 60%) ---------+
| "Dentist bol raha hai…"        | "Dentist bol raha hai daant nikalne |
| Savitri for Ramesh · 52 min    |  ke liye khoon patla wali goli      |
| Doctor                         |  band karo."       <- very large    |
|                                | Savitri, wife · Hindi · day 5       |
| "Goli khatam ho gayi…"         |                                     |
| Pharmacist · 3 h 10            | What matters: stent 7 Dec ·         |
|                                | clopidogrel 75 · last dose today    |
| …                              |                                     |
|                                | [ Reply: dictate or type          ] |
| Solved today                   | They must be able to say back:      |
| ✓ "Goli roz deni hai…"         | ☑ keep giving it ☑ only we can stop |
+--------------------------------+-------------------------------------+
```

- **The family's words are the headline**, in the list and in the case. Titles and IDs are secondary.
- Sorted by time left. The countdown is text, not only colour.
- The reply is a plain, focused text box, so **Wispr Flow can dictate straight into it**. That is the sponsor's product doing real clinical work, so make it the centre of the screen. Keep the in-browser Dictate button as the backup. Don't claim an API integration we don't have.
- The "say back" ticks are sent as `say_back`. The clinician must look at them before sending: if the answer is "stop the tablet", the prefilled points are wrong and must be unticked. Make that impossible to miss.
- After sending, the case shows **"Answered. Waiting for the family to explain it back."** Then the family's attempts arrive live: the wrong one with what was missed, then the right one. **"Solved" looks different from "Answered"** and is the only green on the page.
- Patients stay one click away, as a simple searchable table. Keep Import EHR, Add patient and the live call card working.
- Sidebar: Desk, Patients, Outcomes, Hospital system ↗. Everything else goes under "Tools".

Until Aditya merges, read `state.cases` if it exists, else a typed stand-in kept in one file. **Delete it at merge.** Nothing on stage may be faked. If a fact isn't in the data, leave it out; don't invent it.

### 4. The stage: `/story` (`src/pages/StoryPage.tsx`)
Full screen at 1920×1080. Savitri's phone on the left, the doctor's desk on the right, and the case visibly moving between them.

- Runs the dentist story on the **real API** with real voice. Space goes forward, R resets only this story. If the server is down, it says so.
- Seven steps, one idea each, with captions readable from the back row.
- **Step 5, the wrong answer caught, gets the most time and the strongest design.** Show what she said next to what she was meant to say.
- Closing frame: *"Solved isn't when we answer. It's when the family understands."* and SamjhaKya. Nothing else.

### 5. The patient page, cut to one screen and a half
Order: who they are → open cases → "can they explain the plan?" per instruction → one timeline of everything that happened. The risk, memory-curve and call-schedule cards go behind one "Why we think so" fold. Don't delete any function; move it. One main action on the page.

### 6. The front door (`src/pages/StartPage.tsx`)
`/` opens on a PIN pad today. Replace it with one clear page: what we do in one sentence, then *I'm family*, *I'm the hospital*, *See the story*. No feature grid.

## How to make it great, not just tidy
- Spend **at most 30 minutes** looking first:
  - Linear and Front: who owns it, how long is left
  - the NHS design system and Medplum: trust
  - `elevenlabs/ui` and Wispr Flow: voice
  - PhonePe and WhatsApp: what India already knows how to tap
- Useful code: `shadcn-ui/ui`, `magicuidesign/magicui`, `motiondivision/motion`, all MIT. Check licences and copy single components only. Add no UI framework to the main app.
- Give the product **one memorable signature**: the family's sentence travelling through the system and coming back understood. Use it on the desk, in the story and on the front page. Decorate nothing else.
- Avoid gradients, glass, decorative orbs, emoji as icons, uppercase micro-labels, boxes inside boxes, and grids of equal tiles.
- Look at every screen at 390, 820, 1440 and 1920 px. Screenshot it, criticise it like a hostile design lead, fix it, and do that at least twice. Never call a screen done from reading code.
- Check the hard states: no cases, ten cases, a very long sentence, offline, reduced motion, keyboard only. Text contrast at least 4.5:1.

## SHOULD (only if MUST is done by 23:15)
- `/field`: the "Show as slide" view must look superb full screen, because it's our proof. `/jury`: empty and full states.
- `/outcomes`: lead with "solved with understanding proven" and "wrong first time, then corrected".
- Aether's Discharge page: show open cases, linking to the desk. Pass the sign-in token to live updates once Aditya adds it.

## Done means
- Someone who has never seen it looks at `/nurse` for ten seconds and can say who needs help and why. Test it on a real person and write down their words.
- `/story` runs twice in a row on the demo laptop, on real data.
- `npm run build`, typecheck and tests pass. Before and after screenshots are in `docs/screenshots/finale/`.

## Human job for Daivik tonight
Finish `docs/STAGE_RUNBOOK.md` part 1: a paid Twilio account, a number, India enabled, the tunnel, and `npm run ivr:check` all green. Call your own phone. Record the best take as the backup video.
