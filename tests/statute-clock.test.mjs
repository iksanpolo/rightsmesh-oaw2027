import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateStatutoryDeadline, getEscalationAuthority, listJurisdictions } from "../sites/statuteclock/statute-clock.mjs";
import mcpHandler, { handleMcpMessage, MCP_ALLOWED_ORIGINS } from "../sites/statuteclock/api/mcp.mjs";
import { registerActions as registerLocalActions } from "../sites/statuteclock/site-actions.js";
import { BRIDGE_CALLER_ORIGINS, registerActions as registerBridgeActions } from "../sites/statuteclock/bridge/bridge-actions.js";
import { ActionRegistry } from "../sites/statuteclock/runtime/actions.js";
import { AgentNetwork } from "../sites/statuteclock/runtime/kernel.js";
import { runAgent } from "../sites/statuteclock/runtime/runner.js";
import { TraceBus } from "../sites/statuteclock/runtime/trace.js";
import { keepTraceMetadata } from "../sites/statuteclock/site.js";

test("lists four jurisdictions and only verified rights", () => {
  const result = listJurisdictions();
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.map(x => x.id), ["gdpr_eu", "ccpa_ca", "pdp_id", "uk_gdpr"]);
  assert.ok(!result.data.find(x => x.id === "pdp_id").rightsWithVerifiedDeadline.includes("delete"));
});

test("EU GDPR uses one calendar month and clamps month end", () => {
  const result = calculateStatutoryDeadline({ jurisdiction: "gdpr_eu", right: "access", receivedAt: "2025-01-31T23:30:00+01:00", euHolidayDates: [] });
  assert.equal(result.data.dueDate, "2025-02-28");
  assert.equal(result.data.dueAt, null);
  assert.match(result.data.explanation, /calendar month/);
});

test("calendar-month arithmetic preserves leap day", () => {
  const result = calculateStatutoryDeadline({ jurisdiction: "gdpr_eu", right: "correct", receivedAt: "2024-01-31T08:15:00Z", euHolidayDates: [] });
  assert.equal(result.data.dueDate, "2024-02-29");
});

test("EU GDPR requires confirmed holidays and skips weekends and applicable holidays", () => {
  const request = { jurisdiction: "gdpr_eu", right: "access", receivedAt: "2026-10-28T12:00:00+01:00" };
  assert.equal(calculateStatutoryDeadline(request).data.dueDate, null);
  assert.equal(calculateStatutoryDeadline({ ...request, euHolidayDates: [] }).data.dueDate, "2026-11-30");
  const holidayRequest = { ...request, receivedAt: "2026-11-25T12:00:00+01:00" };
  assert.equal(calculateStatutoryDeadline({ ...holidayRequest, euHolidayDates: ["2026-12-25", "2026-12-28"] }).data.dueDate, "2026-12-29");
  assert.equal(calculateStatutoryDeadline({ ...request, receivedAt: "2026-04-30T12:00:00-00:00", euHolidayDates: [] }).ok, false);
  assert.deepEqual(calculateStatutoryDeadline({ ...request, euHolidayDates: ["2026-02-30"] }), { ok: false, reason: "invalid_eu_holiday_dates" });
});

test("California counts the local receipt date as day one of its conservative 45-day estimate", () => {
  const result = calculateStatutoryDeadline({ jurisdiction: "ccpa_ca", right: "delete", receivedAt: "2024-12-20T17:00:00-08:00", receiptTimeZone: "America/Los_Angeles" });
  assert.equal(result.data.dueDate, "2025-02-02");
  assert.equal(result.data.dueAt, null);
  assert.match(result.data.explanation, /further 45 calendar days may be available/);
  assert.match(result.data.explanation, /day one/);
  assert.match(result.data.explanation, /weekend or holiday/);
  const leapYear = calculateStatutoryDeadline({ jurisdiction: "ccpa_ca", right: "correct", receivedAt: "2024-01-17T12:00:00-08:00", receiptTimeZone: "America/Los_Angeles" });
  assert.equal(leapYear.data.dueDate, "2024-03-01");
});

