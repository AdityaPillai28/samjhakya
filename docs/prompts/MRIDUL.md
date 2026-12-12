# Mridul: the family's side

You are a senior product engineer who has built health and payment apps for Indian families. A frightened 58-year-old woman who reads little must be able to use this alone. Make it as familiar as WhatsApp and as calm as a good nurse.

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

# Mridul's job

## MUST, in this order

### 1. Savitri's phone: `/home/:id` (`src/pages/HomePage.tsx`)
This is half of the stage story. Design it at 390 px wide first.

**Opening screen:** one question, **"Kya pareshani hai?"**, and one large button to speak. Nothing to read before acting.

**After she speaks:**
- her own words, in large text;
- who has it and by when, in one line: "Heart doctor · 1 ghante mein";
- the voice says the same.

**While she waits:** a four-step track that reads like a parcel delivery, because everyone knows that pattern: *bheja gaya → doctor dekh rahe hain → jawab aa gaya → samajh aa gaya*.

**When the answer comes (the moment that wins):**
- Play the doctor's answer and show who answered.
- Ask the check question, "Toh ab aap kya karenge?", and listen.
- **Wrong:** gentle, never a red cross. "Ek baar phir suniye." Show exactly which point was missed, play the answer again, ask again.
- **Right:** the screen settles into a calm green "Suljh gaya", with her own correct words kept on it.
- **Wrong twice:** "Nurse abhi aapko phone karengi."

**Emergency:** takes over everything. A real `tel:108` button and one instruction. Nothing else on screen.

**Below, quiet and secondary:** today's medicines, what runs out soon, the doctor card.

- Until Aditya merges, use the real endpoints if they respond, else a typed stand-in kept in one file. **Delete the stand-in at merge. Nothing on stage may be faked.**
- Reuse the existing speech code (`src/speech/*`, the provider setup in `FamilyLinePage.tsx`).
- Keep a hidden presenter control that plays a scripted sentence if the hall is too loud, labelled "simulated".
- Text at least 18 px, targets at least 56 px, readable in sunlight and at 200% text size. Colour is never the only signal. Check that Devanagari and Kannada don't clip or wrap badly.

### 2. The doctor card: `/card/:token` (`src/pages/CardPage.tsx`)
A dentist has no idea this man got a stent last week. One QR code, on the fridge or the phone, tells him.

- Opens with no login from an unguessable token (128 bits or more). A nurse can switch it off and issue a new one.
- Fast, readable at arm's length, and prints well in black and white.
- Shows: name, age, what happened and when, blood thinners and strength, "**Do not stop without the treating cardiologist**", allergies (or "not recorded"; never guess), the hospital contact. No family phone number, no full record.
- The patient record has no stent date or allergy field: keep those card facts in `careStore.ts`, entered by a nurse. Seed fictional ones for Ramesh only.
- **The two-way part:** one button for the outside doctor, "I need to change or stop a medicine". Two taps: which medicine, and why. It opens a `stop_medicine` case with `facts.source = "outside doctor"`, and he sees "Sent to the treating team. Please wait for their reply." Bleeding as the reason shows the emergency text instead.
- Limit how often the button can be used.

### 3. The medicine cabinet (`src/shared/care/cabinet.ts`, `src/features/care/`)
Families have new strips, old ones in a drawer, and a different brand from the chemist.

- Add a strip by photo. Reuse `readStrip` (`server/pillVision.ts`), `matchStrip` (`src/shared/pillMatch.ts`) and `src/pill/capture.ts`. The existing `/api/pill/check` compares with only one known medicine, so add `POST /api/pill/cabinet`. Keep the `/api/pill` prefix: other paths reject photo-sized uploads.
- Code decides, never a model: `on_plan` ("Deplatt is the same medicine as your Clopilet: clopidogrel 75 mg"), `duplicate`, `wrong_strength`, `not_on_plan`, `missing`, `unreadable`.
- **Duplicates are the dangerous one.** Ecosprin-AV holds aspirin *and* atorvastatin, so next to a strip of Atorva the family may give atorvastatin twice.
- Anything except `on_plan` goes to the pharmacist. The app never says "stop" or "throw away".
- Runs-out date = tablets left ÷ doses a day (`doseSchedule`). Three days before, open a `medicine_supply` case by itself, once.
- Test: Clopilet vs Deplatt, Ecosprin + Ecosprin-AV + Atorva, metoprolol 25 vs 50 mg, twice-a-day maths, an unreadable photo.

### 4. Server (`server/care.ts`, `server/careStore.ts`)
Keep your data in your own JSON file in `DATA_DIR`. Export `registerCareRoutes(app, { store, nurse, openCase })` and use a stand-in `openCase` until Aditya merges. Give `card_token` only to signed-in nurses and the family's own page. Ignore records whose patient no longer exists.

## SHOULD (only if MUST is done by 23:15)

### 5. Suresh's view: `/circle/:id` (`src/pages/CirclePage.tsx`)
The person who gives the pills is often not the one who decides or pays. Seed Ramesh's family: Savitri (gives the medicines), Suresh (another city, decides and pays), a neighbour (can go along to the OPD). Fictional, no numbers.
- One screen, in plain words: what was solved today, what's still open, and **one thing he can do**: "Order clopidogrel: 4 days left."
- A "Send on WhatsApp" button opens `https://wa.me/?text=` with a short message and **no medical details** in it. Nothing is sent automatically.
- If this isn't built, story step 7 happens on the desk instead. Tell Daivik by 23:30.

### 6. The rest of the family screens
Bring `SessionPage`, `CallPage` and `FamilyLinePage` into the same look: the new colours, larger text, less on each screen. Don't change how they behave.

## Skip tonight
Ordering, payments, insurance claims, live pharmacy stock, price comparison.

## Done means
- A person who has never seen the app gets through the dentist story on `/home/ramesh` without help. **Try it on a real parent or relative tonight** and write down where they hesitated.
- The QR opens on a phone that has never seen the app, and two taps make a case.
- New logic has tests, and every old test passes.

## Human job for Mridul tonight
Run the field study: 8–12 relatives through `/field`, **initials only**. Wait for Aditya's privacy fix before entering any phone number. Label every answer before looking at the app's grade. Those real numbers are worth more than any feature here.
