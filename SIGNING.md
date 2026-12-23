# Permanent signing key (do this once)

Android only installs an update over an existing app when both are signed with
the same key. The build reads that key from two repository secrets.

1. In a GitHub Codespace (works from a phone browser) or any terminal with Java, run:

   ```sh
   bash make_key.sh
   ```

2. Open the repository **Settings → Secrets and variables → Actions** and create
   `KEYSTORE_BASE64` and `KEYSTORE_PASSWORD` with the contents of the two files.
3. Keep both values somewhere safe and private (a password manager), then delete
   the Codespace. Never commit them. If they are lost, every user has to
   uninstall before updating.

Until both secrets exist, builds on `main` stop with an error and publish nothing.

The first APK signed with this key cannot install over an older one: uninstall
the app once. That erases saved deviations, the realtime API key and settings.
