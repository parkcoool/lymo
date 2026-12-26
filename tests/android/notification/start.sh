#!/usr/bin/env bash
# Run real handlers with one fixed model reply. Never change deployable files.
set -euo pipefail
cd "$(dirname "$0")/../../.."
root="$PWD"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/apps/functions"
cp database.rules.json firestore.rules firestore.indexes.json "$work/"
cp -R apps/functions/lib "$work/apps/functions/"
cp tests/android/notification/model.cjs "$work/apps/functions/"
ln -s "$root/node_modules" "$work/node_modules"
if [[ -d apps/functions/node_modules ]]; then
  ln -s "$root/apps/functions/node_modules" "$work/apps/functions/node_modules"
fi
printf '%s\n' 'SPOTIFY_CLIENT_SECRET=demo' > "$work/apps/functions/.secret.local"

node - "$work" <<'JS'
const { writeFileSync } = require("node:fs");
const target = process.argv[2];
const config = require("./firebase.json");
const pkg = require("./apps/functions/package.json");
delete config.functions[0].predeploy;
for (const key of ["auth", "functions", "database", "firestore"]) config.emulators[key].host = "127.0.0.1";
writeFileSync(target + "/firebase.json", JSON.stringify(config));
writeFileSync(target + "/apps/functions/package.json", JSON.stringify({ ...pkg, main: "model.cjs", scripts: {} }));
JS

cd "$work"
cli="$root/node_modules/.bin/firebase"
args=(--project demo-lymo --only auth,database,firestore,functions)
if [[ ${1:-} == --check ]]; then
  export LYMO_FIXTURE_ROOT="$root"
  # The model must observe two listeners on the same pending job before it replies.
  : > pending-joins.log
  "$cli" emulators:exec "${args[@]}" \
    'node "$LYMO_FIXTURE_ROOT/tests/android/seed.mjs" --notification && node "$LYMO_FIXTURE_ROOT/tests/android/notification/burst.mjs" fixture.log' \
    2>&1 | tee fixture.log
else
  "$cli" emulators:start "${args[@]}"
fi
