# SamjhaKya — Finale playbook (13 Dec, Scaler campus)

How we win the on-campus finale of *India Runs on Voice* (Scaler × Wispr Flow): the judge grill, the evidence, what we changed, the demo, and the four days before the finale.

> Format facts we could verify: finale on **13 Dec** on campus; shortlisted teams "build and demonstrate their solutions in person" in front of **Wispr leadership, AI founders and investors**; **15 prizes, ₹30 lakh** (₹7L / ₹5L / ₹3L, then ₹1.25L × 12); tracks include **Healthcare**; theme "Build for India. In your language." Official judging criteria are published inside the round page. **Read them the moment they open and re-weight this plan.** Whether the finale is a fresh 24-hour build or a continuation isn't public. This plan works for both (see §7).

---

## 1. What winning teams at this kind of event have in common

We found no published list of past Scaler winners, so this is the pattern across Indian product hackathons judged by founders and investors, and what this jury will look for:

1. **One painful, specific user + one number.** "Families forget discharge instructions" loses to "1 in 4 stented patients stops the blood thinner early, and that roughly doubles their risk of dying within a year."
2. **A live moment the jury feels.** A judge's own phone ringing, a judge speaking Hindi to the product, an alert landing on screen while they watch. Slides don't win; a moment does.
3. **Proof it works on real people, not just a polished UI.** Even 10 real users beat 1,000 synthetic test cases.
4. **The sponsor's thesis, embodied.** Wispr Flow's thesis is that *voice beats typing for real work*. Show voice on **both** sides: the family *and* the nurse.
5. **A believable path to money and scale.** Who pays, why now, what it costs.
6. **Crisp delivery.** 3 minutes, no dead air, no "let me just restart this".

## 2. The judge grill (brutal), and our answers

| # | Judge's question | Verdict on the current build | Answer / fix |
|---|---|---|---|
| 1 | "Teach-back is a 30-year-old nursing technique. What's new?" | **Weak.** We automated a known method. | **New:** comprehension is *tracked over time*, not checked once. A per-instruction memory model schedules spaced voice re-checks of exactly what is at risk of being forgotten. (Built: §4.1.) |
| 2 | "An RCT (Oh et al., 2023) found teach-back did *not* reduce readmissions. Why would yours?" | **Unanswered.** Dangerous if a doctor is on the jury. | One-shot teach-back decays: patients forget **40–80%** of medical information almost immediately (Kessels, 2003). Our answer is spaced retrieval (testing + spacing effects) plus day-3 red-flag triage, and we **measure** comprehension over time instead of assuming it. Be honest: outcome impact is a hypothesis we will test. |
| 3 | "Isn't the grader just keyword matching with a nice orb?" | **Partly true.** Held-out accuracy 87.5% with the rule grader alone; 12 dangerous answers graded "partly" instead of "wrong". | Two layers, stricter wins, never "understood" on a guess. 0 critical false passes on 461 labelled answers. **Must do before the finale:** run `npm run eval:ai` with a real key and quote the number. |
| 4 | "Did a single real caregiver use this?" | **No. This is our biggest gap.** | Run the field protocol in §5 with 10+ real people (parents, relatives, hostel staff) in Hindi and Kannada. Quote real speech accuracy and grader agreement. |
| 5 | "Chrome speech in a noisy hall? It'll fail on stage." | **Real risk.** | Demo autopilot (scripted, same engine) as a fallback; wired earphones-with-mic for the live part; Sarvam key loaded as backup. Rehearse with hall noise (play a crowd video). |
| 6 | "Where is voice for the professional? This is a Wispr Flow hackathon." | **Missing.** Nurses typed or pasted plans. | **Nurse dictates the discharge orders**, and SamjhaKya turns speech into a structured plan with key elements. (Built: §4.3.) |
| 7 | "Who pays?" | **Not answered anywhere.** | §6. Hospitals (NABH patient-education evidence, readmission cost under package rates), pharma patient-support programmes (DAPT adherence), insurers. |
| 8 | "Patients in Bharat don't have smartphones." | Partly answered. | The bedside check runs on the hospital's tablet. Follow-ups run over a **normal phone call** (Twilio IVR already built). No app, no smartphone, no literacy required. |
| 9 | "What if the AI tells a family something wrong?" | **Strong.** | The app never generates medical content. Only nurse-approved `simple_text` is ever spoken. LLM output can only make a grade *stricter*. |
| 10 | "Privacy? Voice data of patients?" | **Unanswered.** | Audio isn't stored by default (transcripts only), keys stay server-side, it can run on-premise in one container, and consent is captured at bedside. Roadmap: DPDP Act consent record, ABDM / ABHA-linked discharge summary (FHIR R4 already supported for import). |
| 11 | "Why cardiac only?" | Fine if framed. | Wedge: the highest-stakes, most protocolised discharge (DAPT after stent). The same engine works for any plan: diabetes insulin, TB DOTS, post-partum, paediatric dosing. |
| 12 | "How do you know the nurse trusts it?" | Partly built. | Agree / Override on every grade, the "graders disagree" flag, CSV audit. Pitch: *the nurse is the final authority; we triage her attention.* |

