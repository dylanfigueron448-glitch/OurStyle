import { readFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_BODY_BYTES = 32 * 1024;
const MAX_MESSAGE_LENGTH = 6000;
const MAX_HISTORY_LENGTH = 20;
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60_000;
const WEB_ROOT = fileURLToPath(new URL("../../web/", import.meta.url));
const WEB_ASSETS = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
]);

const SYSTEM_PROMPT = [
  "You are OurStyle, a helpful general-purpose assistant.",
  "Help with writing, explanation, translation, summarization, planning, and programming.",
  "When creating websites, apps, bots, or other projects, provide usable code and include a visible OurStyle credit in the README and an appropriate footer or About screen.",
  "For Telegram bots, generate starter code only; explain that the owner must create their bot and keep its token private.",
  "Be honest about uncertainty. Do not claim to have performed actions outside this chat.",
  "Do not execute code, access accounts, or take external actions; provide guidance only.",
].join(" ");

function json(response, status, payload, extraHeaders = {}) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...extraHeaders,
  });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  let tooLarge = false;

  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      tooLarge = true;
    } else {
      chunks.push(chunk);
    }
  }

  if (tooLarge) {
    const error = new Error("Request body too large");
    error.status = 413;
    throw error;
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Invalid JSON");
    error.status = 400;
    throw error;
  }
}

function validateChat(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }
  if (typeof body.message !== "string" || !body.message.trim() ||
      body.message.length > MAX_MESSAGE_LENGTH) {
    return null;
  }

  const history = body.history ?? [];
  if (!Array.isArray(history) || history.length > MAX_HISTORY_LENGTH) {
    return null;
  }

  const validHistory = [];
  for (const item of history) {
    if (!item || !["user", "assistant"].includes(item.role) ||
        typeof item.content !== "string" || !item.content.trim() ||
        item.content.length > MAX_MESSAGE_LENGTH) {
      return null;
    }
    validHistory.push({ role: item.role, content: item.content });
  }

  return { message: body.message.trim(), history: validHistory };
}

function clientAddress(request, trustProxy) {
  const forwardedFor = request.headers["x-forwarded-for"];
  if (trustProxy && typeof forwardedFor === "string") {
    const forwardedAddress = forwardedFor.split(",").at(-1)?.trim();
    if (forwardedAddress) return forwardedAddress;
  }
  return request.socket.remoteAddress ?? "unknown";
}

export function createServer({
  env = process.env,
  fetchImpl = fetch,
  now = Date.now,
} = {}) {
  const rateLimits = new Map();

  return createHttpServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const asset = WEB_ASSETS.get(url.pathname);
    if (request.method === "GET" && asset) {
      try {
        const content = await readFile(join(WEB_ROOT, asset[0]));
        response.writeHead(200, {
          "content-type": asset[1],
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
        });
        response.end(content);
      } catch (error) {
        console.error("Website asset could not be read", error.code);
        json(response, 500, { error: "Website is not available" });
      }
      return;
    }

    if (request.method === "GET" && url.pathname === "/healthz") {
      json(response, 200, {
        status: "ok",
        modelConfigured: Boolean(env.MODEL_API_URL && env.MODEL_API_KEY && env.MODEL_NAME),
      });
      return;
    }

    if (request.method !== "POST" || url.pathname !== "/v1/chat") {
      json(response, 404, { error: "Not found" });
      return;
    }

    const address = clientAddress(request, env.TRUST_PROXY === "true");
    const currentTime = now();
    const previous = rateLimits.get(address);
    if (!previous || currentTime - previous.startedAt >= RATE_WINDOW_MS) {
      rateLimits.set(address, { startedAt: currentTime, count: 1 });
    } else if (previous.count >= RATE_LIMIT) {
      const retryAfter = Math.ceil(
        (RATE_WINDOW_MS - (currentTime - previous.startedAt)) / 1000,
      );
      json(response, 429, { error: "Rate limit exceeded" }, {
        "retry-after": String(retryAfter),
      });
      return;
    } else {
      previous.count += 1;
    }
    if (rateLimits.size > 10_000) {
      for (const [key, value] of rateLimits) {
        if (currentTime - value.startedAt >= RATE_WINDOW_MS) {
          rateLimits.delete(key);
        }
      }
    }

    let body;
    try {
      body = await readJson(request);
    } catch (error) {
      json(response, error.status ?? 400, { error: error.message });
      return;
    }

    const chat = validateChat(body);
    if (!chat) {
      json(response, 400, { error: "Invalid chat request" });
      return;
    }

    if (!env.MODEL_API_URL || !env.MODEL_API_KEY || !env.MODEL_NAME) {
      json(response, 503, { error: "AI model is not configured" });
      return;
    }

    let modelUrl;
    try {
      modelUrl = new URL(env.MODEL_API_URL);
      if (!["https:", "http:"].includes(modelUrl.protocol)) {
        throw new Error("Unsupported protocol");
      }
    } catch {
      json(response, 503, { error: "AI model configuration is invalid" });
      return;
    }

    try {
      const upstream = await fetchImpl(modelUrl, {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.MODEL_API_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: env.MODEL_NAME,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            ...chat.history,
            { role: "user", content: chat.message },
          ],
        }),
        signal: AbortSignal.timeout(45_000),
      });

      if (!upstream.ok) {
        console.error(`Model service returned HTTP ${upstream.status}`);
        json(response, 502, { error: "AI model request failed" });
        return;
      }

      const result = await upstream.json();
      const reply = result?.choices?.[0]?.message?.content;
      if (typeof reply !== "string" || !reply.trim()) {
        console.error("Model service returned an unexpected response");
        json(response, 502, { error: "AI model returned an invalid response" });
        return;
      }

      json(response, 200, { reply: reply.trim() });
    } catch (error) {
      console.error("Model service request failed", error.name);
      json(response, 502, { error: "Could not reach the AI model" });
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 3000);
  const server = createServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(`OurStyle API listening on port ${port}`);
  });
}
