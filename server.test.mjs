import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./server.mjs";

let server;
let base;

before(async () => {
  server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const post = (body) =>
  fetch(`${base}/api/triage`, { method: "POST", headers: { "Content-Type": "application/json" }, body });

test("ready: valid model answer", async () => {
  const reply = await post(JSON.stringify({ text: "Сколько стоит доставка в Казань? цена?" }));
  assert.equal(reply.status, 200);
  const body = await reply.json();
  assert.equal(body.status, "ready");
  assert.equal(body.topic, "pricing");
  assert.ok(body.draft.trim());
});

for (const raw of ["", "{}", '{"text":""}', '{"text":"   "}', '{"text":42}', "{not json", "null"]) {
  test(`invalid_input: ${JSON.stringify(raw)}`, async () => {
    const reply = await post(raw);
    assert.equal(reply.status, 400);
    assert.deepEqual(await reply.json(), { status: "invalid_input" });
  });
}

for (const tag of ["[timeout]", "[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`manual_review: ${tag}`, async () => {
    const started = Date.now();
    const reply = await post(JSON.stringify({ text: `Заявка ${tag}` }));
    assert.equal(reply.status, 200);
    assert.deepEqual(await reply.json(), { status: "manual_review", topic: null, draft: null });
    assert.ok(Date.now() - started < 1000, "model wait must be capped at ~300 ms");
  });
}
