const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { test } = require("node:test");

const fromFunctions = createRequire(require.resolve("../../apps/functions/package.json"));
const { genkit } = fromFunctions("genkit");
const { googleAI, vertexAI } = fromFunctions("@genkit-ai/google-genai");

const providers = [
  {
    name: "Google AI",
    host: "generativelanguage.googleapis.com",
    plugin: () => googleAI({ apiKey: "fixture-google", store: false }),
    model: (name) => googleAI.model(name),
    interactionPath: /\/interactions$/,
  },
  {
    name: "Vertex AI Express",
    host: "aiplatform.googleapis.com",
    plugin: () => vertexAI({ apiKey: "fixture-vertex", store: false }),
    model: (name) => vertexAI.model(name),
    interactionPath: /\/locations\/global\/interactions$/,
  },
];
const models = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
const claim = "달빛 산책은 2009년에 발표됐어요.";
const payload = { claims: [claim] };
const bodyText = JSON.stringify(payload);
const schema = {
  type: "object",
  properties: { claims: { type: "array", items: { type: "string" } } },
  required: ["claims"],
};
const source = "https://example.test/record";
const firstByte = Buffer.byteLength(bodyText.slice(0, bodyText.indexOf(claim)));
const lastByte = firstByte + Buffer.byteLength(claim);

function transport(t, provider, verify, reply) {
  return t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    assert.equal(url.hostname, provider.host);
    assert.equal(init.method, "POST");
    verify(url, JSON.parse(init.body));
    return Response.json(reply);
  });
}

for (const provider of providers) {
  for (const name of models) {
    test(`Genkit serializes grounded structured output through ${provider.name} / ${name}`, async (t) => {
      const mock = {
        id: "fixture-interaction",
        status: "completed",
        steps: [{
          type: "model_output",
          content: [{
            type: "text",
            text: bodyText,
            annotations: [{ type: "url_citation", url: source, start_index: firstByte, end_index: lastByte }],
          }],
        }],
      };
      const fetchFixture = transport(t, provider, (url, body) => {
        assert.match(url.pathname, provider.interactionPath);
        assert.equal(body.model, name);
        assert.equal(body.store, false);
        assert.deepEqual(body.tools, [{ type: "google_search" }]);
        const format = [body.response_format].flat()[0];
        assert.equal(format.type, "text");
        assert.equal(format.mime_type, "application/json");
        assert.equal(format.schema.type, "object");
        assert.deepEqual(format.schema.required, ["claims"]);
        assert.equal(format.schema.properties.claims.items.type, "string");
      }, mock);

      const ai = genkit({ plugins: [provider.plugin()] });
      const response = await ai.generate({
        model: provider.model(name),
        prompt: "Return the release facts.",
        config: { googleSearchRetrieval: {} },
        output: { format: "json", jsonSchema: schema },
      });
      assert.equal(fetchFixture.mock.callCount(), 1);
      assert.deepEqual(response.output, payload);
      assert.deepEqual(response.custom.steps[0].content[0].annotations, mock.steps[0].content[0].annotations);
      assert.equal(response.raw.steps[0].type, "model_output");
    });
  }

  test(`Genkit exposes legacy GenerateContent grounding through ${provider.name}`, async (t) => {
    const metadata = {
      groundingChunks: [{ web: { uri: source, title: "Catalog" } }],
      groundingSupports: [{ segment: { startIndex: 0, endIndex: Buffer.byteLength(claim), text: claim }, groundingChunkIndices: [0] }],
    };
    const fetchFixture = transport(t, provider, (url, body) => {
      assert.match(url.pathname, /\/gemini-2\.5-flash:generateContent$/);
      assert.deepEqual(body.tools, [{ googleSearch: {} }]);
    }, {
      candidates: [{ content: { role: "model", parts: [{ text: claim }] }, finishReason: "STOP", groundingMetadata: metadata }],
    });
    const ai = genkit({ plugins: [provider.plugin()] });
    const response = await ai.generate({
      model: provider.model("gemini-2.5-flash"),
      prompt: "Find the release fact.",
      config: { googleSearchRetrieval: {} },
    });
    assert.equal(fetchFixture.mock.callCount(), 1);
    assert.equal(response.text, claim);
    assert.deepEqual(response.custom.candidates[0].groundingMetadata, metadata);
  });
}

test("Vertex retry keeps the search tool while removing the enforced JSON schema", async (t) => {
  const provider = providers[1];
  const fetchFixture = transport(t, provider, (url, body) => {
    assert.match(url.pathname, provider.interactionPath);
    assert.deepEqual(body.tools, [{ type: "google_search" }]);
    assert.equal(body.response_format, undefined);
  }, {
    status: "completed",
    steps: [{ type: "model_output", content: [{ type: "text", text: bodyText }] }],
  });
  const ai = genkit({ plugins: [provider.plugin()] });
  const response = await ai.generate({
    model: provider.model("gemini-3.8-flash"),
    prompt: "Return the release facts as JSON.",
    config: { googleSearchRetrieval: {} },
  });
  assert.equal(fetchFixture.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(response.text), payload);
});
