import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = new URL("../docs/", import.meta.url);
const out = new URL("../dist/", import.meta.url);
const read = file => readFileSync(new URL(file, dir), "utf8");
const source = read("portfolio.html")
  .replace('<link rel="stylesheet" href="portfolio.css">', () => `<style>\n${read("portfolio.css")}</style>`)
  .replace('<script src="portfolio.js"></script>', () => `<script>\n${read("portfolio.js")}</script>`);
const result = source.replace(/src="(assets\/(?:v1\.1\/)?[a-z-]+\.(png|mp4))"/g, (_, file, extension) => {
  const type = extension === "mp4" ? "video/mp4" : "image/png";
  const data = readFileSync(new URL(file, dir)).toString("base64");
  return `src="data:${type};base64,${data}"`;
});
if (/\bsrc="(?!data:(?:image\/png|video\/mp4);base64,)|<link\b|@import|url\s*\(/i.test(result)) {
  throw new Error("Unexpected external asset in the standalone portfolio");
}
mkdirSync(out, { recursive: true });
const target = new URL("lymo-portfolio.html", out);
writeFileSync(target, result);
console.log(fileURLToPath(target));
