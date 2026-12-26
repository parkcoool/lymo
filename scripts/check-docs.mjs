import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(resolve(root, file), "utf8");
const list = (dir, suffix) => readdirSync(resolve(root, dir), { recursive: true })
  .filter(name => name.endsWith(suffix)).map(name => dir + "/" + name);
const html = read("docs/portfolio.html");
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(ids.length, new Set(ids).size, "Duplicate HTML ids");
const files = [
  "README.md", ...list("docs", ".md"), ...list("tests/android", ".md"), "docs/portfolio.html",
];

let links = 0;
const images = new Set();
const videos = new Set();
for (const file of files) {
  const source = read(file).replace(/^\x60\x60\x60[^]*?^\x60\x60\x60/gm, "");
  const refs = [
    ...source.matchAll(/\[[^\]\n]+\]\(([^\s)]+)\)/g),
    ...source.matchAll(/\b(?:src|href)="([^"]+)"/g),
  ];
  for (const [, href] of refs) {
    if (href.startsWith("https://")) continue;
    const [name, fragment] = href.split("#");
    const target = name ? resolve(root, dirname(file), decodeURIComponent(name)) : resolve(root, file);
    const local = relative(root, target);
    const label = file + " → " + href;
    assert.ok(local !== ".." && !local.startsWith(".." + sep) && existsSync(target), label);
    if (local.endsWith("portfolio.html") && fragment) assert.ok(ids.includes(fragment), label);
    if (local.endsWith(".png")) images.add(local);
    if (local.endsWith(".mp4")) videos.add(local);
    links++;
  }
  for (const [tag] of source.matchAll(/<img\b[^>]*>/g)) {
    assert.match(tag, /\balt="[^"]*"/, file + " has an image without alt text");
  }
}

for (const file of list("docs/assets", ".mp4")) {
  assert.ok(videos.has(file.replaceAll("/", sep)), "Unused demo " + file);
  const data = readFileSync(resolve(root, file));
  assert.equal(data.toString("ascii", 4, 8), "ftyp", file);
  assert.ok(data.includes("moov") && data.includes("mdat"), "Missing movie data " + file);
}

for (const file of [...list("docs/assets", ".png"), ...list("docs/evidence", ".png")]) {
  assert.ok(images.has(file.replaceAll("/", sep)), "Unused screenshot " + file);
  const data = readFileSync(resolve(root, file));
  assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", file);
  const expected = file.startsWith("docs/evidence/") ? [278, 602] :
    file.startsWith("docs/assets/v1.1/") ? [1080, 2340] :
      file.endsWith("icon.png") ? [160, 160] : [720, 1600];
  assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], expected, file);
}

const evidence = JSON.parse(read("docs/evidence/functions-load.json"));
for (const pair of [evidence, evidence.repeat]) {
  for (const record of [pair.baseline, pair.candidate]) {
    assert.match(record.revision, /^[a-f0-9]{40}$/);
    assert.equal(record.loadMs.length, record.samples);
    assert.equal(record.samples, 9);
    assert.equal(record.loadMs.toSorted((a, b) => a - b)[4], record.medianLoadMs);
    assert.equal(record.handlers, 11);
  }
}
for (const record of [evidence.baseline, evidence.candidate]) {
  const ms = record.medianLoadMs + "ms";
  const rss = record.medianRssMiB + "MiB";
  assert.ok(read("README.md").includes(ms), "Check README measurement " + ms);
  for (const text of [read("docs/portfolio.md"), html]) {
    assert.ok(text.includes(ms) && text.includes(rss), "Check portfolio data " + ms + ", " + rss);
  }
}

const verification = read("docs/verification.md");
const android = JSON.parse(read("docs/evidence/android-1.1.json"));
assert.deepEqual(android.builds.map(b => b.versionCode), [75, 77]);
const rows = verification.split("\n").filter(line => line.startsWith("| "));
function checkCell(title, index, value) {
  const row = rows.find(line => line.startsWith("| " + title + " |"));
  assert.ok(row, "Missing Android measurement " + title);
  assert.equal(row.split("|")[index + 2].trim(), value, title);
}
for (const [i, build] of android.builds.entries()) {
  assert.match(build.sha256, /^[a-f0-9]{64}$/);
  const fmt = n => n.toLocaleString("en-US");
  const median = values => {
    assert.equal(values.length, 10);
    assert.ok(values.every(x => Number.isSafeInteger(x) && x > 0));
    const sorted = values.toSorted((a, b) => a - b);
    return (sorted[4] + sorted[5]) / 2;
  };
  checkCell("Play가 예상한 새 설치 다운로드", i, fmt(build.playEstimateMB) + "MB");
  checkCell("개발자가 올린 전체 번들", i, fmt(build.bundleBytes) + "바이트");
  checkCell("번들 내부 DEX 원본 합계", i, fmt(build.dexBytes) + "바이트");
  checkCell("Android 시작 시간 중앙값", i, median(build.totalMs) + "ms");
  checkCell("홈에 달이 나타날 때까지 중앙값", i, median(build.moonMs) + "ms");
  checkCell("해석 미리 보기 버튼까지 중앙값", i, median(build.previewMs) + "ms");
  checkCell("시작 직후 앱 메모리 PSS 중앙값", i, fmt(median(build.pssKB)) + "KB");
}

const track = JSON.parse(read("docs/evidence/track-load.json"));
for (const sample of [track.baseline, track.candidate]) {
  assert.match(sample.revision, /^[a-f0-9]{40}$/);
  assert.equal(sample.loadMs.length, sample.samples);
  assert.equal(sample.samples, 9);
  assert.equal(sample.loadMs.toSorted((a, b) => a - b)[4], sample.medianLoadMs);
  for (const text of [verification, read("docs/portfolio.md")]) {
    assert.ok(text.includes(sample.medianLoadMs + "ms"), "Track load median out of sync");
  }
}

const visibility = JSON.parse(read("docs/evidence/first-visible.json"));
assert.match(visibility.serverRevision, /^[a-f0-9]{40}$/);
assert.ok(verification.includes(visibility.serverRevision));
assert.equal(visibility.goalMs, 10_000);
assert.ok(visibility.samples.length >= 2);
for (const sample of visibility.samples) {
  const [start, end] = sample.firstVisibleSampleMs;
  assert.ok(start >= 0 && end >= start);
  assert.equal(sample.visibleByMs, end);
  const row = verification.split("\n").find(line => line.startsWith("| 1.") &&
    line.includes(`(${sample.versionCode})`) && line.includes((end / 1000).toFixed(3) + "초"));
  assert.ok(row, "Missing first visible sample for Android " + sample.versionCode);
  for (const ms of [sample.trackDurationMs, sample.openingDurationMs, sample.savedMs]) {
    assert.ok(row.includes((ms / 1000).toFixed(3) + "초"), "Check timing " + ms);
  }
  if (end > visibility.goalMs) assert.ok(row.includes("미달"), "Flag missed first visible goal");
}

// The portfolio follows the verified release, even while a new version is in development.
const release = html.match(/id="release-proof">[^<]*?(\d+\.\d+\.\d+\(\d+\))/)?.[1];
assert.ok(release && verification.includes(release), "Check release evidence");
execFileSync(process.execPath, ["--check", "docs/portfolio.js"], { cwd: root });
console.log("Checked", files.length, "documents,", links, "local links,", images.size, "images,", videos.size,
  "videos and benchmark data for", release);
