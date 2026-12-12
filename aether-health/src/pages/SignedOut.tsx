import { Link } from 'react-router-dom';
import { LogoMark, Wordmark } from '@/components/layout/Logo';
import { Button } from '@/components/ui/button';

export default function SignedOut() {
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-6">
      <div className="w-full max-w-sm text-center">
        <div className="flex justify-center">
          <span className="flex items-center gap-2.5"><LogoMark size={32} /><Wordmark /></span>
        </div>
        <h1 className="mt-8 font-display text-2xl font-semibold text-ink">You’re signed out</h1>
        <p className="mt-2 text-sm text-ink-2">This is a demonstration workspace, so there is no password. Your preferences and demo data are still saved in this browser.</p>
        <Button asChild variant="primary" size="lg" className="mt-6 w-full">
          <Link to="/">Sign back in</Link>
        </Button>
      </div>
    </main>
  );
}
