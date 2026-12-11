import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));
const TOPICS = new Set(["delivery", "pricing", "other"]);
const MODEL_TIMEOUT_MS = 300;
const MANUAL_REVIEW = { status: "manual_review", topic: null, draft: null };

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readText(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    const { text } = JSON.parse(Buffer.concat(chunks).toString("utf8")) ?? {};
    return typeof text === "string" && text.trim() ? text : null;
  } catch {
    return null;
  }
}

// Returns a valid {topic, draft} or null: timeouts, model errors and malformed output all mean manual review.
export async function askModel(text, model = classify, timeoutMs = MODEL_TIMEOUT_MS) {
  const signal = AbortSignal.timeout(timeoutMs);
  // The race keeps the limit even if the model ignores the abort signal.
  const aborted = new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  try {
    const { topic, draft } = JSON.parse(await Promise.race([model(text, { signal }), aborted])) ?? {};
    if (!TOPICS.has(topic) || typeof draft !== "string" || !draft.trim()) return null;
    return { topic, draft: draft.trim() };
  } catch {
    return null;
  } finally {
    aborted.catch(() => {});
  }
}

async function handleTriage(request, response) {
  const text = await readText(request);
  if (text === null) return json(response, 400, { status: "invalid_input" });
  const result = await askModel(text);
  return json(response, 200, result ? { status: "ready", ...result } : MANUAL_REVIEW);
}

export function createApp() {
  return createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }
    if (request.method !== "POST" || request.url !== "/api/triage") {
      return json(response, 404, { status: "not_found" });
    }
    try {
      await handleTriage(request, response);
    } catch {
      json(response, 500, { status: "server_error" });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createApp().listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
