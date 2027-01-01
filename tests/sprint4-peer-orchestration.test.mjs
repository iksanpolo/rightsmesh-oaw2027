import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { guardPeerCalls } from "../sites/desk/peer-consent.mjs";
import { Engine } from "../sites/desk/runtime/engine.js";
import { AgentNetwork } from "../sites/desk/runtime/kernel.js";
import { dispatchToolCall } from "../sites/desk/runtime/runner.js";
import { registerActions } from "../sites/desk/site-actions.js";
import { createCompanyWriteWindowResponder, createDeskWriteWindowController, wireCompanyRequestForm } from "../kits/privacy-agent/write-window.mjs";
import { createCompanyPrivacyPeer } from "../kits/privacy-agent/company-core.mjs";
import { NORTHSTAR_CONFIG } from "../sites/northstar/northstar-peer.mjs";
import { VELOGRID_CONFIG } from "../sites/velogrid/velogrid-peer.mjs";
import { renderRetentionTable } from "../scripts/build-retention-table.mjs";

const deskOrigin = "https://rightsmesh-desk.vercel.app";
const readDeskJson = path => JSON.parse(readFileSync(new URL(`../sites/desk/${path}`, import.meta.url)));
const network = readDeskJson("rightsmesh_desk.network.json");
const manifest = readDeskJson("agent-manifest.json");

test("Desk publishes an up-to-date retention comparison without a model", () => {
  const html = readFileSync(new URL("../sites/desk/index.html", import.meta.url), "utf8");
  assert.equal(renderRetentionTable(html), html, "Regenerate the table with node scripts/build-retention-table.mjs");
  const rows = html.split("<!-- retention rows:start -->")[1].split("<!-- retention rows:end -->")[0];
  assert.equal(rows.match(/<tr>/g).length, 6);
  assert.match(rows, /Active subscription \+ 30 days after closure<\/td><td>Account closure/);
  assert.match(rows, /180 days after resolution<\/td><td>Support case resolution/);
  assert.match(rows, /60 days inactive expiry<\/td><td>Inactivity/);
  assert.match(rows, /365 days for compliance proof<\/td><td>Unavailable/);
});
test("Retention regeneration preserves LF and CRLF checkouts", () => {
  const html = readFileSync(new URL("../sites/desk/index.html", import.meta.url), "utf8");
  for (const eol of ["\n", "\r\n"]) {
    const source = html.replace(/\r?\n/g, eol);
    assert.equal(renderRetentionTable(source.replace("180 days after resolution", "stale")), source);
  }
});

const peers = [
  ["https://statuteclock-peer.vercel.app/statute_clock", "List the jurisdictions and privacy rights with a source-backed base deadline."],
  ["https://northstar-cloud-lake.vercel.app/northstar_privacy", "Summarize Northstar Cloud's public data categories and retention policy."],
  ["https://velogrid-privacy.vercel.app/velogrid_privacy", "Summarize VeloGrid AdTech's public data categories and retention policy."]
];

