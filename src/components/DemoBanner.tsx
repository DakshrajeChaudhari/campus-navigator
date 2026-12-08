import { DEMO_MODE_BANNER_TEXT } from '@/config/constants';

interface DemoBannerProps {
  demoMode: boolean;
}

/** Displays a clear notice when changes are stored only in process memory. */
export function DemoBanner({ demoMode }: DemoBannerProps) {
  if (!demoMode) {
    return null;
  }

  return (
    <div className="demo-banner" role="status" aria-live="polite">
      {DEMO_MODE_BANNER_TEXT}
    </div>
  );
}
