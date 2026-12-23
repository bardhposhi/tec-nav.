#!/usr/bin/env bash
# Creates the signing key outside the repository (see SIGNING.md). Run once.
set -euo pipefail
dir="$HOME/tecnav-key"
if [ -e "$dir/tecnav.jks" ]; then
  echo "A key already exists in $dir - nothing changed."
else
  mkdir -p "$dir"
  chmod 700 "$dir"
  pass=$(openssl rand -hex 24)
  keytool -genkeypair -keystore "$dir/tecnav.jks" -alias tecnav -keyalg RSA -keysize 3072 \
    -validity 10000 -storepass "$pass" -keypass "$pass" -dname "CN=TEC Nav"
  printf '%s' "$pass" > "$dir/KEYSTORE_PASSWORD.txt"
  base64 -w0 "$dir/tecnav.jks" > "$dir/KEYSTORE_BASE64.txt"
fi
echo "Copy each file into the repository secret with the same name (without .txt):"
echo "  $dir/KEYSTORE_PASSWORD.txt"
echo "  $dir/KEYSTORE_BASE64.txt"
# opens both files in the Codespaces editor, where they are easy to copy
if command -v code >/dev/null; then code "$dir/KEYSTORE_PASSWORD.txt" "$dir/KEYSTORE_BASE64.txt" || true; fi