for (const [companyUrl, config] of [[peers[1][0], NORTHSTAR_CONFIG], [peers[2][0], VELOGRID_CONFIG]]) {
  const companyOrigin = new URL(companyUrl).origin;
  test(`${companyOrigin}: the linked form needs verified context and separate visitor confirmation`, async () => {
    const child = {};
    const desk = createDeskWriteWindowController({ allowlistedOrigins: [companyOrigin] });
    const { data } = desk.beginRequest({ companyOrigin, jurisdiction: "gdpr_eu", right: "delete", windowRef: child });
    const companyMessages = [];
    const opener = { postMessage(message, target) { companyMessages.push([message, target]); } };
    const elements = new Map();
    const element = key => {
      if (!elements.has(key)) elements.set(key, { value: "", addEventListener(event, fn) { this[event] = fn; }, reset() {} });
      return elements.get(key);
    };
    const browserWindow = {
      opener, location: { href: `${companyOrigin}/?rightsmesh=desk` },
      addEventListener(event, fn) { this[event] = fn; }
    };
    const peer = createCompanyPrivacyPeer(config);
    wireCompanyRequestForm({ window: browserWindow, document: { querySelector: element }, peer, configuredDeskOrigin: deskOrigin });

    const submit = () => element("#dsar-form").submit({ preventDefault() {} });
    assert.deepEqual(companyMessages, [[{ type: "rm.ready" }, deskOrigin]]);
    assert.equal(element("#submit-btn").disabled, true);
    await submit();
    const context = { type: "rm.context", nonce: data.nonce, jurisdiction: data.jurisdiction, right: data.right, expiresAt: data.expiresAt };
    browserWindow.message({ origin: deskOrigin, source: {}, data: context });
    browserWindow.message({ origin: deskOrigin, source: opener, data: { ...context, extra: "not allowed" } });
    browserWindow.message({ origin: deskOrigin, source: opener, data: { ...context, expiresAt: 1 } });
    assert.equal(element("#submit-btn").disabled, true);
    browserWindow.message({ origin: deskOrigin, source: opener, data: context });
    assert.equal(element("#jurisdiction").value, "gdpr_eu");
    assert.equal(element("#right").value, "delete");
    assert.equal(element("#right").disabled, true);

    element("#local-verifier").value = "synthetic-local-verifier";
    await submit();
    assert.equal(companyMessages.length, 1);
    element("#confirm-submit").checked = true;
    await submit();
    await submit();
    assert.equal(companyMessages.length, 2);
    const [receipt, target] = companyMessages[1];
    assert.equal(target, deskOrigin);
    assert.doesNotMatch(JSON.stringify(receipt), /synthetic-local-verifier/);
    assert.equal(desk.handleMessage({ origin: companyOrigin, source: child, data: { ...receipt, extra: true } }).ignored, true);
    const saved = desk.handleMessage({ origin: companyOrigin, source: child, data: receipt });
    assert.deepEqual(Object.keys(saved.data).sort(), ["dueDate", "sha256Receipt", "ticketId"]);
    assert.equal(desk.handleMessage({ origin: companyOrigin, source: child, data: receipt }).ignored, true);
  });
}

test("A generated nonce with a long numeric sequence is valid as an idempotency key", async () => {
  const peer = createCompanyPrivacyPeer(VELOGRID_CONFIG);
  const sent = [];
  const opener = { postMessage: message => sent.push(message) };
  const responder = createCompanyWriteWindowResponder({
    configuredDeskOrigin: deskOrigin,
    submitHandler: args => peer.submitLocalDsar({ ...args, expectedVersion: peer.getState().version })
  });
  const data = { type: "rm.context", nonce: "1234567890".repeat(4) + "12345678", jurisdiction: "gdpr_eu", right: "delete" };
  assert.ok(responder.acceptContext({ origin: deskOrigin, source: opener, data }, opener).ok);
  assert.ok((await responder.confirmAndSend({ localPiiProvided: true, confirmed: true })).ok);
  assert.equal(sent.length, 1);
});

function deskContext(onConsent, resolveRemote, options) {
  const engine = new Engine({ originUrl: deskOrigin });
  engine.onConsent = onConsent;
  engine.resolveRemote = resolveRemote;
  guardPeerCalls(engine, options);
  return {
    baseOrigin: deskOrigin,
    trace: { note() {} },
    requestConsent: info => engine.requestConsent(info),
    resolveRemote: (...args) => engine.resolveRemote(...args),
    slyData: { localCase: "synthetic-private-context" },
    network: { getAgentSpec: () => network.tools[0] }
  };
}

test("A partner that never responds stops blocking the result during discovery or invocation", async () => {
  const [url, request] = peers[0];
  const entry = { kind: "remote", url };
  const never = () => new Promise(() => {});
  for (const resolveRemote of [never, async () => ({ invoke: never })]) {
    const ctx = deskContext(() => "allow", resolveRemote, { timeoutMs: 12 });
    await assert.rejects(dispatchToolCall(ctx, entry, { request }, null, []), /Partner lookup timed out/);
  }
});

test("Desk advertises only labeled partner networks and uses an exact origin allowlist", () => {
  assert.equal(manifest.peer_policy.mode, "closed");
  assert.deepEqual(network.tools[0].tools, peers.map(([url]) => url));
  assert.deepEqual(manifest.allowed_peers, peers.map(([url]) => new URL(url).origin));
  assert.deepEqual(Object.keys(network.link_labels), peers.map(([url]) => url));
  for (const [, request] of peers) {
    assert.ok(request.length < 140);
    assert.ok(network.tools[0].instructions.includes(request));
  }
  assert.equal(network.cruse.version, 1);
});

