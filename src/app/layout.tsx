import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'Accessible Campus Navigator',
  description:
    'Live accessible campus routing around verified obstacles, tailored to your mobility or vision profile.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="header-inner">
            <Link href="/" className="brand">
              Accessible Campus Navigator
            </Link>
            <nav aria-label="Primary navigation" className="nav-links">
              <Link href="/" className="nav-link">
                Route Navigator
              </Link>
              <Link href="/admin" className="nav-link">
                Admin Dashboard
              </Link>
            </nav>
          </div>
        </header>
        <main id="main-content" className="container">
          {children}
        </main>
      </body>
    </html>
  );
}
