# SamjhaKya — Implementation plan

Build plan for the Scaler × Wispr Flow Round 1 submission (deadline: 30 Nov 2026, 11:59 pm IST).
Progress against this plan is tracked in [PROGRESS.md](PROGRESS.md).

## Goal

A voice-first discharge teach-back prototype. Before a heart-attack / heart-failure patient leaves hospital, the family caregiver explains the discharge plan back **out loud** (Hindi / Kannada / English / code-mixed). The app grades each answer against the doctor's plan, re-explains by voice when it is wrong, and raises a red alert on the nurse dashboard if a **critical** instruction is still wrong after 2 retries. A simulated day-3 call re-checks at home and escalates to 108 on danger symptoms.

**Product rule:** family screens never offer typing, tap-to-answer, yes/no or multiple choice. Voice is the product.

## Hard submission requirements

| # | Requirement | How it is met |
|---|---|---|
| 1 | Public GitHub repo, `docker-compose.yml` at root, one command from a fresh clone | `docker compose up --build` |
| 2 | App on port 3000, real app at `/` | Express serves the built React app; `/` redirects to `/nurse` |
| 3 | Starts with no keys and no `.env` | Rule grader always on; AI badge shows "key not set — using rule grader" |
| 4 | `.env.example`; no mandatory `env_file:` | Compose uses `environment:` with defaults (`${LLM_API_KEY:-}`) |
| 5 | Substantial original code, history shows the work | ~3,450 lines in `src/` + `server/`, committed per phase |
| 6 | `package-lock.json` committed | `npm ci` in Docker |

## Stack

- **Single container**, multi-stage `Dockerfile` on `node:20-alpine`: stage 1 builds Vite + bundles the server with esbuild; stage 2 runs Express.
- **Frontend:** React 18 + Vite + TypeScript + Tailwind + React Router; mobile/tablet first.
- **Server:** Express — static `dist/` with SPA fallback, JSON API, Server-Sent Events (`/api/events`), in-memory store persisted to `/app/data/db.json` on a named volume.
- **Speech:** `SpeechProvider` interface; Web Speech API implementation (`hi-IN`, `kn-IN`, `en-IN`, interim results, own 2 s silence timer, TTS at rate 0.9, best voice per language, Kannada → Hindi voice fallback), plus `RemoteSpeechProvider` + `/api/speech/*` proxy for **Sarvam AI** (`saaras:v3` STT + `bulbul:v3` TTS) and **Bhashini** (ULCA/Dhruva ASR + TTS) using 16 kHz PCM WAV capture and automatic fallback to Web Speech when keys are unset.
- **IVR day-3 calls (optional):** Twilio Programmable Voice TwiML webhook state machine (`server/ivr.ts`, `/api/ivr/*`) reusing the same red-flag, out-of-plan, and two-layer grading pipeline over live phone calls when `TWILIO_*` env vars are set, falling back to `/call/:id` simulation when unset.
- **Nurse-authored plans & EHR import:** Full CRUD for patients and per-patient instructions, optional LLM/rule auto-drafting of `simple_text`, questions, and grading keys (`POST /api/instructions/suggest`), and HL7 FHIR R4 Bundle / JSON / CSV / plain-text discharge summary import (`src/shared/ehrImport.ts`).
- **Clinical validation tooling:** Nurse concordance review (`Agree` / override verdict + clinical note) per attempt, critical false-pass tracking, CSV audit export, and multilingual benchmark tests (`src/shared/validation.ts`).
- **AI grader (optional):** server-side, generic OpenAI-compatible `/chat/completions` via plain `fetch`, temperature 0, 2.5 s timeout. Keys never reach the browser.
- **Tests:** Vitest.

## Architecture

```
Browser (Chrome)                                  Express :3000 (one container)
┌──────────────────────────────────────┐          ┌────────────────────────────────┐
│ Nurse dashboard / Patient report      │◀── SSE ──│ /api/events  (state on change)  │
│ Family session / Day-3 call           │          │ /api/grade   rule + AI, stricter│──▶ LLM (optional)
│   SessionEngine (pure TS)             │── POST ─▶│ /api/attempts, /alerts, ...     │
│   SpeechProvider (Web Speech | Demo)  │          │ db.json (named volume)          │
└──────────────────────────────────────┘          └────────────────────────────────┘
```

## Session engine (`src/shared/engine.ts`)

Pure TypeScript state machine, UI-agnostic, unit-tested with a fake I/O adapter.

```
ASK -> LISTEN -> GRADE -> understood: CONFIRM ("Bilkul sahi") -> NEXT
                       partly/wrong: REEXPLAIN (simple_text) -> ASK with a DIFFERENT wording (max 2 retries)
                       critical & still wrong after 2 retries: ALERT -> NEXT
                       non-critical & still wrong after 2 retries: needs review -> NEXT
all done -> spoken SUMMARY (built only from simple_text) -> END
```