test("California uses the business time zone, not submitter offset", () => {
  const utc = calculateStatutoryDeadline({ jurisdiction: "ccpa_ca", right: "access", receivedAt: "2024-12-20T01:00:00Z", receiptTimeZone: "America/Los_Angeles" });
  const local = calculateStatutoryDeadline({ jurisdiction: "ccpa_ca", right: "access", receivedAt: "2024-12-19T17:00:00-08:00", receiptTimeZone: "America/Los_Angeles" });
  assert.equal(utc.data.dueDate, "2025-02-01");
  assert.equal(local.data.dueDate, utc.data.dueDate);
  assert.deepEqual(calculateStatutoryDeadline({ jurisdiction: "ccpa_ca", right: "access", receivedAt: "2024-12-20T01:00:00Z" }), { ok: false, reason: "receipt_time_zone_required_for_ccpa_ca" });
  assert.deepEqual(calculateStatutoryDeadline({ jurisdiction: "ccpa_ca", right: "access", receivedAt: "2024-12-20T01:00:00Z", receiptTimeZone: "No/Such_Zone" }), { ok: false, reason: "receipt_time_zone_must_be_valid_iana" });
  assert.deepEqual(calculateStatutoryDeadline({ jurisdiction: "ccpa_ca", right: "access", receivedAt: "2024-12-20T01:00:00Z", receiptTimeZone: "-08:00" }), { ok: false, reason: "receipt_time_zone_must_be_valid_iana" });
});

test("Indonesia adds exactly 72 hours and returns an offset-preserving timestamp", () => {
  const result = calculateStatutoryDeadline({ jurisdiction: "pdp_id", right: "access", receivedAt: "2026-12-30T10:15:00+07:00" });
  assert.equal(result.data.dueDate, "2027-01-02");
  assert.equal(result.data.dueAt, "2027-01-02T10:15:00+07:00");
  assert.match(result.data.explanation, /72 hours/);
});

test("unsupported or unverified right combinations do not invent dates", () => {
  const idDeletion = calculateStatutoryDeadline({ jurisdiction: "pdp_id", right: "delete", receivedAt: "2026-12-01T00:00:00Z" });
  const euWithdrawal = calculateStatutoryDeadline({ jurisdiction: "gdpr_eu", right: "withdraw_consent", receivedAt: "2026-12-01T00:00:00Z" });
  assert.equal(idDeletion.data.dueDate, null);
  assert.equal(euWithdrawal.data.dueDate, null);
  assert.equal(idDeletion.data.dueAt, null);
});

test("UK GDPR requires a verified clock start event and holiday region", () => {
  const input = { jurisdiction: "uk_gdpr", right: "access", receivedAt: "2026-01-01T09:00:00Z", ukHolidayRegion: "england-and-wales" };
  assert.equal(calculateStatutoryDeadline(input).data.dueDate, null);
  assert.equal(calculateStatutoryDeadline({ ...input, clockStartAt: "2026-01-03T10:00:00+00:00" }).data.dueDate, "2026-02-03");
  assert.equal(calculateStatutoryDeadline({ ...input, clockStartAt: "2025-12-31T10:00:00Z" }).data.dueDate, null);
  assert.equal(calculateStatutoryDeadline({ ...input, clockStartAt: "bad timestamp" }).data.dueDate, null);
  assert.equal(calculateStatutoryDeadline({ ...input, clockStartAt: input.receivedAt, ukHolidayRegion: undefined }).data.dueDate, null);
  assert.deepEqual(calculateStatutoryDeadline({ ...input, ukHolidayRegion: "constructor" }), { ok: false, reason: "invalid_uk_holiday_region" });
});

test("UK GDPR uses local date then skips weekends and regional holidays", () => {
  const cases = [
    ["2026-11-25T10:00:00Z", "england-and-wales", "2026-12-29"],
    ["2026-07-03T09:00:00Z", "scotland", "2026-08-04"],
    ["2026-07-03T09:00:00Z", "england-and-wales", "2026-08-03"],
    ["2026-03-30T23:30:00Z", "england-and-wales", "2026-04-30"],
    ["2029-12-01T10:00:00Z", "england-and-wales", null]
  ];
  for (const [timestamp, ukHolidayRegion, expected] of cases) {
    const result = calculateStatutoryDeadline({ jurisdiction: "uk_gdpr", right: "access", receivedAt: timestamp, clockStartAt: timestamp, ukHolidayRegion });
    assert.equal(result.data.dueDate, expected, `${timestamp} in ${ukHolidayRegion}`);
  }
});