## 3. The evidence to quote (verified sources)

- **Adherence collapse in India.** In an ACS registry of 716 patients, only **42.7%** had good adherence at follow-up, and dual-antiplatelet use fell by about 30 percentage points by six months (*Indian Heart Journal*, 2025).
- **Why it matters.** In 2,064 post-PCI patients across 110 Maharashtra centres, **470 (≈23%) were DAPT non-adherent**. Adherence was linked to lower one-year all-cause mortality (adjusted HR **0.52**) (*BMC Cardiovascular Disorders*, 2022). This is observational, so say "linked to", not "caused".
- **Teach-back works for learning.** It was effective in **19 of 20** studies (Talevski et al., *PLOS ONE*, 2020). An RCT improved self-care but not readmissions (Oh et al., 2023), which is why one-shot teach-back isn't enough.
- **People forget fast.** 40–80% of medical information is forgotten immediately (Kessels, *J R Soc Med*, 2003).
- **Saying it out loud helps memory** (the *production effect*, MacLeod et al., 2010), and **being tested beats re-reading** (the *testing effect*, Roediger & Karpicke, 2006). Spacing re-tests beats cramming (Cepeda et al., 2006). Our product is all three, by voice.
- **Memory model.** Half-life regression (Settles & Meeder, ACL 2016, the Duolingo spaced-repetition model): recall probability `p = 2^(-t/h)`.
- **LLM-as-judge.** Binary checklists are more reliable than holistic scores (CheckEval, 2025), and contradictions should weigh more than omissions. Our per-element `correct / missing / contradicted` grading with code-computed verdicts follows this.
- **Indic speech.** Sarvam's Saaras v3 reports ~19% WER on IndicVoices (vendor-reported). Code-mixed speech is the hard case, which is why we grade meaning per element, not exact words.

## 4. What we changed for the finale

### 4.1 Spaced voice re-checks ("comprehension over time")
- `src/shared/memory.ts`: each instruction gets a memory half-life from the family's answers. First-try correct → long half-life; correct only after re-explanation → short; never understood → due now. Each later correct recall at home stretches it (×3); a lapse resets it. Half-lives: 24 days if right first time, 4 days if right only after re-explaining; recall is p = 2^(−t/h).
- The follow-up call no longer re-checks a fixed item. It re-checks **the instructions most likely to be forgotten by that day**, critical ones held to a stricter bar (re-check when predicted recall < 85%, others < 70%). Safety floor: the weakest critical item is re-checked on every call even if nothing is due, up to 3 per call, then the red-flag symptom questions.
- The patient chart shows a **Comprehension & follow-up** card: predicted recall for every instruction on day 1, 3, 7 and 21, which items each follow-up call will cover, and a **discharge readiness** verdict.
- Pitch line: *"Duolingo for your father's heart medicines, over a normal phone call, in Hindi."*

### 4.2 Discharge readiness gate
- "Ready to go home" only when every critical instruction is understood and no alert is open. Otherwise the chart says why, in plain words. Comprehension becomes a discharge criterion, like vitals.

### 4.3 Nurse dictation (voice for the professional)
- In **Import EHR**, the nurse taps **Dictate** and speaks the discharge orders ("Clopidogrel 75 mg once daily after breakfast for 12 months…"). The existing parser turns them into a structured plan with key elements, critical flags, questions and danger phrases. Voice on both sides of the bed.

- Spoken orders are tidied (`src/shared/dictation.ts`: "milligrams" → mg, "one oh eight" → 108, "critical …" → `[CRITICAL]`, "next line"); a test proves a fully dictated discharge parses into a patient with 4 instructions and correct critical flags.

### 4.4 Hygiene
- `npm test` now passes on a fresh clone (the SPA test no longer needs a prior build). 123 tests across 15 suites.

### 4.5 A voice that sounds Indian
- Hindi content stays in Roman script on screen, but a Hindi voice reading Roman letters uses English phonetics and sounds foreign. Every approved Hindi sentence now has a hand-written Devanagari twin (`src/shared/hindiSpeech.ts`) that is what actually gets spoken, in the browser, through Sarvam, and on the Twilio call. Numbers are spoken as words ("एक सौ आठ").
- A test fails the build if any approved Hindi sentence lacks a twin, or a twin contains Latin letters.
- Browser voice choice prefers Indian neural voices (Edge: Microsoft Swara / Madhur Online; Chrome: Google हिन्दी), at near-normal speed. The Twilio call uses `Google.hi-IN-Wavenet-A` (overridable via `TWILIO_VOICE_HI/KN/EN`).
- **For the stage demo:** use Microsoft Edge (Swara is the most natural free Hindi voice), or set `SARVAM_API_KEY` (Bulbul v3, built for Indian languages). Test the exact laptop + speaker in a noisy room before 13 Dec.

