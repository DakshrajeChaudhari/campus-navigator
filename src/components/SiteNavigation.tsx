'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Renders the shared site header and current-page navigation indicator. */
export function SiteNavigation() {
  const pathname = usePathname();
  return <nav aria-label="Primary navigation" className="nav-links">
    <Link href="/" className="nav-link" aria-current={pathname === '/' ? 'page' : undefined}>Route Navigator</Link>
    <Link href="/admin" className="nav-link" aria-current={pathname.startsWith('/admin') ? 'page' : undefined}>Admin Dashboard</Link>
  </nav>;
}
