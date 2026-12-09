const assert = require("node:assert/strict");
const { test } = require("node:test");

const { resolveGroundedClaims } = require("../../apps/functions/lib/apps/functions/src/shared/utils/groundedClaims.js");

const reliable = "https://example.test/archive";
const fox = "이 곡은 \"여우\" 이야기에서 시작됐어요.";
const unknown = "이 곡은 영화에 쓰였어요.";

function interaction(text, annotations, extra = []) {
  return { steps: [...extra, { type: "model_output", content: [{ type: "text", text, annotations }] }] };
}

function annotation(text, excerpt, url = reliable) {
  const at = text.indexOf(excerpt);
  assert.ok(at >= 0);
  return {
    type: "url_citation",
    start_index: Buffer.byteLength(text.slice(0, at)),
    end_index: Buffer.byteLength(text.slice(0, at + excerpt.length)),
    url,
    title: "박물관",
  };
}

test("Interactions citations cover the full escaped JSON claim at UTF-8 byte offsets", () => {
  const text = JSON.stringify({ claims: [fox, unknown], fabricatedUrl: "https://fabricated.test/article" });
  const encoded = JSON.stringify(fox).slice(1, -1);
  const citations = [annotation(text, encoded), annotation(text, encoded)];
  assert.deepEqual(resolveGroundedClaims([fox, unknown, fox], interaction(text, citations)), [
    { claim: fox, sources: [{ url: reliable, title: "박물관" }] },
  ]);
});

test("partial citations, offsets inside characters and non-HTTPS sources are ignored", () => {
  const text = JSON.stringify({ claims: [fox] });
  const encoded = JSON.stringify(fox).slice(1, -1);
  const exact = annotation(text, encoded);
  const malformed = [
    annotation(text, "이 곡은"),
    { ...exact, start_index: exact.start_index + 1 },
    { ...exact, end_index: exact.end_index + 999 },
    { ...exact, start_index: undefined },
    { ...exact, url: "http://example.test/archive" },
    { ...exact, url: "https://user@example.test/archive" },
  ];
  const thought = { type: "thought", summary: [{ type: "text", text, annotations: [exact] }] };
  assert.deepEqual(resolveGroundedClaims([fox], interaction(text, malformed, [thought])), []);
});

test("GenerateContent sources must point to a valid chunk and the right output part", () => {
  const text = fox + " " + unknown;
  const raw = {
    candidates: [{
      content: { parts: [{ text: "Internal thought", thought: true }, { text }] },
      groundingMetadata: {
        groundingChunks: [
          { web: { uri: reliable, title: "박물관" } },
          { web: { uri: "javascript:alert(1)" } },
        ],
        groundingSupports: [
          {
            segment: { partIndex: 1, startIndex: 0, endIndex: Buffer.byteLength(fox), text: fox },
            groundingChunkIndices: [0, 1, -1, 40, "0"],
          },
          {
            segment: { partIndex: 1, startIndex: Buffer.byteLength(fox + " "), endIndex: Buffer.byteLength(text), text: fox },
            groundingChunkIndices: [0],
          },
        ],
      },
    }],
  };
  assert.deepEqual(resolveGroundedClaims([fox, unknown], raw), [
    { claim: fox, sources: [{ url: reliable, title: "박물관" }] },
  ]);
});

test("oversized grounding input is bounded without discarding a normal citation", () => {
  const exact = annotation(fox, fox);
  const oversizedUrl = { ...exact, url: "https://example.test/" + "a".repeat(4_096) };
  const oversizedTitle = { ...exact, title: "A".repeat(300) };
  assert.deepEqual(resolveGroundedClaims([fox], interaction(fox, [oversizedUrl, oversizedTitle])), [
    { claim: fox, sources: [{ url: reliable, title: "A".repeat(240) }] },
  ]);
  const hugeText = "가".repeat(64_001) + fox;
  assert.deepEqual(resolveGroundedClaims([fox], interaction(hugeText, [annotation(hugeText, fox)])), []);
  assert.deepEqual(resolveGroundedClaims([fox], interaction(fox, [...Array(128).fill(null), exact])), []);
});
