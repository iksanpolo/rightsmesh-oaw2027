import { callStatuteTool, STATUTE_TOOLS } from "../statute-tools.mjs";

const PROTOCOL = "2026-07-28";
const SERVER_INFO = { name: "rightsmesh-statuteclock", version: "0.1.0" };
const INSTRUCTIONS = "Stateless, read-only, source-backed deadline tools. Unsupported or unverified dates are null.";
// Browser clients are the StatuteClock app itself plus the three peer origins.
export const MCP_ALLOWED_ORIGINS = Object.freeze([
  "https://statuteclock-peer.vercel.app",
  "https://rightsmesh-desk.vercel.app",
  "https://iksanpolo.github.io",
  "https://velogrid-privacy.vercel.app"
]);
const ALLOWED_ORIGINS = new Set(MCP_ALLOWED_ORIGINS);
for (const hostname of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
  if (/^[a-z0-9-]+\.vercel\.app$/.test(hostname ?? "")) ALLOWED_ORIGINS.add(`https://${hostname}`);
}

function rpc(id, result, status = 200) { return { status, body: { jsonrpc: "2.0", id, result: { ...result, _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO, ...result._meta } } } }; }
function rpcError(id, code, message, status = 200, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return { status, body: { jsonrpc: "2.0", id: id ?? null, error } };
}
function complete(result) { return { resultType: "complete", ...result }; }
function decodeHeaderValue(value) {
  if (typeof value !== "string") return null;
  const match = /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/.exec(value);
  if (!match) return value;
  try {
    const bytes = Buffer.from(match[1], "base64");
    if (bytes.toString("base64") !== match[1]) return null;
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch { return null; }
}

export function handleMcpMessage(message) {
  if (!message || Array.isArray(message) || message.jsonrpc !== "2.0" ||
      (typeof message.id !== "string" && !Number.isInteger(message.id)) || message.id === null ||
      typeof message.method !== "string") {
    return { status: 400, body: rpcError(message?.id, -32600, "Invalid Request") };
  }
  const id = message.id;
  const params = message.params ?? {};
  const meta = params?._meta;
  if (!meta || typeof meta !== "object" || Array.isArray(meta) ||
      typeof meta["io.modelcontextprotocol/protocolVersion"] !== "string" ||
      !meta["io.modelcontextprotocol/clientCapabilities"] ||
      typeof meta["io.modelcontextprotocol/clientCapabilities"] !== "object" ||
      Array.isArray(meta["io.modelcontextprotocol/clientCapabilities"])) {
    return rpcError(id, -32602, "Invalid params: required MCP request metadata is missing", 400);
  }
  const requestedVersion = meta["io.modelcontextprotocol/protocolVersion"];
  if (requestedVersion !== PROTOCOL) {
    return rpcError(id, -32022, "Unsupported protocol version", 400, { supported: [PROTOCOL], requested: requestedVersion });
  }

  if (message.method === "server/discover") {
    return rpc(id, complete({
      supportedVersions: [PROTOCOL],
      capabilities: { tools: {} },
      _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO },
      instructions: INSTRUCTIONS,
      ttlMs: 300000,
      cacheScope: "public"
    }));
  }
  if (message.method === "tools/list") {
    return rpc(id, complete({ tools: STATUTE_TOOLS, ttlMs: 300000, cacheScope: "public" }));
  }
  if (message.method === "tools/call") {
    if (!params || typeof params.name !== "string" ||
        (params.arguments !== undefined && (typeof params.arguments !== "object" || params.arguments === null || Array.isArray(params.arguments)))) {
      return rpcError(id, -32602, "Invalid params");
    }
    const result = callStatuteTool(params.name, params.arguments ?? {});
    const text = JSON.stringify(result.ok ? result.data : { ok: false, reason: result.reason });
    return rpc(id, complete({
      content: [{ type: "text", text }],
      isError: !result.ok,
      structuredContent: result
    }));
  }
  return rpcError(id, -32601, "Method not found", 404);
}

export default function handler(req, res) {
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "no-store"); // HTTP caches stay off; MCP result hints only allow clients to cache discovery/tool metadata briefly.
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.statusCode = 403;
    return res.end(JSON.stringify({ error: "origin_not_allowed" }));
  }
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") { res.setHeader("Allow", "POST, OPTIONS"); res.statusCode = 405; return res.end(JSON.stringify({ error: "method_not_allowed" })); }
  if (!req.headers["content-type"]?.toLowerCase().startsWith("application/json")) { res.statusCode = 415; return res.end(JSON.stringify({ error: "unsupported_media_type" })); }
  const accept = req.headers.accept?.toLowerCase() ?? "";
  if (!accept.includes("application/json") || !accept.includes("text/event-stream")) { res.statusCode = 406; return res.end(); }
  const message = req.body;
  const params = message?.params ?? {};
  const id = message?.id;
  if (req.headers["mcp-method"] !== message?.method ||
      req.headers["mcp-protocol-version"] !== params?._meta?.["io.modelcontextprotocol/protocolVersion"] ||
      (message?.method === "tools/call" && decodeHeaderValue(req.headers["mcp-name"]) !== params?.name) ||
      (message?.method !== "tools/call" && req.headers["mcp-name"] !== undefined)) {
    const mismatch = rpcError(id, -32020, "Header mismatch", 400);
    res.statusCode = mismatch.status;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.end(JSON.stringify(mismatch.body));
  }
  const result = handleMcpMessage(message);
  res.statusCode = result.status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.end(JSON.stringify(result.body));
}
