import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { createServer } from "../src/server.js";

const servers = [];

async function startServer(options) {
  const server = createServer(options);
  servers.push(server);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) =>
    new Promise((resolve, reject) => server.close((error) =>
      error ? reject(error) : resolve())),
  ));
});

test("health endpoint reports whether a model is configured", async () => {
  const baseUrl = await startServer({ env: {} });
  const response = await fetch(`${baseUrl}/healthz`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    modelConfigured: false,
  });
});

test("web client is served by the API origin", async () => {
  const baseUrl = await startServer({ env: {} });
  const [page, script] = await Promise.all([
    fetch(baseUrl),
    fetch(`${baseUrl}/app.js`),
  ]);

  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(await page.text(), /OurStyle — Asistente de IA/);
  assert.equal(script.status, 200);
  assert.match(await script.text(), /SESSION_KEY/);
});

test("chat requires the server API key", async () => {
  const baseUrl = await startServer({
    env: { OURSTYLE_API_KEY: "test-key" },
  });
  const response = await fetch(`${baseUrl}/v1/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "Hola" }),
  });

  assert.equal(response.status, 401);
});

test("chat validates input and forwards the prompt to the model", async () => {
  let forwarded;
  const baseUrl = await startServer({
    env: {
      OURSTYLE_API_KEY: "test-key",
      MODEL_API_URL: "https://model.example/chat",
      MODEL_API_KEY: "model-key",
      MODEL_NAME: "test-model",
    },
    fetchImpl: async (_url, options) => {
      forwarded = JSON.parse(options.body);
      return new Response(JSON.stringify({
        choices: [{ message: { content: "¡Hola!" } }],
      }), { status: 200 });
    },
  });

  const response = await fetch(`${baseUrl}/v1/chat`, {
    method: "POST",
    headers: {
      authorization: "Bearer test-key",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      message: "Hola",
      history: [{ role: "user", content: "Buenos días" }],
    }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply: "¡Hola!" });
  assert.equal(forwarded.model, "test-model");
  assert.equal(forwarded.messages.at(-1).content, "Hola");
});

test("chat rejects invalid messages before calling the model", async () => {
  let called = false;
  const baseUrl = await startServer({
    env: {
      OURSTYLE_API_KEY: "test-key",
      MODEL_API_URL: "https://model.example/chat",
      MODEL_API_KEY: "model-key",
      MODEL_NAME: "test-model",
    },
    fetchImpl: async () => {
      called = true;
      return new Response();
    },
  });

  const response = await fetch(`${baseUrl}/v1/chat`, {
    method: "POST",
    headers: {
      authorization: "Bearer test-key",
      "content-type": "application/json",
    },
    body: JSON.stringify({ message: " " }),
  });

  assert.equal(response.status, 400);
  assert.equal(called, false);
});
