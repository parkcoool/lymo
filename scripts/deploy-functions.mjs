// Never use a blanket Functions deployment. The production project still serves older clients.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const options = {
  list: { type: "boolean" },
  prepare: { type: "boolean" },
  project: { type: "string" },
  verify: { type: "boolean" },
};
const { values: { project, prepare, list, verify } } = parseArgs({ options });
const initial = ["retrieveTrackV2", "retrieveTrackNotiV2", "backfillTrackSummaries", "syncTrackSummary"];
const endpoints = [
  ...initial, "requestStory", "processStoryRequest", "setFavorite", "recordStoryView", "createReaction",
  "maintainStoryRequests", "cleanExpiredServerData", "listFavorites", "searchCatalog", "openCatalogTrack", "reportStory",
];
const selected = prepare ? initial : endpoints;
const targets = selected.map(name => "functions:default:" + name).join(",");

if (list && verify) throw new Error("Use either --list or --verify.");
if (!list && (!project || !/^[a-z][a-z0-9-]+$/.test(project))) {
  throw new Error("Pass --project followed by the Firebase project ID.");
}

if (verify) {
  const inventory = JSON.parse(readFileSync(0, "utf8"));
  if (!Array.isArray(inventory)) throw new Error("Expected a Cloud Functions inventory.");
  const invalid = selected.filter(name => {
    const region = name === "processStoryRequest" ? process.env.LYMO_DATABASE_REGION ?? "us-central1" : "asia-northeast3";
    const resource = `projects/${project}/locations/${region}/functions/${name}`;
    const matches = inventory.filter(row => row.name === resource);
    const fn = matches[0];
    return matches.length !== 1 || fn.environment !== "GEN_2" || fn.state !== "ACTIVE" ||
      !fn.serviceConfig?.revision?.trim();
  });
  if (invalid.length) throw new Error("Missing or inactive Firebase functions: " + invalid.join(", "));
  console.log(`Verified ${selected.length} active Firebase functions with deployed revisions.`);
} else if (list) {
  console.log(targets);
} else {
  const require = createRequire(import.meta.url);
  const result = spawnSync(process.execPath, [
    require.resolve("firebase-tools/lib/bin/firebase.js"), "deploy",
    "--project", project, "--only", targets, "--non-interactive",
  ], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
