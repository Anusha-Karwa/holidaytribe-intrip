import Link from 'next/link';
import { requireOpsPage } from '@/lib/opsSession';
import { SignOut } from './SignOut';

export const dynamic = 'force-dynamic';

const NAV = [
  { href: '/queue', label: 'Queue' },
  { href: '/trips', label: 'Trips' },
  { href: '/edits', label: 'Edits' },
  { href: '/sms', label: 'SMS' },
  { href: '/reviews', label: 'Reviews' },
  { href: '/kpis', label: 'KPIs' },
];

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const me = await requireOpsPage();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4">
          <Link href="/queue" className="font-semibold text-primary">
            Holiday Tribe <span className="text-avni-ink">Ops</span>
          </Link>
          <nav className="flex gap-1 text-sm">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className="rounded-md px-3 py-1.5 text-ink-muted hover:bg-bg hover:text-ink"
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="text-ink-muted">
              {me.name} · {me.role}
            </span>
            <SignOut />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4">{children}</main>
    </div>
  );
}