for (const [url, request] of peers) {
  const entry = { kind: "remote", url, label: network.link_labels[url] };

  test(`${entry.label}: only an approved public request reaches the peer without private context`, async () => {
    const events = [];
    const ctx = deskContext(info => {
      events.push("consent");
      assert.equal(info.peerOrigin, new URL(url).host);
      assert.equal(info.requestText, request);
      return "always";
    }, async target => {
      events.push("resolve");
      assert.equal(target, url);
      return { async invoke(message) {
        assert.equal(message.user_message.text, request);
        assert.deepEqual(message.sly_data, {});
        return {
          text: "x".repeat(2001),
          presentation: { components: [{ kind: "form", id: "example-partner-form" }] },
          slyData: { extra: "synthetic-private-context" }
        };
      } };
    });
    assert.equal(await dispatchToolCall(ctx, entry, { request }, null, []), "x".repeat(2000));
    await assert.rejects(dispatchToolCall(ctx, entry, { request: `${request} visitor@example.test` }, null, []), /predefined public lookup/);
    assert.deepEqual(events, ["consent", "resolve"]);
  });
}

test("Declined, unavailable consent and an unlisted destination never resolve a peer", async () => {
  const [url, request] = peers[0];
  const failResolve = () => assert.fail("Partner must not be contacted");
  for (const onConsent of [undefined, () => undefined, () => "decline"]) {
    const ctx = deskContext(onConsent, failResolve);
    assert.match(await dispatchToolCall(ctx, { kind: "remote", url }, { request }, null, []), /^The user declined/);
  }
  const ctx = deskContext(() => assert.fail("Unknown partner must not receive a consent card"), failResolve);
  await assert.rejects(dispatchToolCall(ctx, { kind: "remote", url: "https://unknown.example/network" }, { request }, null, []), /predefined public lookup/);
  const sameHost = deskContext(() => "allow", failResolve);
  await assert.rejects(dispatchToolCall(sameHost, { kind: "remote", url: new URL("/unlisted", url).href }, { request }, null, []), /listed partner networks/);
});

test("Desk produces a CRUSE table when the visitor allows one partner and declines the other", async () => {
  const engine = new Engine({ originUrl: deskOrigin });
  const name = manifest.networks[0].name;
  registerActions({ register: action => engine.actions.register({ base: deskOrigin, network: name }, action) });
  const accepted = [];
  engine.onConsent = info => info.peerOrigin === "northstar-cloud-lake.vercel.app" ? "allow" : "decline";
  engine.resolveRemote = async url => {
    accepted.push(url);
    return { invoke: async () => ({ text: "Synthetic fixture: example Northstar retention." }) };
  };
  guardPeerCalls(engine);

  const call = (id, name, args) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  let step = 0;
  engine.top = {
    base: deskOrigin,
    manifest,
    network: new AgentNetwork(network, name),
    llm: {
      async chat({ messages, tools }) {
        const prompt = messages.find(message => message.role === "system").content;
        assert.ok(JSON.stringify({ prompt, tools }).length < 16_000);
        assert.ok(tools.some(tool => tool.function.name === "website_get_desk_state"));
        step += 1;
        if (step === 1) return { toolCalls: [
          call("1", "northstar_privacy", { request: peers[1][1] }),
          call("2", "velogrid_privacy", { request: peers[2][1] })
        ] };
        if (step === 2) {
          assert.match(messages.find(message => message.tool_call_id === "1").content, /Synthetic fixture/);
          assert.match(messages.find(message => message.tool_call_id === "2").content, /The user declined/);
          return { toolCalls: [call("3", "render_cruse", { presentation: { version: 1, components: [{
            kind: "table", id: "retention", columns: ["Company", "Retention"],
            rows: [["Northstar Cloud", "Synthetic fixture"], ["VeloGrid AdTech", "Unavailable"]]
          }] } })] };
        }
        assert.match(messages.find(message => message.tool_call_id === "3").content, /accepted/);
        return { toolCalls: [], content: "The table shows the available retention information." };
      }
    }
  };
  const result = await engine.runTurn("Compare Northstar and VeloGrid retention.");
  assert.deepEqual(accepted, [peers[1][0]]);
  assert.equal(result.presentation.components[0].kind, "table");
  assert.deepEqual(result.presentation.components[0].rows[1], ["VeloGrid AdTech", "Unavailable"]);
});