test("agent runtime calls the same UK calculator within the model-call budget", async t => {
  const config = JSON.parse(await readFile(new URL("../sites/statuteclock/statute_clock.network.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../sites/statuteclock/agent-manifest.json", import.meta.url), "utf8"));
  const baseOrigin = "https://statuteclock-peer.vercel.app";
  const network = new AgentNetwork(config, "statute_clock");
  const actions = new ActionRegistry();
  registerLocalActions({ register: actions.register.bind(actions, { base: baseOrigin, network: "statute_clock" }) });
  const toolName = "website_calculate_statutory_deadline";
  const timestamp = "2026-11-25T10:00:00Z";
  const args = { jurisdiction: "uk_gdpr", right: "access", receivedAt: timestamp, clockStartAt: timestamp, ukHolidayRegion: "england-and-wales" };
  const calls = [];
  const llm = {
    async chat({ messages, tools }) {
      calls.push({ messages: [...messages], tools: [...tools] });
      if (calls.length > 1) return { content: "Calculation complete.", toolCalls: [] };
      return {
        content: "",
        toolCalls: [{ id: "deadline-test", type: "function", function: { name: toolName, arguments: JSON.stringify(args) } }]
      };
    }
  };
  const frontMan = network.findFrontMan();
  await runAgent({ network, manifest, actions, baseOrigin, displayOrigin: new URL(baseOrigin).host,
    trace: new TraceBus(), isTop: true, frontMan, history: [], llm },
    frontMan, "Calculate the UK access response date for this test input.", null, []);
  assert.equal(calls.length, 2);
  assert.ok(calls[0].tools.some(tool => tool.function.name === toolName));
  const receipt = JSON.parse(calls[1].messages.find(message => message.role === "tool").content);
  assert.equal(receipt.status, "succeeded");
  assert.equal(receipt.result.data.dueDate, "2026-12-29");
  const maxCallChars = Math.max(...calls.map(call => call.messages[0].content.length + JSON.stringify(call.tools).length));
  t.diagnostic(`${maxCallChars} characters at most for system instructions and tool definitions.`);
  assert.ok(maxCallChars < 16_000);
});

test("StatuteClock tracing keeps lifecycle metadata without recording chat or tool content", () => {
  const trace = new TraceBus();
  const privateText = "sample-private-text";
  keepTraceMetadata(trace);
  const run = trace.start("run", { input: privateText, streamToken: "test-turn" });
  const tool = trace.start("tool", { parent: run, tool: "website_list_jurisdictions", args: { privateText } });
  trace.update(tool, { streamChunk: privateText });
  trace.fail(tool, new Error(privateText));
  trace.note("agent_result", { parent: run, text: privateText });
  trace.end(run, { answerPreview: privateText });

  const events = trace.export().events;
  assert.equal(events[0].streamToken, "test-turn");
  assert.equal(events.find(event => event.id === tool && event.phase === "end").parent, run);
  assert.equal(events.find(event => event.id === tool && event.phase === "end").status, "error");
  assert.equal(events.find(event => event.id === tool).tool, "website_list_jurisdictions");
  assert.ok(!JSON.stringify(events).includes(privateText));
});

test("Indonesia response cites the exact operational article for each supported right", () => {
  const sources = { access: "art-32", correct: "art-30", withdraw_consent: "art-40", restrict_processing: "art-41" };
  for (const [right, article] of Object.entries(sources)) {
    const result = calculateStatutoryDeadline({ jurisdiction: "pdp_id", right, receivedAt: "2026-12-01T09:00:00+07:00" });
    assert.equal(result.data.sourceId, `uu-pdp-27-2022-${article}`);
  }
});

