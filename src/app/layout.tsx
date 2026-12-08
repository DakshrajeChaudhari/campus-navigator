import type { Metadata } from 'next';
import Link from 'next/link';
import Script from 'next/script';
import { headers } from 'next/headers';
import { SiteNavigation } from '@/components/SiteNavigation';
import './globals.css';

export const metadata: Metadata = {
  title: 'Accessible Campus Navigator',
  description:
    'Live accessible campus routing around verified obstacles, tailored to your mobility or vision profile.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const bootstrapScript = "document.documentElement.dataset.jsEnabled = 'true';";
  return (
    <html lang="en">
      <body>
        <Script id="acn-nonce-bootstrap" nonce={nonce} strategy="beforeInteractive">{bootstrapScript}</Script>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="header-inner">
            <Link href="/" className="brand">
              <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 36 12v16L20 37 4 28V12L20 3Z" fill="currentColor"/><path d="M12 22h6l4-8 6 12h-6" fill="none" stroke="var(--surface)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg>
              <span>Accessible Campus Navigator</span>
            </Link>
            <SiteNavigation />
          </div>
        </header>
        <main id="main-content" className="container">
          {children}
        </main>
        <footer className="site-footer"><div className="footer-inner"><span>Accessible Campus Navigator</span><span>Clear paths. Confident journeys.</span></div></footer>
      </body>
    </html>
  );
}
