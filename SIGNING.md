# Permanent signing key (do this once)

Android only installs an update over an existing app when both are signed with
the same key. The build reads that key from two repository secrets.

1. In a terminal with Java (your computer or a GitHub Codespace), run:

   ```sh
   PASS=$(openssl rand -hex 24)
   keytool -genkeypair -keystore tecnav.jks -alias tecnav -keyalg RSA -keysize 3072 \
     -validity 10000 -storepass "$PASS" -keypass "$PASS" -dname "CN=TEC Nav"
   echo "KEYSTORE_PASSWORD: $PASS"
   echo "KEYSTORE_BASE64:"; base64 -w0 tecnav.jks; echo
   ```

2. Open the repository **Settings → Secrets and variables → Actions** and create
   `KEYSTORE_BASE64` and `KEYSTORE_PASSWORD` with those two values.
3. Keep `tecnav.jks` and the password somewhere safe and private. Never commit
   them. If they are lost, every user has to uninstall before updating.

Until both secrets exist, builds on `main` stop with an error and publish nothing.

The first APK signed with this key cannot install over an older one: uninstall
the app once. That erases saved deviations, the realtime API key and settings.
