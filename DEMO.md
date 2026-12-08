# Demo Script (Under 1 Minute)

1. **Baseline Wheelchair Route (0:00–0:10)**
   - Open `/`.
   - Confirm `Start Location = Main Gate`, `Destination = Main Library`, `Accessibility Profile = Wheelchair`.
   - Observe the route uses **Library Lift** (285 m, +25 m detour vs. 260 m standard stairs baseline).

2. **Report an Obstacle (0:10–0:25)**
   - In **Report an Obstacle**, select **Library Lift**, category **Lift / Elevator Outage**, summary `"Library lift out of service"`, details `"Elevator doors stuck on ground floor"`.
   - Click **Submit Obstacle Report**. Note the confirmation that the report is **Pending** admin verification.

3. **Admin Login & Verification (0:25–0:40)**
   - Navigate to `/admin`, enter `ADMIN_SECRET`, and click **Sign In**.
   - Locate `"Library lift out of service"` in the Pending queue and click **Verify & Block Path**.
   - Observe the report status changes to `verified` (and repeated reports appear in **Accessibility Hotspots**).

4. **Accessible Reroute & Detour Impact (0:40–0:55)**
   - Return to `/` and click **Find Accessible Route** (Wheelchair, Main Gate -> Main Library).
   - Observe the SVG map now shows **Library Lift** with a dashed red `X`, and the route detours via **Library Ramp Entrance** (310 m, **+50 m / +19%** detour impact) with the explanation: **`Avoided Library Lift: out of service`**.