- Order: critical first, then by position.
- 3 open-ended question wordings per instruction per language.
- Every attempt recorded: patient, instruction, session kind (discharge / day3), attempt no, transcript, verdict, missing, grader detail.
- Day-3 only: clause-level negation-aware keyword red-flag check before any grading → safely ignores explicit denials (e.g. `"saans bilkul theek hai, koi soojan nahi"`) while still escalating affirmed, mixed, uncertain, or persistent double-negative symptoms → stop call, speak "Abhi 108 par call kijiye", full-screen 108 card, alert.
- Out-of-plan questions (question word + no key element) → "Yeh main nurse ko bata deta hoon", logged, item re-asked.

## Two-layer grading (safety enforced in code)

1. **Rule grader** (`src/shared/ruleGrader.ts`, always on): key elements + danger phrases in Roman, Devanagari and Kannada script, digit and word forms of numbers. Normalisation: NFC, lowercase, punctuation/danda stripped, native digits → ASCII, nukta and chandrabindu unified. All elements → understood; some → partly; none / danger phrase / empty → wrong.
2. **AI grader** (when `LLM_API_KEY` is set): judges meaning, returns JSON `{verdict, missing, confidence}`. Invalid JSON or confidence < 0.7 → wrong. Unavailable / timeout → rule verdict alone.
3. **Final verdict = stricter of the two** (wrong > partly > understood).
4. Re-explanations and summaries use only stored `simple_text` — the app never generates medical content.

## Screens

| Route | Purpose |
|---|---|
| `/nurse` | Today's discharges, ALERT first, live via SSE, chime + toast on new alerts, empty state, AI badge, Reset demo data |
| `/patient/:id` | Plan tab (critical flagged red) and Report tab (verdicts, every transcript, alerts with Mark resolved) |
| `/session/:id` | Full-screen family mode: 28 px question, 120 px mic (5 states), "Phir se suniye", "3 of 6", live transcript, PIN-gated exit |
| `/call/:id` | Day-3 call styled as a phone call |
| `/mic-denied`, `/unsupported` | Guidance screens |

## Seed data

Ramesh Kumar, 62, post heart attack; caregiver son Suresh; Hindi. Six instructions (clopidogrel, aspirin, atorvastatin, metoprolol, emergency 108 rule, OPD follow-up; #1, #2, #5 critical) plus two day-3 questions. Two extra patients (Kannada — Not started; English — All clear).

## Demo autopilot

Behind the Nurse PIN menu: scripted transcripts fed into the same engine (same grading, TTS, alerts), labelled "Demo mode".
- **A** Correction — wrong → re-explain → understood after 1 retry.
- **B** Escalation — wrong 3× → red alert on the dashboard.
- **C** Day-3 red flag — "Papa ki saans phool rahi hai" → 108.

## Phases

| Phase | Scope | Checks before commit |
|---|---|---|
| **1 — Core** (must already pass submission) | Scaffold, Dockerfile, compose, Express + JSON store + SSE, seed data, `/nurse`, `/patient/:id`, `/session/:id` with Web Speech + rule grader + re-explain + alerts | `npm run build`, `npm test`, `docker compose up --build`, `curl localhost:3000 \| grep -i samjhakya`, `/api/health` → `aiGrader: "off"` |
| **2 — Features** | AI grader + stricter merge, `/call/:id` day-3 with red-flag check, out-of-plan questions, demo autopilot A/B/C, mic-denied / unsupported screens | Tests for red flag, merge, AI parsing; scenarios run through the engine |
| **3 — Polish** | Mic states and animations, chime/toast, Kannada fallback note, accessibility, README | Visual check in the browser |
| **4 — Post-Round 1 features** | Day-3 red-flag negation handling, nurse-authored per-patient plans + EHR import (FHIR R4 / JSON / CSV / text), Sarvam & Bhashini `SpeechProvider` + proxy, Twilio Programmable Voice IVR state machine, clinical validation concordance review + CSV export | `npm run build`, `npm test`, API integration tests |
| **Final** | Fresh-clone verification, test run, `.env` not committed, code size, demo script | See PROGRESS.md |

## Next steps (external dependencies / clinical study)

- Run live verification against real API keys (`LLM_API_KEY`, `SARVAM_API_KEY` / `BHASHINI_*`, `TWILIO_*`) and physical Android/desktop microphones (incl. Kannada recognition).
- Conduct formal IRB/hospital clinical validation study comparing automated teach-back grading against nurse judgement using the built-in concordance review and CSV export tools.
