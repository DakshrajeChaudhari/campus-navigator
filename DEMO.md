# Demo script (about 45 seconds)

Use demo mode with `ADMIN_SECRET` configured locally and no Supabase credentials. The app displays a demo-mode notice; reports reset when the server restarts. Use `<ADMIN_SECRET>` as a placeholder in this script and enter your own local value during the demo.

1. **Open the home page.** At `/`, keep **Main Gate → Main Library** and **Wheelchair** selected. The open route uses the Library Lift (about 265 m in the current seed data).
2. **Submit a report.** Under **Report an Obstacle**, choose **Library Lift** and **Lift / Elevator Outage**. Enter `Library lift out of service` and `The lift is not working today.`, then click **Submit Obstacle Report**. Confirm the Pending message.
3. **Verify as admin.** Open `/admin`, enter `<ADMIN_SECRET>`, click **Sign In**, and click **Verify & Block Path** on that Pending report.
4. **Check the reroute.** Return to `/` and click **Find Accessible Route**. The map marks the lift blocked; the wheelchair route uses Library Ramp Entrance (about 310 m in the current seed data) and the results explain the avoided obstacle.

Only verified reports affect routes. Rejecting the report leaves the path open; marking a verified report as fixed resolves it and opens the path again unless another verified report still affects the same segment.
