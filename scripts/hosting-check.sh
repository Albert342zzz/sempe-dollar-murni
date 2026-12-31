#!/usr/bin/env bash
# Installs, builds and starts the app like the hosting does. CI runs this in a
# container with the same old Linux (glibc 2.28), where some ready-made
# programs don't work. Needs DATABASE_URL (an empty MariaDB database),
# AUTH_SECRET and NEXT_PUBLIC_SITE_URL.
set -euo pipefail

ldd --version | sed -n 1p
curl -fsSL "https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt" -o /tmp/sums
file=$(grep -o 'node-v22[0-9.]*-linux-x64.tar.gz' /tmp/sums)
curl -fsSL "https://nodejs.org/dist/latest-v22.x/$file" -o "/tmp/$file"
(cd /tmp && grep "$file" sums | sha256sum -c -)
mkdir -p /opt/node && tar -xzf "/tmp/$file" -C /opt/node --strip-components=1
export PATH="/opt/node/bin:$PATH"
npm install -g "pnpm@$PNPM_VERSION" >/dev/null

# A copy, so nothing made for another Linux is left in it.
mkdir /tmp/app && tar -C /src --exclude=./node_modules --exclude=./.next -cf - . | tar -C /tmp/app -xf -
cd /tmp/app

pnpm install
pnpm run build
pnpm exec prisma migrate status

# Images (gallery, photo of a nota) are made with sharp.
node -e 'require("sharp")({create:{width:40,height:40,channels:3,background:"red"}}).webp().toBuffer().then((b)=>console.log("sharp works,",b.length,"bytes"))'

pnpm start -p 3100 >/tmp/server.log 2>&1 &
trap 'echo "--- server log"; cat /tmp/server.log' EXIT
for _ in $(seq 30); do curl -fs -o /dev/null http://127.0.0.1:3100/login && break; sleep 1; done
for page in / /product /gallery /about /contact /login /opengraph-image; do
  code=$(curl -s -o /tmp/page -w '%{http_code}' "http://127.0.0.1:3100$page")
  echo "$code $page ($(wc -c </tmp/page) bytes)"
  [ "$code" = 200 ]
done
# Not signed in: to the login page, and no data.
[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/admin)" = 307 ]
[ "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/api/admin/reminders)" = 401 ]
echo "The app installs, builds and runs like on the hosting."
