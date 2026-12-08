interface CampusStatus {
  activeVerifiedObstacles: number;
  pendingReports: number;
}

/** Presents the campus workflow and a text-accessible summary of current reports. */
export function CampusIntro({ status }: { status: CampusStatus }) {
  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <p className="eyebrow">CAMPUS ACCESSIBILITY, AT A GLANCE</p>
        <h1 id="hero-title">Get there with confidence.</h1>
        <p>Plan a route that reflects the paths people can use today.</p>
        <ol className="process-strip"><li><span>1</span>Report</li><li><span>2</span>Verify</li><li><span>3</span>Reroute</li></ol>
      </section>
      <section className="status-strip" aria-label="Campus status">
        <strong>{status.activeVerifiedObstacles === 0 ? '✓ All paths open' : `⛔ ${status.activeVerifiedObstacles} active verified obstacle${status.activeVerifiedObstacles === 1 ? '' : 's'}`}</strong>
        <span aria-hidden="true">·</span>
        <span>{status.pendingReports} pending report{status.pendingReports === 1 ? '' : 's'}</span>
        <span className="sr-only">Campus status: {status.activeVerifiedObstacles} active verified obstacles and {status.pendingReports} pending reports.</span>
      </section>
    </>
  );
}