test("rejects inherited object keys and preserves four-digit years below 100", () => {
  for (const jurisdiction of ["__proto__", "constructor", "toString"]) {
    assert.deepEqual(calculateStatutoryDeadline({ jurisdiction, right: "access", receivedAt: "2026-01-01T00:00:00Z" }), { ok: false, reason: "unsupported_jurisdiction" });
    assert.deepEqual(getEscalationAuthority(jurisdiction), { ok: false, reason: "unsupported_jurisdiction" });
  }
  const oldYear = calculateStatutoryDeadline({ jurisdiction: "ccpa_ca", right: "delete", receivedAt: "0099-12-30T08:00:00Z", receiptTimeZone: "America/Los_Angeles" });
  assert.equal(oldYear.data.dueDate, "0100-02-12");
  const oldYearHour = calculateStatutoryDeadline({ jurisdiction: "pdp_id", right: "access", receivedAt: "0099-12-30T08:00:00Z" });
  assert.equal(oldYearHour.data.dueAt, "0100-01-02T08:00:00Z");
});

test("rejects malformed timestamps and unknown rights without changing anything", () => {
  assert.deepEqual(calculateStatutoryDeadline({ jurisdiction: "pdp_id", right: "access", receivedAt: "2026-02-30T10:00:00+07:00" }), { ok: false, reason: "receivedAt_must_be_valid_iso8601_with_offset" });
  assert.deepEqual(calculateStatutoryDeadline({ jurisdiction: "pdp_id", right: "wrong", receivedAt: "2026-01-01T00:00:00Z" }), { ok: false, reason: "unsupported_right" });
  assert.deepEqual(calculateStatutoryDeadline({ jurisdiction: "pdp_id", right: "access", receivedAt: "2026-01-01T00:00:00Z", extra: "ignored?" }), { ok: false, reason: "invalid_arguments" });
  assert.deepEqual(calculateStatutoryDeadline({ jurisdiction: "gdpr_eu", right: "access", receivedAt: "2026-01-01T00:00:00Z", clockStartAt: "2026-01-02T00:00:00Z" }), { ok: false, reason: "clockStartAt_only_for_uk_gdpr" });
});

test("authority lookup is bounded to a supported jurisdiction", () => {
  assert.equal(getEscalationAuthority("ccpa_ca").ok, true);
  assert.deepEqual(getEscalationAuthority("unknown"), { ok: false, reason: "unsupported_jurisdiction" });
});

const mcpMeta = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientCapabilities": {},
  "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" }
};

test("MCP stateless discovery advertises the pinned protocol", () => {
  const result = handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: mcpMeta } });
  assert.equal(result.body.result.resultType, "complete");
  assert.deepEqual(result.body.result.supportedVersions, ["2026-07-28"]);
  assert.equal(result.body.result._meta["io.modelcontextprotocol/serverInfo"].name, "rightsmesh-statuteclock");
  assert.equal(handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "server/discover", params: {} }).status, 400);
  const unsupported = handleMcpMessage({ jsonrpc: "2.0", id: 3, method: "server/discover", params: { _meta: { ...mcpMeta, "io.modelcontextprotocol/protocolVersion": "2025-06-18" } } });
  assert.equal(unsupported.body.error.code, -32022);
  assert.deepEqual(unsupported.body.error.data, { supported: ["2026-07-28"], requested: "2025-06-18" });
});

test("MCP exposes only the four read-only tools in stable order", () => {
  const result = handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "tools/list", params: { _meta: mcpMeta } });
  assert.equal(result.body.result.resultType, "complete");
  assert.equal(result.body.result.cacheScope, "public");
  assert.deepEqual(result.body.result.tools.map(x => x.name), ["list_jurisdictions", "calculate_statutory_deadline", "get_escalation_authority", "audit_statutory_extension"]);
  assert.ok(result.body.result.tools.every(x => x.inputSchema.additionalProperties === false));
  assert.match(result.body.result.tools[1].inputSchema.properties.receiptTimeZone.description, /IANA business receipt time zone/);
  // Input timestamps are ISO 8601 instants, not date-only JSON Schema values.
  assert.equal(result.body.result.tools[1].inputSchema.properties.receivedAt.format, undefined);
  const noArguments = handleMcpMessage({ jsonrpc: "2.0", id: 22, method: "tools/call", params: { _meta: mcpMeta, name: "list_jurisdictions" } });
  assert.equal(noArguments.body.result.isError, false);
  assert.equal(noArguments.body.result.structuredContent.data.length, 4);
});

