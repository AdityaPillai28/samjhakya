// "/" : the front door. The visitor plays the moment the product exists for, then walks in through either side.
import { Link } from 'react-router-dom';
import { HOSPITAL_URL, Wordmark } from '../components/common';
import { TryIt } from '../components/story/TryIt';

const NEVER = [
  { rule: 'Speak advice written by AI', why: 'Families hear the doctor’s own words, the discharge plan, or a fixed sentence. Nothing else.' },
  { rule: 'Deliver an answer that stops a medicine', why: 'The app refuses, and asks a person to phone.' },
  { rule: 'Let a danger sign wait', why: 'Chest pain or bleeding goes to 108 before any other question is looked at.' },
];

export default function StartPage() {
  return (
    <div className="bg-white">
      <div className="bg-marigold text-ink">
        <header className="mx-auto flex h-[72px] max-w-[1480px] items-center justify-between gap-4 px-5 lg:px-10">
          <Wordmark onMarigold />
          <nav aria-label="Main" className="flex items-center gap-1 text-[17px] font-semibold">
            <Link to="/home/ramesh" className="hidden rounded-xl px-4 py-2 hover:bg-ink/10 sm:block">
              Family phone
            </Link>
            <Link to="/nurse" className="rounded-xl px-4 py-2 hover:bg-ink/10">
              Hospital desk
            </Link>
          </nav>
        </header>

        <main className="mx-auto grid max-w-[1480px] gap-10 px-5 pb-12 pt-6 lg:min-h-[calc(100dvh-72px)] lg:content-center lg:items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:gap-16 lg:px-10 lg:pb-10 lg:pt-6 [@media(min-height:860px)]:lg:pb-14 [@media(min-height:860px)]:lg:pt-10">
          <div>
            <h1 className="font-display text-[clamp(46px,min(6vw,10.4vh),88px)] leading-[0.94]">The doctor answered. Did the family understand?</h1>
            <div className="mt-8 lg:mt-10">
              <p className="max-w-[34ch] text-[21px] leading-snug sm:text-[24px]">
                SamjhaKya closes a problem only when the family can say the answer back, by voice, in their own language.
              </p>
              <Link
                to="/story"
                className="mt-7 inline-flex min-h-[60px] items-center rounded-xl bg-ink px-8 text-[20px] font-semibold text-white transition-transform hover:bg-med-800 active:scale-[0.98]"
              >
                Watch the story
              </Link>
            </div>
          </div>
          <TryIt />
        </main>
      </div>

      <section aria-label="The two sides" className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Link to="/home/ramesh" className="group flex flex-col overflow-hidden bg-marigold-100 px-5 pt-12 lg:gap-2 lg:px-10 lg:pt-16">
          <h2 className="font-display text-[40px] leading-none sm:text-[54px]">Families speak</h2>
          <p className="mt-4 max-w-[34ch] text-[20px] leading-snug">One button, no typing. Hindi, Kannada or English.</p>
          <img
            src="/shots/phone.webp"
            alt="The family’s phone: one large microphone button"
            width={780}
            height={1100}
            loading="lazy"
            className="mx-auto mt-10 lg:mt-auto w-[min(340px,80%)] rounded-t-[36px] border-[10px] border-b-0 border-ink transition-transform duration-500 ease-out group-hover:-translate-y-2"
          />
        </Link>
        <Link to="/nurse" className="group flex flex-col overflow-hidden bg-med-600 pl-5 pt-12 text-white lg:pl-12 lg:pt-16">
          <h2 className="font-display text-[40px] leading-none sm:text-[54px]">The hospital answers</h2>
          <p className="mt-4 max-w-[40ch] pr-5 text-[20px] leading-snug text-white/85">Every problem has an owner and a deadline. Dictate the answer, then see whether it was understood.</p>
          <img
            src="/shots/desk.webp"
            alt="The hospital desk: a family’s words and the doctor’s answer"
            width={1440}
            height={900}
            loading="lazy"
            className="mt-10 w-full flex-1 rounded-tl-[20px] object-cover object-left-top transition-transform duration-500 ease-out group-hover:-translate-y-2"
          />
        </Link>
      </section>

      <section aria-labelledby="never" className="mx-auto max-w-[1480px] px-5 py-16 lg:px-10 lg:py-24">
        <h2 id="never" className="font-display text-[40px] leading-none sm:text-[64px]">
          What it will never do
        </h2>
        <dl className="mt-10 lg:mt-14">
          {NEVER.map((n) => (
            <div key={n.rule} className="grid gap-1 border-t-2 border-ink py-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12">
              <dt className="font-display text-[27px] leading-[1.1] sm:text-[38px]">{n.rule}</dt>
              <dd className="max-w-[46ch] text-[19px] leading-snug text-ink-500 lg:pt-2">{n.why}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="bg-ink text-white">
        <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-8 gap-y-4 px-5 py-10 text-[17px] lg:px-10">
          <Wordmark dark />
          <Link to="/circle/ramesh" className="hover:underline">
            Family page
          </Link>
          <Link to="/outcomes" className="hover:underline">
            Outcomes
          </Link>
          <a href={HOSPITAL_URL} className="hover:underline">
            Hospital system
          </a>
          <p className="w-full text-[16px] text-white/70 lg:ml-auto lg:w-auto">Sample data for demonstration, not medical advice.</p>
        </div>
      </footer>
    </div>
  );
}
