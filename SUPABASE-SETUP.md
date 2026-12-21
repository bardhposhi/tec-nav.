# Community road reports

Shared reports require a Supabase project. Without it, the app keeps reports on
the current phone only.

1. Create a Supabase project and open **SQL Editor**.
2. Run the contents of `supabase-setup.sql`.
3. In **Authentication → Sign In / Providers**, enable anonymous sign-ins.
4. Copy the project URL and the project's **publishable** (or legacy `anon`)
   key into `reports-config.js`.
5. Rebuild and install the APK. Never put a `service_role` or secret key in
   `reports-config.js` or in the APK.

Reports are attached to the current GPS position and automatically expire:
traffic after 30 minutes, roadworks after 12 hours, police/radar reports after
1 hour, and accidents/road hazards after 2 hours.
