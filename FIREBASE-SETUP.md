# Firebase community road reports

The app uses Firebase Authentication (anonymous sign-in) and Cloud Firestore.
The Firebase project ID from the provided project screen is already set in
`reports-config.js`.

## Configure Firebase

1. Open the **Tec-Nav-Community** project in Firebase Console.
2. Open **Build → Authentication → Sign-in method** and enable **Anonymous**.
3. Open **Build → Firestore Database** and create a database. Choose a nearby
   region; keep production mode if asked.
4. In Firestore, open **Rules**, replace the rules with `firestore.rules`, and
   publish them.
5. Open **Project settings** (gear icon) → **General** → **Your apps**. If no
   web app is registered, click `</>` to add one. Register it without enabling
   Firebase Hosting.
6. Copy the `apiKey` value from the Firebase web app configuration and add it
   as `firebaseApiKey` in `reports-config.js`. Do not use a service-account
   key or Admin SDK credentials in the app.
7. Rebuild and install the APK. Until the API key is configured, reports stay
   on the current phone.

The Firebase web API key identifies the project; Firestore rules and anonymous
authentication control access. Reports expire in the app after 30 minutes for
traffic, 12 hours for roadworks, 1 hour for police/radar reports, and 2 hours
for accidents/road hazards.

Each account can send one report per minute, and reports do not store who sent
them. **Whenever `firestore.rules` changes, publish it again (step 4).** APKs
built before this rule change cannot send reports once it is published.
