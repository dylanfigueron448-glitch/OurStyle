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
  assert.match(await script.text(), /\/v1\/chat/);
});

test("chat works without a visitor API key", async () => {
  const baseUrl = await startServer({
    env: {
      MODEL_API_URL: "https://model.example/chat",
      MODEL_API_KEY: "model-key",
      MODEL_NAME: "test-model",
    },
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: "¡Hola!" } }],
    }), { status: 200 }),
  });
  const response = await fetch(`${baseUrl}/v1/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "Hola" }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply: "¡Hola!" });
});

test("chat validates input and forwards the prompt to the model", async () => {
  let forwarded;
  const baseUrl = await startServer({
    env: {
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
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      message: "Hola",
      history: [{ role: "user", content: "Buenos días" }],
    }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply: "¡Hola!" });
  assert.equal(forwarded.model, "test-model");
  assert.match(forwarded.messages[0].content, /OurStyle credit/);
  assert.equal(forwarded.messages.at(-1).content, "Hola");
});

test("chat rejects invalid messages before calling the model", async () => {
  let called = false;
  const baseUrl = await startServer({
    env: {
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
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: " " }),
  });

  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test("anonymous chat requests are rate limited", async () => {
  const baseUrl = await startServer({
    env: {
      TRUST_PROXY: "true",
      MODEL_API_URL: "https://model.example/chat",
      MODEL_API_KEY: "model-key",
      MODEL_NAME: "test-model",
    },
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: "ok" } }],
    }), { status: 200 }),
  });
  const responses = [];

  for (let index = 0; index < 5; index += 1) {
    responses.push(await fetch(`${baseUrl}/v1/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.10",
      },
      body: JSON.stringify({ message: "Hola" }),
    }));
  }
  const blockedResponse = await fetch(`${baseUrl}/v1/chat`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "198.51.100.10",
    },
    body: JSON.stringify({ message: "Hola" }),
  });
  const differentAddressResponse = await fetch(`${baseUrl}/v1/chat`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "198.51.100.11",
    },
    body: JSON.stringify({ message: "Hola" }),
  });

  assert.equal(responses.slice(0, 5).every((response) => response.status === 200), true);
  assert.equal(blockedResponse.status, 429);
  assert.ok(Number(blockedResponse.headers.get("retry-after")) > 0);
  assert.equal(differentAddressResponse.status, 200);
});
