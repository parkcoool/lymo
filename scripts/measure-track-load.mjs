import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

// Measure the cold provider path in fresh processes. Provider and database
// responses are fixtures. Nothing leaves this machine.
const cwd = resolve(process.argv[2] ?? ".", "apps/functions");
function sample() {
  const source = `
    (async () => {
      const start = performance.now();
      require("./");
      const path = "./lib/apps/functions/src/";
      const db = require("firebase-admin").firestore();
      db.collection = () => ({
        doc: () => ({ get: async () => ({ data: () => undefined }), set: async () => {} }),
        where() { return this; }, select() { return this; }, limit() { return this; }, get: async () => ({ docs: [] }),
      });
      db.runTransaction = fn => fn({ get: ref => ref.get(), create() {}, set() {} });
      const input = { title: "First Light", artist: "Fixture", durationInSeconds: 60 };
      const syncedLyrics = "[00:01.00]가상의 첫 번째 줄";
      global.fetch = async url => {
        const { hostname } = new URL(url);
        if (hostname === "accounts.spotify.com") return Response.json({ access_token: "demo", expires_in: 3600 });
        if (hostname === "api.spotify.com") return new Response(null, { status: 403 });
        if (hostname === "lrclib.net") return Response.json([{
          name: input.title, artistName: input.artist, albumName: "Demo", duration: 60, syncedLyrics,
        }]);
        throw new Error("Unexpected network request");
      };
      const { retrieveTrack } = require(path + "domains/track/flows/retrieveTrack/flow");
      const result = await retrieveTrack(input);
      const elapsedMs = performance.now() - start;
      if (!result.success || result.data.data.lyrics.lrclib.length !== 1) throw new Error("Fixture did not match");
      console.log(JSON.stringify({
        elapsedMs, rss: process.memoryUsage().rss / 2 ** 20,
        modules: Object.keys(require.cache).length, genkit: !!require.cache[require.resolve("genkit")],
      }));
    })().catch(e => { console.error(e.name); process.exitCode = 1; });
  `;
  const stdout = execFileSync(process.execPath, ["-e", source], {
    cwd, timeout: 30_000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    env: {
      PATH: process.env.PATH, FUNCTIONS_EMULATOR: "true", FIRESTORE_EMULATOR_HOST: "127.0.0.1:1",
      GCLOUD_PROJECT: "local-lymo-benchmark", SPOTIFY_CLIENT_SECRET: "demo",
    },
  });
  return JSON.parse(stdout.trim().split("\n").at(-1));
}

sample();
const samples = Array.from({ length: 9 }, sample);
assert.equal(new Set(samples.map(x => x.genkit)).size, 1);
const median = key => samples.map(x => x[key]).sort((a, b) => a - b)[4];
console.log(JSON.stringify({
  node: process.version, platform: process.platform, arch: process.arch,
  samples: samples.length, medianLoadMs: Math.round(median("elapsedMs")),
  medianRssMiB: Math.round(median("rss")), modules: median("modules"), loadedGenkit: samples[0].genkit,
  loadMs: samples.map(x => Math.round(x.elapsedMs)),
}, null, 2));
