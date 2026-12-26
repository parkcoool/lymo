const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");

// The landing page runs before sign-in. Exercise its exact public REST contract.
async function request(path, method = "GET", body) {
  const url = new URL(path + ".json", "http://127.0.0.1:9000/");
  url.searchParams.set("ns", "demo-lymo-default-rtdb");
  const response = await fetch(url, {
    method,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  });
  await response.body?.cancel();
  return response.status;
}

const signup = { email: "hello+mobile@example.org", variant: "A", ts: 1 };
const visit = { type: "impression", variant: "B", ts: 1 };

test("the landing page can submit once but cannot read, edit or delete entries", async () => {
  for (const [collection, value] of [["stage0_waitlist", signup], ["stage0_events", visit]]) {
    const path = collection + "/" + randomUUID();
    assert.equal(await request(path, "PUT", value), 200);
    assert.equal(await request(path), 401);
    assert.equal(await request(collection), 401);
    assert.equal(await request(path, "PUT", { ...value, ts: 2 }), 401);
    assert.equal(await request(path, "PATCH", { variant: "B" }), 401);
    assert.equal(await request(path, "DELETE"), 401);
    assert.equal(await request(collection + "/" + randomUUID(), "PUT", { ...value, extra: true }), 401);
  }
  assert.equal(await request("stage0_events/" + randomUUID(), "PUT", { ...visit, type: "conversion" }), 200);
  assert.equal(await request("stage0_events/" + randomUUID(), "PUT", { ...visit, type: "other" }), 401);
});

test("waitlist accepts normal addresses and rejects whitespace, malformed or oversized input", async () => {
  const submit = (email) => request("stage0_waitlist/" + randomUUID(), "PUT", { ...signup, email });
  for (const email of ["x@y.z", "한글@도메인.한국", "abc.09+test@EXAMPLE.com", "a".repeat(250) + "@b.c"]) {
    assert.equal(await submit(email), 200, email);
  }
  for (const email of ["a@b", "a@b@c.d", "@abc.de", "a@.com", "a@bc.", "a".repeat(251) + "@b.c", 12345]) {
    assert.equal(await submit(email), 401, String(email));
  }
  for (const space of " \t\n\v\f\r\u00a0\u2003\u2028\u2029\u3000\ufeff") {
    assert.equal(await submit("a" + space + "b@c.de"), 401, JSON.stringify(space));
  }
});