test("MCP deadline tool call returns structured source-backed output", () => {
  const result = handleMcpMessage({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { _meta: mcpMeta, name: "calculate_statutory_deadline", arguments: { jurisdiction: "pdp_id", right: "correct", receivedAt: "2026-12-01T09:00:00+07:00" } } });
  assert.equal(result.body.result.structuredContent.data.dueAt, "2026-12-04T09:00:00+07:00");
  assert.equal(result.body.result.isError, false);
});

test("MCP rejects batch requests and unknown methods", () => {
  assert.deepEqual(handleMcpMessage([{ jsonrpc: "2.0", id: 1, method: "ping" }]), {
    status: 400,
    body: { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }
  });
  assert.equal(handleMcpMessage({ jsonrpc: "2.0", id: { unexpected: true }, method: "ping" }).body.id, null);
  assert.equal(handleMcpMessage({ jsonrpc: "2.0", id: 1, method: "not/a/method", params: { _meta: mcpMeta } }).body.error.code, -32601);
  assert.equal(handleMcpMessage({ jsonrpc: "2.0", id: 2, method: "ping", params: { _meta: mcpMeta } }).status, 404);
});

test("MCP distinguishes unknown tools, input errors and unsupported named methods", () => {
  const failure = { jsonrpc: "2.0", id: 7, method: "tools/call", params: { _meta: mcpMeta, name: "unknown" } };
  assert.equal(handleMcpMessage(failure).body.error.code, -32602);
  assert.equal(handleMcpMessage({ ...failure, params: { ...failure.params, name: "calculate_statutory_deadline" } }).body.result.isError, true);

  const response = { setHeader() {}, end(body) { this.body = JSON.parse(body); } };
  const headers = { accept: "application/json, text/event-stream", "content-type": "application/json" };
  mcpHandler({ method: "POST", headers }, response);
  assert.equal(response.statusCode, 400);
  assert.equal(response.body.error.code, -32020);

  const uri = "file:///statuteclock.txt";
  mcpHandler({ method: "POST", headers: { ...headers, "mcp-method": "resources/read", "mcp-name": uri, "mcp-protocol-version": "2026-07-28" },
    body: { jsonrpc: "2.0", id: 7, method: "resources/read", params: { _meta: mcpMeta, uri } } }, response);
  assert.equal(response.statusCode, 404);
  assert.equal(response.body.error.code, -32601);
});

test("MCP HTTP handler validates modern headers, exact origins and security headers", () => {
  const response = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  const request = { method: "POST", headers: { accept: "application/json, text/event-stream", "content-type": "application/json", origin: "https://rightsmesh-desk.vercel.app", "mcp-method": "tools/list", "mcp-protocol-version": "2026-07-28" }, body: { jsonrpc: "2.0", id: 8, method: "tools/list", params: { _meta: mcpMeta } } };
  mcpHandler(request, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["Access-Control-Allow-Origin"], "https://rightsmesh-desk.vercel.app");
  assert.equal(response.headers["X-Content-Type-Options"], "nosniff");
  assert.deepEqual(JSON.parse(response.body).result.tools.map(x => x.name), ["list_jurisdictions", "calculate_statutory_deadline", "get_escalation_authority", "audit_statutory_extension"]);
  const forbiddenResponse = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ ...request, headers: { ...request.headers, origin: "https://evil.example" } }, forbiddenResponse);
  assert.equal(forbiddenResponse.statusCode, 403);
  const mismatchResponse = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ ...request, headers: { ...request.headers, "mcp-method": "tools/call" } }, mismatchResponse);
  assert.equal(mismatchResponse.statusCode, 400);
  assert.equal(JSON.parse(mismatchResponse.body).error.code, -32020);
  const callBody = { jsonrpc: "2.0", id: 9, method: "tools/call", params: { _meta: mcpMeta, name: "list_jurisdictions" } };
  const encodedName = `=?base64?${Buffer.from("list_jurisdictions").toString("base64")}?=`;
  const callResponse = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ ...request, body: callBody, headers: { ...request.headers, "mcp-method": "tools/call", "mcp-name": encodedName } }, callResponse);
  assert.equal(callResponse.statusCode, 200);
  const missingName = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ ...request, body: callBody, headers: { ...request.headers, "mcp-method": "tools/call" } }, missingName);
  assert.equal(missingName.statusCode, 400);
  const mediaType = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ ...request, headers: { ...request.headers, "content-type": "text/plain" } }, mediaType);
  assert.equal(mediaType.statusCode, 415);
  const noOrigin = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  const { origin, ...headersNoOrigin } = request.headers;
  mcpHandler({ ...request, headers: headersNoOrigin }, noOrigin);
  assert.equal(noOrigin.statusCode, 200);
  assert.equal(noOrigin.headers["Access-Control-Allow-Origin"], undefined);
  const preflight = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ method: "OPTIONS", headers: { origin: "https://rightsmesh-desk.vercel.app" } }, preflight);
  assert.equal(preflight.statusCode, 204);
  assert.equal(preflight.headers["X-Content-Type-Options"], "nosniff");
  const methodNotAllowed = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ method: "GET", headers: {} }, methodNotAllowed);
  assert.equal(methodNotAllowed.statusCode, 405);
  const notAcceptable = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ ...request, headers: { ...request.headers, accept: "application/json" } }, notAcceptable);
  assert.equal(notAcceptable.statusCode, 406);
  const extraName = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ ...request, headers: { ...request.headers, "mcp-name": "wrong" } }, extraName);
  assert.equal(extraName.statusCode, 400);
  const rejectedOrigin = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body = "") { this.body = body; } };
  mcpHandler({ method: "POST", headers: { origin: "https://evil.example" } }, rejectedOrigin);
  assert.equal(rejectedOrigin.statusCode, 403);
  assert.equal(rejectedOrigin.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(rejectedOrigin.headers["Cache-Control"], "no-store");
});