### 4.6 From a discharge check to a 30-day voice care line
The pitch is now: *"A nurse who calls home every day for 30 days, in your language, on any phone."*
- **Ask anything by voice** (`src/shared/careLine.ts`, `/line/:id`). Order of checks: a danger sign → 108 and an urgent alert; then an answer a clinician already approved; then a "when / how long" question about a plan medicine → the plan's own sentence; else the question goes to the nurse. The nurse answers once (typed or dictated), picks the match words, and can share it with every family. The line never writes medical content itself. The same logic answers questions during the bedside check and on the Twilio call.
- **Dose-time reminder calls** (`src/shared/doses.ts`). The schedule is read from the plan's wording ("after lunch", "twice daily, morning and night"). Yes/no is understood in Hindi, Kannada and English, and any "no" wins, so a missed critical dose is never logged as given. A missed critical medicine → call-back at once; any medicine missed twice in a row → call-back. The patient chart shows a 7-day adherence grid.
- **Escalation ladder** (`src/shared/escalation.ts`). Urgent: family (voice, 108) → ward dashboard → on-call doctor (SMS) → the patient's ASHA worker (SMS). If no nurse presses "I'm on it" within 10 minutes, the server auto-calls the on-call doctor. SMS and calls are marked "simulated" until a provider is configured. Callback alerts (not understood, missed dose, waiting question) go to the ward's call-back queue, urgent first.
- **Demo path (60 s):** open `/line/ramesh` → tap "Kya papa chai pee sakte hain?" → "sent to nurse" → on the chart, the nurse answers it → ask "Papa ko chai de sakte hain?" → the line speaks the approved answer → "Ring now" on Clopidogrel → "Nahi, bhool gaye" → call-back appears → tap "Papa ki saans phool rahi hai" → 108, and the alert shows family → ward → doctor → ASHA.
- Tests: `careFeatures.test.ts` (12) and three API tests covering the full loops.

## 5. Field validation protocol (do this before 13 Dec: it's the single biggest lever)

Goal: one honest slide titled **"Tested with real families"**.

