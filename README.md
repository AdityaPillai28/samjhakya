<div align="center">

<img src="docs/logo.svg" width="72" alt="SamjhaKya logo" />

# SamjhaKya

### *"Samjha kya?"* — did you understand?

**Voice teach-back for cardiac discharge.** Before a heart patient goes home, the family member who will give the medicines explains the plan back **out loud** in Hindi, Kannada, English or a mix. SamjhaKya checks every answer against the doctor's plan, re-explains by voice, and alerts the nurse when a critical instruction still isn't understood.

![React](https://img.shields.io/badge/React_18-0B5CC9?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-0B5CC9?style=flat-square&logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-0E1B2E?style=flat-square&logo=express&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-0E1B2E?style=flat-square&logo=threedotjs&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-0B5CC9?style=flat-square&logo=docker&logoColor=white)
![Tests](https://img.shields.io/badge/tests-108_passing-067647?style=flat-square)
![Critical false passes](https://img.shields.io/badge/critical_false_passes-0-067647?style=flat-square)

[Quick start](#-quick-start) · [Demo](#-demo-no-microphone-needed) · [How it works](#-how-it-works) · [Safety rules](#-safety-rules) · [Grader evaluation](#-grader-evaluation) · [Docs](#-docs)

<br />

<img src="docs/screenshots/worklist.png" width="900" alt="Nurse discharge worklist" />

</div>

<br />

> Built for the Scaler × Wispr Flow hackathon (Round 1). **Voice is the product:** the family screens never offer typing, tap-to-answer, yes/no or multiple choice.

## 🩺 The problem

- After a heart attack, the person who actually manages the pills at home is usually a **family caregiver**. They get a rushed, English, paper discharge summary.
- Misunderstandings are silent and dangerous. *"Give the blood thinner until the chest pain stops"* means stopping clopidogrel after a stent, a classic cause of a second heart attack.
- Nurses have no time to run a proper teach-back for every family, in every language, and no record of who understood what.

## ✨ What it does

<table>
<tr>
<td width="50%" valign="top">

**For the family**
- A full-screen voice session in their language, with one control: a 3D voice orb that reacts as it listens, thinks and speaks.
- Wrong or partial answers get a simple re-explanation, then a differently worded question, or a follow-up that asks only about the missing piece.
- A day-3 phone check that stops at once and says *"call 108"* if a red-flag symptom is mentioned.
- **A family voice line (`/line/:id`) for the 30 days at home:** ask anything by voice. Answers come only from clinician-approved content; anything new goes to the nurse, whose answer is then spoken to every family who asks the same thing.
- **Dose-time reminder calls:** "Has the Aspirin been given? Say yes or no." Answers in Hindi, Kannada or English are logged.

</td>
<td width="50%" valign="top">

**For the nurse**
- A live ward worklist, with alerts pinned to the top and a chime and toast within about 2 seconds.
- A patient chart with the discharge plan, the exact words of every answer, and what was missing.
- Agree / Override review of every grade, plus a CSV audit export.
- Custom plans, EHR import (HL7 FHIR R4, JSON, CSV, text) and an optional real IVR call.
- **A call-back queue with an escalation ladder:** a home emergency goes to the family (108), the ward, the on-call doctor and the patient's ASHA worker, and auto-calls the doctor if no nurse acknowledges it in 10 minutes. Missed critical medicines and unanswered questions become call-backs.
- **Medicine adherence** per dose from the reminder calls, and a predicted-memory view that decides what each follow-up call re-checks.
- **Live readmission risk** per family (LACE index + what the voice system hears), a **30-day care-journey timeline**, an **Outcomes** page for hospital leadership, and **voice consent** (DPDP Act 2023) before any automated call.

</td>
</tr>
</table>

<div align="center">
<img src="docs/screenshots/family-session.png" width="58%" alt="Family voice session with the voice orb" />
&nbsp;
<img src="docs/screenshots/day3-call-mobile.png" width="22%" alt="Day-3 follow-up call on a phone" />
</div>

## 🚀 Quick start

```bash
git clone https://github.com/AdityaPillai28/samjhakya.git && cd samjhakya && docker compose up --build
```

Open **http://localhost:3000 in Chrome** to reach the nurse worklist, and **http://localhost:3000/hospital/** for the hospital dashboard (Aether Health) that shows the same teach-back results across the hospital.

> [!TIP]
> **No API keys needed.** The deterministic rule grader always works. To add the AI grader, copy `.env.example` to `.env`, set `LLM_API_KEY`, and run `docker compose up --build` again. The header shows *Rule grader* or *AI + rule grader*.

<details>
<summary><b>Getting a free AI key (optional)</b></summary>

<br />

- **Groq** (default in `.env.example`): create a key at <https://console.groq.com/keys>. Keep `LLM_BASE_URL=https://api.groq.com/openai/v1` and `LLM_MODEL=llama-3.3-70b-versatile`.
- **Gemini**: get a key from <https://aistudio.google.com/apikey>. Set `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/` and `LLM_MODEL` to a current Flash model ID from AI Studio.

Any OpenAI-compatible `/chat/completions` endpoint works. On start, the server calls `GET {LLM_BASE_URL}/models` once and logs a warning if `LLM_MODEL` isn't listed.

</details>

<details>
<summary><b>Local development (without Docker)</b></summary>

<br />

```bash
npm run setup      # installs both apps: SamjhaKya and the hospital dashboard in aether-health/
npm run dev        # Express API on :3000 + SamjhaKya on :5173 + hospital dashboard on :5180 (both proxied)
npm test           # Vitest: rule grader, AI-reply parsing, session engine, demo scenarios, grader eval gate
npm run eval       # grader report on the gold set (tuning + held-out), with every failure explained
npm run eval:ai    # same, live against the AI grader (needs LLM_API_KEY)
npm run simulate   # one family's first week at home through the real engine: kind, urgency, owner, deadline
npm run ivr:check  # is a real phone call ready? Twilio account, caller number, public URL (places no call)
npm run typecheck  # both apps
npm run build && npm start   # production build on :3000; hospital dashboard at /hospital/
```

</details>

<details>
<summary><b>Free-tier cloud deployment (HTTPS out of the box, needed for the Chrome mic)</b></summary>

<br />

These free tiers provide automatic HTTPS, which Chrome needs for microphone access, and need **no API keys** to start.

- **Render** (free Web Service via [render.yaml](render.yaml)):
  - Connect the GitHub repo as a Blueprint, or as a Web Service with build `npm ci --include=dev && npm run build` (the build installs the hospital dashboard's packages itself), start `npm start`, health check `/api/health`.
  - It uses `DATA_DIR=/tmp/samjhakya-data`. When the free tier sleeps or redeploys, the store re-seeds the 8 sample patients.
- **Koyeb / Railway / Fly.io / Hugging Face Spaces** (Docker):
  - Deploy straight from the `Dockerfile`. The server binds `0.0.0.0:$PORT`, and the Docker `HEALTHCHECK` probes `http://127.0.0.1:${PORT:-3000}/api/health`.
  - Optionally add `LLM_API_KEY`, `SARVAM_API_KEY` or `TWILIO_*` in the host's environment variables.

</details>

## 🎬 Demo (no microphone needed)

The family screens hide a **Nurse** button (PIN `1234`, set with `NURSE_PIN`). Its menu has **Demo scenario A / B / C**. Scripted answers go through the *same* engine, with the same grading, speech and alerts, and appear as the live transcript under a "Demo" label. It is not a typing box, and families never see it.

| | Scenario | What happens |
|:-:|---|---|
| **A** | ✅ Correction | Ramesh's son says *"Jab tak chest pain hai, tab tak"*, which is graded **wrong** (danger phrase). The app re-explains by voice. He then says *"Roz nashte ke baad, ek saal, doctor bole tabhi band"*: **understood after 1 retry**. He answers the rest of the plan, hears a spoken summary, and the patient goes **All clear**. |
| **B** | 🚨 Escalation | Three wrong answers on the blood thinner. A red **Alert**, chime and toast appear on the nurse worklist within about 2 s (via SSE). |
| **C** | 🏠 Day-3 red flag | On the day-3 call, *"Papa ki saans phool rahi hai"* stops the call. The app says *"Abhi 108 par call kijiye"*, shows a full-screen red 108 card, and alerts the nurse. |

**To run it:**
1. Open `/nurse` in one tab, or on a phone.
2. Open **Ramesh Kumar** and click **Start family check**.
3. Tap **Nurse** (top right), enter PIN `1234`, and pick a scenario.

Watch the worklist tab update live. **Reset** on the worklist restores the sample data.

**With a real mic:** click **Start family check**, tap the orb, and answer each question out loud. The app listens until about 2 s of silence; tap the orb to finish early. **Phir se suniye** replays the question.

<div align="center">
<img src="docs/screenshots/patient-chart.png" width="49%" alt="Patient chart with an open alert" />
<img src="docs/screenshots/report.png" width="49%" alt="Teach-back report with attempt timeline" />
<br />
<sub><b>Left:</b> patient chart with an open alert. <b>Right:</b> teach-back report, every attempt with the caregiver's exact words and what was missing.</sub>
</div>

## 🧭 Screens

| Route | What it is |
|---|---|
| `/nurse` | **Discharge worklist.** Summary tiles, then a patient table with alerts first. Status uses colour and a word (Alert · In progress · Not started · All clear). Updates live via Server-Sent Events, with a chime and toast on new alerts. Search, **Add patient**, **Import EHR**, ward audit CSV. |
| `/patient/:id` | **Patient chart.** Banner with caregiver, phone, language, discharge date and MRN; open alerts with *Mark resolved*. **Discharge plan** tab: critical items first, spoken re-explanation, questions and grading keys, and add / edit / reorder / delete. **Teach-back report** tab: verdict per instruction, timeline of attempts, nurse review, alert log, questions asked outside the plan. |
| `/session/:id` | **Family mode.** Full screen, large question, the voice orb (idle · listening · thinking · speaking · error), a progress bar, the live transcript. No navigation; exit only with the PIN. |
| `/call/:id` | **Simulated day-3 phone call.** Caller, timer, answer / hang up; the same engine with home questions. |
| `/field` | **Field study.** Add real participants, run the check in person or by phone, label each answer blind (the app's grade is revealed after you choose), and read off agreement, Cohen's κ and dangerous misunderstandings caught. **Show as slide** for a projector. |
| `/jury`, `/j` | **Jury mode.** A QR code on the projector; each judge's phone opens `/j`, picks a language and explains the blood thinner back. The board fills live. Closes itself after 45 minutes; jury sessions stay out of the worklist. |
| `/mic-denied`, `/unsupported` | How to allow the mic in Chrome, or switch to Chrome. |
| `/hospital/` | **Aether Health, the hospital dashboard** (see below). |

## 🏥 Hospital dashboard (Aether Health)

`aether-health/` is a hospital operations dashboard (patients, beds, appointments, ICU, emergency, monitoring, analytics) with fictional data. It is wired to SamjhaKya so discharge teach-back is part of the hospital's own workflow:

- **One server, one source of truth.** The dashboard is built into `dist/hospital` and served by the same Express server at `/hospital/`. It streams SamjhaKya's state over `/api/events` and imports SamjhaKya's own types and readmission-risk score from `src/shared/`, so both apps always agree.
- **Same patients.** The eight cardiac patients seeded in SamjhaKya are Cardiology inpatients in the dashboard. Patients enrolled from the dashboard are linked by their hospital ID, stored as the MRN.
- **Discharge readiness tab** on every patient: the family's answer to each instruction, what they missed, open alerts from home (acknowledge them here), live day-3 calls, and SamjhaKya's home-risk score with its reasons. Start a bedside check or a day-3 call from here, or **Enrol family** for a patient who isn't in SamjhaKya yet.
- **Handover summary** (on the Discharge readiness tab): the AI (the same `LLM_*` settings as the grader, e.g. Gemini) writes what the family still hasn't understood, what to do before discharge, and a short message for the family in their language. It runs on the server through `POST /api/patients/:id/handover`, so the key never reaches the browser, and names and phone numbers are not sent to the AI. Without an AI key the summary is written from fixed rules instead.
- **Discharge Follow-up page**: every enrolled family, danger signs and gaps first, plus stable cardiac patients who haven't been enrolled.
- **Discharging a patient** from the bed board or patient menu warns when the family hasn't understood the critical instructions.
- **Overview** and **AI Insights** show teach-back gaps next to the hospital's other risks.

Changing SamjhaKya data (enrolling, calls, acknowledging) needs the nurse PIN, as in SamjhaKya itself. If the SamjhaKya server is down the dashboard keeps working and says so on the teach-back panels.

## 🔧 How it works

```mermaid
flowchart LR
  subgraph Browser["Browser (Chrome) — React + Vite"]
    UI["Nurse worklist / Patient chart"]
    FM["Family session & day-3 call"]
    ENG["SessionEngine<br/>(pure TS state machine)"]
    SP["SpeechProvider<br/>Web Speech API (hi-IN / kn-IN / en-IN)<br/>or Demo autopilot"]
    FM --> ENG
    ENG <--> SP
  end
  subgraph Server["Single container — Express :3000"]
    API["/api/* JSON"]
    SSE["/api/events (SSE)"]
    G["Grader: rule (always) + AI (optional)<br/>final = stricter"]
    DB[("db.json<br/>named volume")]
    STATIC["dist/ + SPA fallback"]
  end
  LLM["OpenAI-compatible LLM<br/>(Groq / Gemini) — key server-side"]
  ENG -- "POST /api/grade" --> G
  G -. "timeout" .-> LLM
  ENG -- "attempts, alerts" --> API --> DB
  DB --> SSE --> UI
```

**Session flow** ([`src/shared/engine.ts`](src/shared/engine.ts)). Items are asked **critical first**, then by position.

```
ASK -> LISTEN -> GRADE -> understood: CONFIRM ("Bilkul sahi") -> NEXT
                       partly/wrong: REEXPLAIN (simple_text) -> ASK with a DIFFERENT wording (max 2 retries)
                       partly & the missing element has an approved follow-up question:
                           REEXPLAIN -> ask ONLY about that element -> grade previous + new answer together
                       critical & still wrong after 2 retries: ALERT -> NEXT
                       non-critical & still wrong after 2 retries: needs review -> NEXT
all done -> spoken SUMMARY (only simple_text) -> END
```

If Chrome reports low recognition confidence (below 0.5), and the answer is neither understood nor contains a danger phrase, the family hears *"Maaf kijiye, theek se sunai nahi diya. Phir se boliye"*. This happens once per item and doesn't use up an attempt.

## 🔒 Safety rules

These are enforced in code, not left to the AI.

| # | Rule |
|:-:|---|
| 1 | **The rule grader always runs.** All key elements present → understood; some → partly; none, any danger phrase, or no answer → wrong. |
| 2 | **The AI grader is optional and can only make a grade stricter.** The final verdict is the stricter of the two (wrong > partly > understood). A critical item is never marked understood on a guess. |
| 3 | **The app never generates medical content.** Every re-explanation and the final summary come only from the doctor-approved `simple_text`. |
| 4 | **The day-3 red-flag check runs before any grading.** An affirmed or uncertain symptom stops the call and says *call 108*. Clear denials (*"koi soojan nahi hai"*) continue normally. |
| 5 | **Escalation:** a critical item still not understood after 2 retries raises an alert on the nurse worklist. |
| 6 | **Grader disagreement is shown, not hidden.** It is flagged on the report, counted on the worklist, and exported in the audit CSV. |
| 7 | **Questions outside the plan** are logged for the nurse ("Yeh main nurse ko bata deta hoon"), then the item is asked again. |
| 8 | **API keys stay on the server.** The browser only calls `/api/grade`, `/api/speech/*` and `/api/ivr/*`. |

<details>
<summary><b>Full detail of the rule grader, AI grader and red-flag check</b></summary>

<br />

**Rule grader** ([`src/shared/ruleGrader.ts`](src/shared/ruleGrader.ts))
- **Vocabulary:** each instruction has `key_elements` and `danger_phrases` in Roman script, **Devanagari** (Chrome's `hi-IN` output) and **Kannada script** (`kn-IN` output), with numbers written both as digits and as words.
- **Normalisation:** NFC, lowercase, punctuation and danda stripped, native digits converted to ASCII, nukta and chandrabindu unified.
- **Spelling drift:** speech-recognition spellings are matched phonetically ([`src/shared/phonetic.ts`](src/shared/phonetic.ts)): *nashte / naste / nasthe*, *daktar / doctor*, Devanagari ↔ Roman. Short words never match loosely.
- **Negation:** a key element right next to a negator (*"nashte ke baad nahi"*, *"not after breakfast"*) does not count. Correct double negatives (*"jab tak doctor nahi bolte, band nahi karenge"*) do.
- **Self-stopping:** on critical items, planning to stop a medicine on one's own (*"khud band kar denge"*) is a danger phrase, unless the same clause forbids it.
- **Recognition alternatives:** Chrome's top 3 guesses are graded. A danger phrase in **any** of them makes the answer wrong; *understood* can come only from the top guess.

**AI grader** ([`server/aiGrader.ts`](server/aiGrader.ts))
- It judges **each key element** (correct / missing / contradicted) and must quote the transcript as evidence.
- The verdict is computed in code from those judgements. A "correct" claim whose quote is not in the transcript counts as missing.
- The prompt has four worked examples: code-mixed, noisy Devanagari, a self-stop danger, Kannada.
- Invalid JSON, or confidence below 0.7, counts as wrong.
- If there is no key, a network error, or a timeout (`LLM_TIMEOUT_MS`, default 3.5 s), the rule verdict is used alone, and this is logged.
- With `LLM_SAMPLES` above 1, each answer is graded several times. The strictest sample wins, and confidence becomes the agreement rate.

**Day-3 red-flag check**
- **Symptoms it looks for:** chest pain, saans/सांस, behosh/बेहोश, pasina/पसीना, soojan/सूजन, ಎದೆ ನೋವು and more.
- **Negation per clause:** clear denials such as *"Nahi, saans bilkul theek hai, koi soojan nahi hai"* or *"No chest pain, no swelling"* continue normally.
- **What escalates:** any affirmed, mixed or uncertain mention, or a lasting double negative (*"saans phoolna band nahi ho raha"*), stops the call at once.
- **Not used at the bedside:** an answer like "jab tak chest pain hai" is graded there, not escalated.

</details>

## 📊 Grader evaluation

[`src/shared/eval/`](src/shared/eval/) holds a labelled teach-back set: what a cardiac nurse would judge each answer to be.
- **Coverage:** Roman Hindi, Devanagari, Kannada, English and code-mixed speech.
- **Realistic noise:** speech-recognition noise is added without changing the meaning (fillers, no punctuation, *naste / daktar / sal / roj*-style spellings).
- **CI gate:** `npm test` fails if any critical instruction is passed when it shouldn't be, or if accuracy drops below the set minimum.

| Set | Cases | Accuracy | Cohen's κ | Critical false passes |
|---|:-:|:-:|:-:|:-:|
| Tuning (fixes were made against it) | 341 | 99.7% | 0.995 | **0** |
| **Held-out** (written after tuning, never tuned on) | 120 | **87.5%** | 0.805 | **0** |

The held-out number is the honest one. Its main gap: dangerous plans phrased in ways no keyword list anticipates (*"pankha chala denge, theek ho jayega"*) are graded *partly*. The family is asked again, but the danger isn't named. Catching those is the AI grader's job; measure it with `npm run eval:ai`.

> [!NOTE]
> Both sets were written by the developers, not collected on a ward. They guard against regressions; they are not clinical validation.

## 🔌 Optional integrations

Every integration is configured in `.env.example` and falls back cleanly when unset.

| Integration | Env vars | What it adds |
|---|---|---|
| **AI grader** | `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_MS`, `LLM_SAMPLES` | A second, stricter grader that judges each element with evidence |
| **Sarvam AI / Bhashini speech** | `SARVAM_API_KEY` or `BHASHINI_*` | Server-side speech-to-text and native Kannada text-to-speech. Records 16 kHz mono WAV and stops after 2 s of silence. Falls back to Web Speech automatically. |
| **Twilio phone calls (IVR)** | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `PUBLIC_BASE_URL` | Real day-3 phone calls via [`server/ivr.ts`](server/ivr.ts), with the same red-flag, out-of-plan and two-grader logic |

## 🧠 Design decisions

<details>
<summary><b>Choices made during the build (with no one to ask)</b></summary>

<br />

- **One container:** a multi-stage Dockerfile builds Vite, bundles the server with esbuild, and runs Express on `node:20-alpine`. Data lives in `/app/data/db.json` on a named volume. It is seeded on first boot and by Reset.
- **Live updates:** SSE sends the whole (small) state on every change. It's simple, and good enough for a ward.
- **Silent answers:** the first silent answer on an item gets a free "Phir se boliye" re-listen. After that, no answer counts as wrong.
- **Kannada without a TTS voice:** in Web Speech mode, if no Kannada voice is installed, questions are *spoken in Hindi* with an on-screen note. Recognition stays `kn-IN`, so Kannada answers are still graded. With Sarvam or Bhashini enabled, native Kannada TTS is used.
- **Plans:** sample patients use the post-MI template. Nurses can add patients, edit, reorder or delete instructions, or import discharge summaries (HL7 FHIR R4 Bundle, JSON, CSV or plain text).
- **Speech providers:** `SpeechProvider` is an interface. Web Speech, Sarvam AI and Bhashini share the same `SessionEngine` and UI.
- **Day-3 call content:** it re-checks the top discharge instruction and asks "Aaj kaunsi goliyan di?" and "Saans phoolna ya pairon mein soojan?".
- **Look:** clinical on purpose. White surfaces, hospital blue for actions, and red / amber / green reserved for clinical status. The voice orb is three.js, loaded only on the family screens.

</details>

## 🌐 Browser & microphone

> [!IMPORTANT]
> Use **Chrome on desktop or Android**. Firefox and Safari lack Indian-language speech recognition in Web Speech mode (they go to `/unsupported`).

- **The mic needs a secure context:** `http://localhost` or HTTPS.
  - Opening the app on a phone via a LAN IP over plain http (e.g. `http://192.168.1.5:3000`) blocks the mic.
  - For phone testing, use HTTPS (e.g. a tunnel) or Chrome's "insecure origins treated as secure" flag.
- **Internet is required:** Chrome's `hi-IN` / `kn-IN` recognition runs on Google's servers.
- **The most natural free Hindi voice is in Microsoft Edge** (Swara / Madhur Online). The app picks an Indian neural voice automatically and speaks Hindi from hand-checked Devanagari (`src/shared/hindiSpeech.ts`), not English-phonetic Roman text. With `SARVAM_API_KEY` set, Sarvam Bulbul v3 is used instead.

## ⚠️ Limitations

- Live external services (Groq / Gemini, Sarvam / Bhashini, Twilio) need credentials in `.env`. Without keys, they stay off.
- Automated grading is **not yet clinically validated in a hospital trial**. The report's nurse review and CSV audit export are there to support that evaluation.
- Single ward; no authentication beyond the nurse PIN.

## 🗂️ Project layout

```
server/            Express app, JSON store + SSE, AI grader, Sarvam/Bhashini speech proxy, Twilio IVR
src/shared/        types, rule grader (incl. red-flag negation), plan builder, EHR import, validation, engine, seed, tests
src/shared/eval/   labelled gold set, ASR-noise augmentation, metrics, CI gate
src/speech/        SpeechProvider interface, Web Speech, remote speech (Sarvam/Bhashini) + WAV encoder, demo autopilot
src/pages/         nurse worklist, patient chart, family session, day-3 call, info screens
src/components/    voice orb (three.js), nurse PIN menu, patient/plan/EHR modals, shared UI
aether-health/     hospital dashboard (React + Vite), served at /hospital/; src/services/samjhakya.ts connects it
```

## 📚 Docs

- **[Problem cases](docs/CASES_API.md):** how a family's problem is opened, answered, and closed only when they explain the answer back.
- **[The family's side](docs/FAMILY_SIDE.md):** Savitri's phone, the doctor card, the medicine cabinet, and how to run them on stage.
- **[System design](docs/SYSTEM_DESIGN.md):** the 30-day voice care loop, architecture (built vs target), safety invariants, risk model, scale and cost model, privacy, pilot design.

| Document | What's inside |
|---|---|
| [Implementation plan](docs/IMPLEMENTATION_PLAN.md) | The original build plan |
| [Progress log](docs/PROGRESS.md) | What was built, and how each part was verified |
| [Updates, 7 Dec 2026](docs/UPDATES_2026-12-07.md) | Grader upgrades (phases 1–3) and the clinical redesign (phase 4) |
| [Finale playbook](docs/FINALE_PLAYBOOK.md) | Judge questions and answers, evidence, business model, demo script |
| [Stage runbook](docs/STAGE_RUNBOOK.md) | The night before: real phone calls, field study, jury mode, fallbacks |

<br />

<div align="center">
<sub><b>Sample data for demonstration, not medical advice.</b></sub>
</div>