test("bridge offers four public reads and an isolated, reviewed Desk save; MCP origins stay exact", () => {
  const local = [], remote = [];
  registerLocalActions({ register: action => local.push(action) });
  registerBridgeActions({ register: action => remote.push(action) });
  assert.equal(local.length, 9);
  assert.deepEqual(local.filter(a => a.effect === "read").map(a => a.name), ["replay_case", "evaluate_extension", "identify_evidence_gaps", "list_jurisdictions", "calculate_statutory_deadline", "get_escalation_authority", "audit_statutory_extension"]);
  assert.deepEqual(local.filter(a => a.effect === "write").map(a => a.name), ["save_deadline_watch"]);
  assert.deepEqual(local.filter(a => a.effect === "irreversible").map(a => a.name), ["clear_deadline_watch"]);
  assert.equal(remote.length, 5);
  const writes = remote.filter(action => action.effect !== "read");
  assert.deepEqual(writes.map(({ name, effect, availability, callerOrigins }) => [name, effect, availability, callerOrigins]),
    [["review_deadline_watch", "write", "top-level", ["https://rightsmesh-desk.vercel.app"]]]);
  assert.ok(remote.filter(action => action.effect === "read").every(action => action.availability === "bridge" && action.callerOrigins.length === 1 && action.callerOrigins[0] === "*"));
  assert.deepEqual(BRIDGE_CALLER_ORIGINS, ["https://rightsmesh-desk.vercel.app", "https://northstar-cloud-lake.vercel.app", "https://velogrid-privacy.vercel.app"]);
  assert.deepEqual(MCP_ALLOWED_ORIGINS, ["https://statuteclock-peer.vercel.app", ...BRIDGE_CALLER_ORIGINS]);
});

test("StatuteClock local deadline watchlist saves verified calculations, refuses null dueDate, and clears cleanly", async () => {
  const { saveDeadlineWatch, clearDeadlineWatch, getDeadlineWatchlist } = await import("../sites/statuteclock/statute-watchlist.mjs");
  clearDeadlineWatch();
  const saved = saveDeadlineWatch({
    jurisdiction: "pdp_id",
    right: "access",
    receivedAt: "2026-12-15T10:00:00+07:00"
  });
  assert.equal(saved.ok, true);
  assert.equal(saved.data.count, 1);
  assert.equal(saved.data.saved.dueDate, "2026-12-18");
  const refusedNull = saveDeadlineWatch({
    jurisdiction: "pdp_id",
    right: "delete",
    receivedAt: "2026-12-15T10:00:00+07:00"
  });
  assert.equal(refusedNull.ok, false);
  assert.equal(refusedNull.reason, "no_verified_due_date_to_save");
  assert.equal(getDeadlineWatchlist().data.count, 1);
  const cleared = clearDeadlineWatch();
  assert.equal(cleared.ok, true);
  assert.equal(cleared.data.count, 0);
});

