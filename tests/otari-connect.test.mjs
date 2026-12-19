import assert from "node:assert/strict";
import test from "node:test";

const sites = {
  desk: "rightsmesh-desk",
  northstar: "northstar-cloud-lake",
  statuteclock: "statuteclock-peer",
  velogrid: "velogrid-privacy"
};

for (const [site, host] of Object.entries(sites)) {
  test(`${site} uses the selected Otari API through sign-in and key exchange`, async t => {
    const { OtariConnect } = await import(`../sites/${site}/runtime/otari-connect.js`);
    const origin = `https://${host}.vercel.app`;
    const storage = new Map();
    let authorization;
    let restored;
    let exchange;
    const location = {
      origin, pathname: "/", search: "?return=desk", hash: "#assistant",
      assign(url) { authorization = new URL(url); }
    };
    const browserGlobals = {
      location,
      history: { replaceState(_, __, url) { restored = url; } },
      sessionStorage: {
        setItem: (key, value) => storage.set(key, value),
        getItem: key => storage.get(key),
        removeItem: key => storage.delete(key)
      }
    };
    for (const [key, value] of Object.entries(browserGlobals)) {
      const original = Object.getOwnPropertyDescriptor(globalThis, key);
      Object.defineProperty(globalThis, key, { value, configurable: true });
      t.after(() => {
        if (original) Object.defineProperty(globalThis, key, original);
        else delete globalThis[key];
      });
    }
    t.mock.method(globalThis, "fetch", async (url, options) => {
      exchange = { url, options };
      return Response.json({ access_token: "test-key" });
    });
    const saved = t.mock.method(OtariConnect, "saveKey", () => {});

    for (const [region, issuer] of [["us", "https://api.otari.ai"], ["eu", "https://eu.api.otari.ai"]]) {
      location.search = "?return=desk";
      await OtariConnect.start(region);
      assert.equal(authorization.origin + authorization.pathname, `${issuer}/api/v1/oauth/apps/authorize`);
      assert.equal(authorization.searchParams.get("redirect_uri"), origin + "/");
      const state = authorization.searchParams.get("state");
      location.search = "?" + new URLSearchParams({ code: "test-code", state, iss: issuer });
      assert.equal((await OtariConnect.finish()).status, "connected");
      assert.equal(restored, "/?return=desk#assistant");
      assert.equal(exchange.url, `${issuer}/api/v1/oauth/apps/token`);
      assert.equal(exchange.options.body.get("code"), "test-code");
      assert.equal(exchange.options.body.get("redirect_uri"), origin + "/");
      assert.equal(exchange.options.redirect, "error");
      assert.equal(await OtariConnect.finish(), null);
    }

    await OtariConnect.start("eu");
    location.search = "?" + new URLSearchParams({
      code: "test-code",
      state: authorization.searchParams.get("state"),
      iss: "https://api.otari.ai"
    });
    exchange = null;
    assert.equal((await OtariConnect.finish()).status, "failed");
    assert.equal(exchange, null);
    assert.equal(saved.mock.callCount(), 2);
  });
}