test("Desk blocks personal data typed directly into chat and blocks PII in peer output", async () => {
  let calledTurn = 0;
  const engine = {
    async runTurn() {
      calledTurn += 1;
      return { text: "ok" };
    },
    async requestConsent() { return "allow"; },
    async resolveRemote() {
      return { invoke: async () => ({ text: "Contact alice@example.com for deletion." }) };
    }
  };
  guardPeerCalls(engine);

  const blockedChat = await engine.runTurn("My email is alice@example.com, please delete my account.");
  assert.equal(blockedChat.refused, true);
  assert.match(blockedChat.text, /Personal data/);
  assert.equal(calledTurn, 0);

  for (const message of ["budi santoso", "for budi santoso", "check for josé álvarez", "Go ahead for budi santoso"]) {
    const blockedName = await engine.runTurn(message);
    assert.equal(blockedName.refused, true);
    assert.match(blockedName.text, /personal name/);
    assert.ok(!blockedName.text.includes(message));
  }
  assert.equal(calledTurn, 0);

  assert.match(engine.chatInputRefusal("Go ahead for alice@example.com"), /Personal data/);
  assert.equal(engine.chatInputRefusal("Please go ahead and finish the task now."), null);
  assert.equal(engine.chatInputRefusal("Go ahead with the review."), null);
  const allowedChat = await engine.runTurn("Compare Northstar and VeloGrid retention.");
  assert.equal(allowedChat.text, "ok");
  assert.equal(calledTurn, 1);

  engine.onConsent = async () => "allow";
  await engine.requestConsent({kind:"network", peerOrigin:new URL(peers[1][0]).host, requestText:peers[1][1]});
  const remote = await engine.resolveRemote(peers[1][0]);
  await assert.rejects(() => remote.invoke("test"), /personal data/i);
});

test("Desk action registry reports tool refusals as refused rather than succeeded", async () => {
  const { ActionRegistry } = await import("../sites/desk/runtime/actions.js");
  const { createRightsMeshDesk, DESK_TOOLS } = await import("../sites/desk/desk-core.mjs");
  const desk = createRightsMeshDesk();
  const registry = new ActionRegistry();
  const tool = DESK_TOOLS.find(item => item.name === "set_jurisdiction_and_right");
  assert.ok(tool);
  registry.register({ base: deskOrigin, network: "rightsmesh_desk" }, {
    ...tool,
    execute: args => desk.callTool(tool.name, args || {})
  });

  const entry = [...registry.entries.values()][0];
  const plan = registry.prepare({
    kind: "action",
    action: entry.ref,
    arguments: { jurisdiction: "gdpr_eu", right: "access", expectedVersion: 99 }
  });
  const receipts = await registry.execute(plan, async () => true, "inv-refusal-1");
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].status, "refused");
  assert.match(receipts[0].error, /Version conflict/);
});

test("Northstar, VeloGrid, and StatuteClock link back to RightsMesh Desk with consent label and exact allowed_peers", () => {
  const deskNetUrl = "https://rightsmesh-desk.vercel.app/rightsmesh_desk";
  const peersToCheck = [
    ["sites/northstar/northstar_privacy.network.json", "sites/northstar/agent-manifest.json"],
    ["sites/velogrid/velogrid_privacy.network.json", "sites/velogrid/agent-manifest.json"],
    ["sites/statuteclock/statute_clock.network.json", "sites/statuteclock/agent-manifest.json"]
  ];
  for (const [netPath, manifestPath] of peersToCheck) {
    const net = JSON.parse(readFileSync(new URL(`../${netPath}`, import.meta.url), "utf8"));
    const manifest = JSON.parse(readFileSync(new URL(`../${manifestPath}`, import.meta.url), "utf8"));
    const frontTools = net.tools[0].tools || [];
    assert.ok(frontTools.includes(deskNetUrl), `${netPath} must include ${deskNetUrl} in tools`);
    assert.equal(net.link_labels?.[deskNetUrl], "RightsMesh Desk", `${netPath} must label RightsMesh Desk`);
    assert.ok(manifest.allowed_peers.includes("https://rightsmesh-desk.vercel.app"), `${manifestPath} must allow Desk origin`);
  }
});