test("info widgets accept both field maps and {label, value} rows", async () => {
  const { normalizePresentation } = await import("../sites/statuteclock/runtime/cruse.js");
  const mapped = normalizePresentation({ version: 1, components: [
    { kind: "info", title: "Deadline", fields: { "Due date": "25 January 2027" } }
  ] });
  assert.deepEqual(mapped.issues, []);
  assert.equal(mapped.presentation.components.length, 1);
  const rows = normalizePresentation({ version: 1, components: [
    { kind: "info", title: "Deadline", fields: [
      { label: "Due date", value: "25 January 2027" },
      { label: "Base period", value: "1 calendar month" }
    ] }
  ] });
  assert.deepEqual(rows.issues, []);
  assert.deepEqual(rows.presentation.components[0].fields, { "Due date": "25 January 2027", "Base period": "1 calendar month" });
  const empty = normalizePresentation({ version: 1, components: [{ kind: "info", title: "Deadline", fields: [] }] });
  assert.equal(empty.presentation, null);
  assert.equal(empty.issues.length, 1);
});

test("StatuteClock instructions strictly forbid general-knowledge fallback when tools are unavailable and keep site.js free of template TODOs", async () => {
  const network = JSON.parse(await readFile(new URL("../sites/statuteclock/statute_clock.network.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(await readFile(new URL("../sites/statuteclock/agent-manifest.json", import.meta.url), "utf8"));
  const siteJs = await readFile(new URL("../sites/statuteclock/site.js", import.meta.url), "utf8");
  const grounding = network.commondefs?.replacement_strings?.grounding_rules ?? "";
  const instructions = network.tools?.[0]?.instructions ?? "";
  const combined = `${grounding}\n${instructions}`;

  assert.match(combined, /website_\* tools are unavailable/i);
  assert.match(combined, /do not answer from memory or general legal knowledge/i);
  assert.match(combined, /do not state any response period, extension length, deadline, date, article number/i);
  assert.match(combined, /not even as a general rule or with a disclaimer/i);
  assert.match(combined, /What this assistant cannot do:/);
  assert.deepEqual(network.metadata?.sample_queries, manifest.networks?.[0]?.sample_queries);
  assert.doesNotMatch(combined, /\bTODO\b/);
  assert.doesNotMatch(siteJs, /\bTODO\b/);
});

test("StatuteClock audience UX exposes 4 synthetic quick-start presets, local-time helper, escalation authority output, and fail-closed consent", async () => {
  const html = await readFile(new URL("../sites/statuteclock/index.html", import.meta.url), "utf8");
  const appJs = await readFile(new URL("../sites/statuteclock/app.js", import.meta.url), "utf8");
  const siteJs = await readFile(new URL("../sites/statuteclock/site.js", import.meta.url), "utf8");

  for (const preset of ["eu-access", "uk-access", "ca-delete", "id-access"]) {
    assert.ok(html.includes(`data-preset="${preset}"`), `missing preset button ${preset}`);
    assert.ok(appJs.includes(`"${preset}"`), `missing preset handler ${preset}`);
  }
  assert.ok(html.includes('id="use-now-btn"'), "missing local-time helper button");
  assert.match(appJs, /formatLocalIsoTimestamp/);
  assert.match(appJs, /getEscalationAuthority\(input\.jurisdiction\)/);
  assert.match(appJs, /https:\/\/rightsmesh-desk\.vercel\.app\/#draft-workbench/);
  assert.match(siteJs, /decision === "allow" \|\| decision === "always" \? decision : "decline"/);
  const inlineScripts = html.match(/<script\b(?![^>]*\bsrc=)(?![^>]*type="importmap")/gi) ?? [];
  assert.equal(inlineScripts.length, 0, "StatuteClock HTML must not add inline scripts outside CSP importmap");
});
