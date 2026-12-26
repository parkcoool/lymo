// Never use a blanket Functions deployment. The production project still serves older clients.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const options = {
  list: { type: "boolean" },
  prepare: { type: "boolean" },
  project: { type: "string" },
};
const { values: { project, prepare, list } } = parseArgs({ options });
const initial = ["retrieveTrackV2", "retrieveTrackNotiV2", "backfillTrackSummaries", "syncTrackSummary"];
const endpoints = [
  ...initial, "requestStory", "processStoryRequest", "setFavorite", "recordStoryView", "createReaction",
  "maintainStoryRequests", "cleanExpiredServerData", "listFavorites", "searchCatalog", "openCatalogTrack", "reportStory",
];
const targets = (prepare ? initial : endpoints).map(name => "functions:default:" + name).join(",");

if (list) {
  console.log(targets);
} else {
  if (!project || !/^[a-z][a-z0-9-]+$/.test(project)) {
    throw new Error("Pass --project followed by the Firebase project ID.");
  }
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
