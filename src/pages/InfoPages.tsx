import { Link, useSearchParams } from 'react-router-dom';
import { Footer, Wordmark } from '../components/common';

function InfoShell({ title, children, back }: { title: string; children: React.ReactNode; back?: string | null }) {
  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-1 flex flex-col items-center justify-center gap-8 p-5">
        <Link to="/nurse" aria-label="SamjhaKya — nurse dashboard">
          <Wordmark size="lg" />
        </Link>
        <div className="card max-w-lg w-full p-8 animate-rise">
          <h1 className="font-display text-[32px] font-light leading-tight text-ink">{title}</h1>
          <div className="mt-3 text-slate-700 space-y-3">{children}</div>
          <div className="flex flex-wrap gap-3 mt-6">
            {back && (
              <Link to={back} className="btn-primary">
                Try again
              </Link>
            )}
            <Link to="/nurse" className="btn-secondary">
              Nurse dashboard
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

export function MicDeniedPage() {
  const [p] = useSearchParams();
  const code = p.get('code');
  return (
    <InfoShell title="Microphone is blocked" back={p.get('back')}>
      <p>
        <b>Mic band hai.</b> SamjhaKya needs the microphone to hear the family’s answers.
        {code === 'audio-capture' && ' No microphone was found on this device.'}
      </p>
      <ol className="list-decimal ml-5 space-y-1">
        <li>
          In Chrome, click the <b>site info / tune icon</b> at the left of the address bar.
        </li>
        <li>
          Set <b>Microphone</b> to <b>Allow</b>.
        </li>
        <li>Reload the page and press Start again.</li>
      </ol>
      <p className="text-sm text-slate-500">
        Android Chrome: ⋮ menu → Settings → Site settings → Microphone. The mic only works on <code>localhost</code> or HTTPS — opening the app via a
        LAN IP over plain http blocks it.
      </p>
      <p className="text-sm text-slate-500">No mic? A nurse can run a scripted Demo scenario from the Nurse menu on the family screen.</p>
    </InfoShell>
  );
}

export function UnsupportedPage() {
  const [p] = useSearchParams();
  return (
    <InfoShell title="Please use Google Chrome" back={p.get('back')}>
      <p>
        This browser doesn’t support the speech features SamjhaKya needs (speech recognition in Hindi / Kannada / English and spoken replies).
      </p>
      <p>
        Open <b>http://localhost:3000</b> in <b>Chrome on desktop or Android</b>. Edge works for most features; Firefox and Safari don’t support
        Indian-language speech recognition.
      </p>
    </InfoShell>
  );
}

export function NotFoundPage() {
  return (
    <InfoShell title="Page not found">
      <p>That page doesn’t exist.</p>
    </InfoShell>
  );
}
