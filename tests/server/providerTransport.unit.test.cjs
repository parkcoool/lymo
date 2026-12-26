const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { test } = require("node:test");

const built = "../../apps/functions/lib/apps/functions/src";
const fromFunctions = createRequire(require.resolve("../../apps/functions/package.json"));
const { GoogleAuth } = createRequire(fromFunctions.resolve("@genkit-ai/google-genai"))("google-auth-library");
const { modelName } = require(built + "/config/aiModels");
const { resolveGroundedClaims } = require(built + "/shared/utils/groundedClaims");

const projectId = "lymo-vertex-transport-test";
const fakeToken = "fixture-oauth-token";
const interactionPath = `/v1beta1/projects/${projectId}/locations/global/interactions`;
const models = [
  { task: "lyricTranslations", name: "gemini-3.8-flash", search: false },
  { task: "wordNotes", name: "gemini-3.8-flash", search: false },
  { task: "overview", name: "gemini-3.8-flash", search: true },
  { task: "sectionNotes", name: "gemini-3.8-flash", search: false },
  { task: "sectionBreaks", name: "gemini-3.5-flash-lite", search: false },
  { task: "notification", name: "gemini-3.5-flash-lite", search: true },
];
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
const annotations = [{ type: "url_citation", url: source, start_index: firstByte, end_index: lastByte }];

// Load the deployed configuration with a fake project and no environment credential files.
process.env.FUNCTIONS_EMULATOR = "true";
process.env.GCLOUD_PROJECT = projectId;
process.env.GOOGLE_CLOUD_PROJECT = projectId;
delete process.env.FIREBASE_CONFIG;
delete process.env.GCLOUD_SERVICE_ACCOUNT_CREDS;
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

function configuredAi(t) {
  t.mock.method(fromFunctions("dotenv"), "config", () => ({ parsed: {} }));
  const path = require.resolve(built + "/config/genkit");
  delete require.cache[path];
  t.after(() => { delete require.cache[path]; });
  return require(path).default;
}

function transport(t, verify, reply) {
  return t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://aiplatform.googleapis.com");
    assert.equal(url.search, "");
    assert.equal(init.method, "POST");
    const headers = new Headers(init.headers);
    assert.equal(headers.get("authorization"), `Bearer ${fakeToken}`);
    assert.equal(headers.has("x-goog-api-key"), false);
    assert.equal(headers.get("x-goog-user-project"), projectId);
    assert.equal(headers.get("api-revision"), "2026-05-20");
    verify(url, JSON.parse(init.body));
    return Response.json(reply);
  });
}

function interaction(withSources) {
  return {
    id: "fixture-interaction",
    status: "completed",
    steps: [{
      type: "model_output",
      content: [{ type: "text", text: bodyText, ...(withSources ? { annotations } : {}) }],
    }],
  };
}

for (const { task, name, search } of models) {
  test(`${task} uses global Vertex OAuth with ${name}`, async (t) => {
    const auth = t.mock.method(GoogleAuth.prototype, "getAccessToken", async () => fakeToken);
    const fetchFixture = transport(t, (url, body) => {
      assert.equal(url.pathname, interactionPath);
      assert.equal(body.model, name);
      assert.equal(body.store, false);
      assert.deepEqual(body.tools, search ? [{ type: "google_search" }] : undefined);
      const format = [body.response_format].flat()[0];
      assert.equal(format.type, "text");
      assert.equal(format.mime_type, "application/json");
      assert.equal(format.schema.type, "object");
      assert.deepEqual(format.schema.required, ["claims"]);
      assert.equal(format.schema.properties.claims.items.type, "string");
    }, interaction(search));

    const response = await configuredAi(t).generate({
      model: modelName(task),
      prompt: "Return the release facts.",
      ...(search ? { config: { googleSearchRetrieval: {} } } : {}),
      output: { format: "json", jsonSchema: schema },
    });

    assert.equal(auth.mock.callCount(), 1);
    assert.equal(fetchFixture.mock.callCount(), 1);
    assert.deepEqual(response.output, payload);
    if (search) {
      assert.deepEqual(response.custom.steps[0].content[0].annotations, annotations);
      assert.deepEqual(resolveGroundedClaims([claim], response.custom), [
        { claim, sources: [{ url: source }] },
      ]);
    }
  });
}

test("Vertex search-only retry sends no enforced JSON schema", async (t) => {
  t.mock.method(GoogleAuth.prototype, "getAccessToken", async () => fakeToken);
  const fetchFixture = transport(t, (url, body) => {
    assert.equal(url.pathname, interactionPath);
    assert.equal(body.model, "gemini-3.8-flash");
    assert.deepEqual(body.tools, [{ type: "google_search" }]);
    assert.equal(body.response_format, undefined);
  }, interaction(true));
  const response = await configuredAi(t).generate({
    model: modelName("overview"),
    prompt: "Return the release facts as JSON.",
    config: { googleSearchRetrieval: {} },
  });
  assert.equal(fetchFixture.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(response.text), payload);
});

test("OAuth failure stops before contacting the model", async (t) => {
  const auth = t.mock.method(GoogleAuth.prototype, "getAccessToken", async () => {
    throw new Error("fixture credentials unavailable");
  });
  const fetchFixture = t.mock.method(globalThis, "fetch", async () => assert.fail("Transport ran without access credentials"));

  await assert.rejects(configuredAi(t).generate({
    model: modelName("notification"),
    prompt: "Write a notification.",
  }));
  assert.equal(auth.mock.callCount(), 1);
  assert.equal(fetchFixture.mock.callCount(), 0);
});

test("the one-shot opening matches the installed Vertex adapter's request format", async t => {
  const { openingBody } = require(built + "/domains/story/flows/generateOpening/flow");
  const body = openingBody({ language: "ko", lyrics: [{ text: "테스트용 한 줄", start: 0, end: 9 }] });
  t.mock.method(GoogleAuth.prototype, "getAccessToken", async () => fakeToken);
  const fixture = transport(t, (url, generated) => {
    assert.equal(url.pathname, interactionPath);
    assert.deepEqual({ stream: false, ...body }, generated);
  }, interaction(false));
  await configuredAi(t).generate({
    model: modelName("sectionBreaks"),
    system: body.system_instruction,
    prompt: body.input[0].content[0].text,
    config: { maxOutputTokens: 256, thinkingConfig: { thinkingLevel: "MINIMAL" } },
  });
  assert.equal(fixture.mock.callCount(), 1);
});