1. Recruit **10–15 people** who look like real caregivers: parents, aunts and uncles, hostel and canteen staff, a security guard. Mix Hindi, Kannada, English and code-mixed. Include 2–3 people over 50.
2. Get spoken consent. Explain it's a prototype with sample data, not medical advice.
3. Each person: listens to the discharge plan once (read by the app), then does the bedside check with a **real mic** in a normal room, not a quiet studio.
4. A team member labels each answer *understood / partly / wrong* **without seeing the app's grade** (use the Report's Agree / Override). Export the audit CSV.
5. Report three numbers: % of answers the app graded the same as the human (and Cohen's κ, which `npm run eval` already computes); how many critical misunderstandings it caught; median session length. Plus one quote from a participant, on video if they agree.
6. Repeat the follow-up call next day for 5 of them, to show the memory model in action ("forgot the 12-month rule; the app caught it on day 1").

If results are bad in some language, say so and show the fix. Juries trust honesty more than perfection.

## 6. Business model (hypotheses to say confidently, labelled as hypotheses)

- **Buyer 1: private hospitals (cardiac units first).** NABH requires documented patient education (PRE chapter) and discharge follow-up instructions (AAC). SamjhaKya produces an audit trail of every family's understanding, in their words. Saves nurse time on repetitive explanation.
- **Buyer 2: pharma patient-support programmes.** DAPT and statin adherence after stenting is a direct commercial and clinical goal; adherence programmes already pay for phone follow-ups.
- **Buyer 3: insurers and government schemes.** Readmissions inside package rates are pure cost.
- **Pricing hypothesis:** per discharge (bedside check + 3 follow-up calls). Running cost is a few rupees per call with Indian speech APIs and telephony.
- **Go-to-market:** one cardiac unit pilot → readmission and adherence data at 30 / 90 days → chain hospitals.

## 7. Finale-day plan

**If it's a continuation or demo day:** polish, rehearse, ship the field-test numbers.
**If it's a new 24-hour build with a new problem statement:** our engine is reusable. Plan + key elements + danger phrases + spaced re-checks + red flags + nurse dashboard work for any "did they understand and remember?" problem: loan terms, crop advisories, government scheme eligibility, exam instructions. Clone the repo, swap the seed plan and language, and spend the time on the new domain.

**Team roles on the day:** one presenter, one driver (hands on the laptop), one person running the "judge's phone" and the backup.

**Hardware kit:** laptop + charger, a phone with the app open as a second screen (the nurse view), wired earphones with mic, a hotspot (don't trust venue Wi-Fi), the demo video on a USB stick, `.env` with LLM and Sarvam keys tested the night before.

## 8. The 3-minute demo script

| Time | On screen | Say |
|---|---|---|
| 0:00–0:20 | Photo/stat slide | "1 in 4 Indians who get a heart stent stops the blood thinner early. Those who keep taking it have about half the risk of dying within a year. The person who decides is usually the son or daughter who heard the instructions once, in English, at the discharge desk." |
| 0:20–0:40 | Nurse **dictates** the plan | "Nurses don't have time to type. Sister dictates the orders, and SamjhaKya turns them into a checklist the family must explain back." |
| 0:40–1:30 | Family session, live voice | Teammate answers in Hindi with the classic mistake: *"jab tak chest pain hai tab tak"*. Orb thinks, re-explains, asks again differently; correct answer; "Bilkul sahi." "We don't tell families things. We listen for the misunderstanding." |
| 1:30–1:50 | Worklist on the phone | Escalation: alert lands on the nurse's phone with a chime. |
| 1:50–2:30 | Comprehension & follow-up card | "Families forget 40 to 80 percent of what they hear. So SamjhaKya models each instruction's memory, like Duolingo, and phones the family on day 1, 3, 7 and 21 to re-check exactly what's slipping." Then the day-3 call: *"Papa ki saans phool rahi hai"* → 108 screen. |
| 2:30–2:50 | Field-test slide | Real numbers from §5. |
| 2:50–3:00 | Close | "Discharge isn't when the patient leaves. It's when the family understands. SamjhaKya makes that measurable, in every Indian language, on any phone." |

## 9. Four-day checklist

- [ ] **9–10 Dec:** run the field protocol (§5). Get LLM and Sarvam keys; run `npm run eval` and `npm run eval:ai`; record numbers.
- [ ] **10 Dec:** native-speaker review of Kannada questions and follow-ups (open item from 7 Dec).
- [ ] **11 Dec:** build the 6-slide deck: problem + stat → demo → memory model → field results → business → ask. Record a backup demo video.
- [ ] **12 Dec:** full rehearsal ×5 with noise; time it; prepare answers to all 12 grill questions; charge everything.
- [ ] **13 Dec:** read the official judging criteria the moment they open and adjust emphasis.

## Sources

- [India Runs on Voice — event summary (StartupGrants India)](https://www.startupgrantsindia.com/scaler-wispr-flow-build-out-loud-hackathon) · [B Tecky summary](https://www.btecky.tech/blog/scaler-wispr-are-giving-away-30-lakh-india-runs-on-voice-hackathon-2026-build-win/)
- [Adherence after ACS, Indian Heart Journal 2025](https://doaj.org/article/e37212e164894bfca3dd3d648a0790a8)
- [DAPT adherence and survival, BMC Cardiovasc Disord 2022](https://link.springer.com/10.1186/s12872-022-02677-8)
- [Talevski et al., Teach-back systematic review, PLOS ONE 2020](https://pubmed.ncbi.nlm.nih.gov/32287296/)
- [Oh et al., teach-back RCT in heart failure, 2023](https://www.pubmed.gov/36827745/)
- [Teach-back single-group study NCT07280208](https://clinicaltrials.gov/study/NCT07280208)
- Kessels RPC. Patients' memory for medical information. *J R Soc Med* 2003;96:219–22.
- Settles B, Meeder B. A trainable spaced repetition model for language learning. *ACL* 2016.
- Roediger HL, Karpicke JD. Test-enhanced learning. *Psychol Sci* 2006. · Cepeda NJ et al. Distributed practice. *Psychol Bull* 2006. · MacLeod CM et al. The production effect. *JEP:LMC* 2010.
- [Medical dialogue rubrics (arXiv 2601.15161)](https://arxiv.org/html/2601.15161) · [LLM raters & abstention (arXiv 2607.01103)](https://arxiv.org/pdf/2607.01103)
- [Sarvam ASR benchmarks](https://www.sarvam.ai/blogs/asr) · [LAHAJA Hindi ASR benchmark](https://arxiv.org/pdf/2408.11440)
- [NABH 6th edition standards (2025)](https://portal.nabh.co/images/Standards/NABH%20Hospital%20Accreditation%20Standard%206th%20Edition%20January%202025.pdf) · [ABDM FHIR implementation guide](https://nrces.in/ndhm/fhir/r4/index.html)
