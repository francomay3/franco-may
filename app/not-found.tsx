import type { Metadata } from 'next';
import { AppShellWrapper } from '@/components/AppShellWrapper/AppShellWrapper';
import { NotFoundContent } from '@/components/NotFoundContent';

export const metadata: Metadata = { title: 'Page not found' };

// An address that matches no route is rendered by the root layout alone, so
// the shell is added here. Routes under (site) have their own not-found.tsx
// because they are already inside the shell.
export default function NotFound() {
  return (
    <AppShellWrapper>
      <NotFoundContent />
    </AppShellWrapper>
  );
}
