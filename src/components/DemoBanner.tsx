import { DEMO_MODE_BANNER_TEXT } from '@/config/constants';

interface DemoBannerProps {
  demoMode: boolean;
}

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
