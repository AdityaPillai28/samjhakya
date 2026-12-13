# Problem cases: hand-off for Mridul and Daivik

Working on `finale/aditya`. Types: `src/shared/cases/types.ts` (the shared contract, unchanged). Client calls: `src/api.tsx`.

**Life of a case:** `open` → `taken` → `answered` → `solved`. The hospital answers. Only the family solves it, by explaining the answer back.

## Mridul: the family's phone

| Moment | Call | What you get |
|---|---|---|
| She speaks a problem | `api.ask({ patient_id, transcript, lang })` | `reply` to speak, `case` to show (`title`, `owner`, `due_at`) |
| Waiting | `state.cases` (live) | `status` moves `open` → `taken` → `answered` |
| Answer arrives | `case.answer`, then `case.check?.question` | Speak both. If `facts.confirm_by === 'phone'`, don't ask: say the nurse will call |
| She explains it back | `api.confirmCase(id, transcript)` | `result`, `reply` to speak, `missing` to show |

- `try_again`: the `reply` already holds "once more", the answer and the question. `missing` names the exact point.
- `human`: wrong twice, a "no", or a danger sign. `unclear`: not heard, and no try used up.
- If `case.kind` becomes `emergency` at any point, take over the screen with 108.
- For the cabinet and the doctor card: `store.openCase({ patient_id, said, lang, kind, title, facts, instruction_id })` on the server. Danger words in `said` still win over your `kind`. Set `facts.critical = 'yes'` for a critical medicine running out (1 hour instead of 4).
- `openCase` merges repeats into the open case, so a daily refill check won't open duplicates.

## Daivik: the desk

| Action | Call |
|---|---|
| List, in the right order | `sortCases(state.cases)` from `src/shared/cases/engine` |
| "I'm on it" | `api.takeCase(id)` |
| Tick boxes to show | `api.caseCheck(id)` → `{ points, question }` |
| Send the answer | `api.answerCase(id, text, sayBack)`: the ticked names; `[]` for none; leave out to ask only what the answer says |
| Phone them with it | `api.callWithAnswer(id)` (simulated until Twilio is set) |
| Family confirmed on the phone | `api.confirmCaseByPhone(id, theirWords)` |

- The family's attempts are in `case.events` with a `verdict`. Show the wrong one next to the right one.
- **If the answer says stop or hold, the app drops the ticks** and sets `facts.confirm_by = 'phone'`. Show "Phone them yourself" and the box for their words.
- Outcomes: `computeOutcomes(state).cases` has `provenUnderstood`, `wrongThenRight`, `medianSolveMin` and `overdue`.
- **Aether needs one change.** Anyone not signed in now gets masked phone numbers and initials. In `aether-health/src/services/samjhakya.ts`, open the stream as `/api/events?token=…` when there is a token, and reconnect after sign-in and sign-out. Without it everything still works, with masked numbers.

## Three sample cases
Arvind (cost), Lakshmi (lost papers, Kannada) and Fatima (OPD visit) are opened by the real engine at first start, so the desk isn't empty. They are fictional.
