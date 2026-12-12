import { Link, useLocation } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState, Panel } from '@/components/ui/misc';

export default function NotFound() {
  const { pathname } = useLocation();
  return (
    <Panel className="mx-auto mt-10 max-w-lg">
      <EmptyState
        icon={<Compass />}
        title="Page not found"
        body={`Nothing lives at ${pathname}. It may have moved, or the link is mistyped.`}
        action={
          <Button asChild variant="primary">
            <Link to="/">Back to overview</Link>
          </Button>
        }
      />
    </Panel>
  );
}
