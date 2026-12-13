// "/" — the front door: what we do in one sentence, then three ways in. No feature grid.
import { Link } from 'react-router-dom';
import { Footer, Wordmark } from '../components/common';
import { CheckIcon } from '../components/Icons';
import { SAID, SAMPLE_DOCTOR_ANSWER, STORY_PEOPLE } from '../components/story/script';

export default function StartPage() {
  return (
    <div className="min-h-full flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 pt-6">
        <Wordmark />
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 pt-12 sm:pt-20 pb-10 grid gap-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-center">
        <div>
          <h1 className="font-display text-[32px] leading-[1.15] sm:text-[46px] sm:leading-[1.1] text-ink tracking-[-0.03em]">
            A family says the problem in their own words. It closes only when they can explain the answer back.
          </h1>
          <p className="mt-5 text-lg text-ink-500 max-w-xl">
            For families caring for someone after heart treatment, by voice, in Hindi, Kannada and English. The hospital answers; SamjhaKya checks that the
            family understood.
          </p>

          <div className="mt-9 grid gap-3 sm:grid-cols-3 max-w-2xl">
            <Choice to="/line/ramesh" title="I’m family" body="Ask by voice. No typing." primary />
            <Choice to="/nurse" title="I’m the hospital" body="The desk, with the ward PIN." />
            <Choice to="/story" title="See the story" body="Day 5, the dentist." />
          </div>
        </div>

        <Journey />
      </main>
      <Footer />
    </div>
  );
}

function Choice({ to, title, body, primary = false }: { to: string; title: string; body: string; primary?: boolean }) {
  return (
    <Link
      to={to}
      className={`group rounded-xl px-5 py-4 border transition-colors ${
        primary ? 'bg-med-600 border-med-600 text-white hover:bg-med-700' : 'bg-white border-paper-300 text-ink hover:border-med-300 hover:bg-med-50'
      }`}
    >
      <span className="flex items-center justify-between gap-2 text-[17px] font-semibold whitespace-nowrap">
        {title}
        <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
          →
        </span>
      </span>
      <span className={`block mt-0.5 text-sm ${primary ? 'text-white/85' : 'text-ink-500'}`}>{body}</span>
    </Link>
  );
}

/** The signature: the family's sentence goes out, the doctor's answer comes back, and it closes on understanding. */
function Journey() {
  return (
    <figure className="relative" aria-label="Example from the dentist story">
      <ol className="space-y-4">
        <li className="max-w-[88%]">
          <p className="text-xs font-medium text-ink-500 mb-1">{STORY_PEOPLE.family}, day 5 at home</p>
          <p lang="hi" className="rounded-2xl rounded-tl-md bg-white border border-paper-300 px-4 py-3 text-[17px] text-ink">
            “{SAID.problem}”
          </p>
        </li>
        <li className="ml-auto max-w-[88%] text-right">
          <p className="text-xs font-medium text-ink-500 mb-1">Her heart doctor</p>
          <p lang="hi" className="rounded-2xl rounded-tr-md bg-med-600 px-4 py-3 text-[17px] text-white text-left">
            “{SAMPLE_DOCTOR_ANSWER}”
          </p>
        </li>
        <li className="max-w-[88%]">
          <p className="text-xs font-medium text-ink-500 mb-1">SamjhaKya asks: “Toh ab aap kya karenge?”</p>
          <p lang="hi" className="rounded-2xl rounded-tl-md bg-white border border-paper-300 px-4 py-3 text-[17px] text-ink">
            “{SAID.right}”
          </p>
        </li>
      </ol>
      <figcaption className="mt-5 inline-flex items-center gap-2 rounded-full bg-sage-50 border border-sage/30 px-3.5 py-1.5 text-sm font-semibold text-sage">
        <span className="grid place-items-center h-5 w-5 rounded-full bg-sage text-white" aria-hidden>
          <CheckIcon width={12} height={12} />
        </span>
        Solved: she explained it back
      </figcaption>
      <p className="mt-2 text-xs text-ink-400">Example from the story. Sample content.</p>
    </figure>
  );
}
