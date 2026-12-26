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

for (const file of list("docs/assets", ".png")) {
  assert.ok(images.has(file.replaceAll("/", sep)), "Unused screenshot " + file);
  const data = readFileSync(resolve(root, file));
  assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", file);
  const expected = file.endsWith("icon.png") ? [160, 160] : [720, 1600];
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

// The portfolio follows the verified release, even while a new version is in development.
const release = html.match(/id="release-proof">[^<]*?(\d+\.\d+\.\d+\(\d+\))/)?.[1];
assert.ok(release && read("docs/verification.md").includes(release), "Check release evidence");
execFileSync(process.execPath, ["--check", "docs/portfolio.js"], { cwd: root });
console.log("Checked", files.length, "documents,", links, "local links,", images.size, "images,", videos.size,
  "videos and benchmark data for", release);
