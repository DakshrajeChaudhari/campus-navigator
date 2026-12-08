import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Facilities Admin | Accessible Campus Navigator' };

/** Wraps admin routes in their route-specific metadata layout. */
export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
