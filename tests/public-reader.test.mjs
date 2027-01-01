import {test} from "node:test";
import assert from "node:assert/strict";
import {readPublic, describeSource, publicRows} from "../kits/public-reader/reader.mjs";

for (const [id, site, count] of [["desk","desk",6],["clock","statuteclock",4],["northstar","northstar",3],["velogrid","velogrid",3]]) {
  test("Public partner reader uses an open, zero-input read on " + id, async () => {
    const {action} = describeSource(id);
    const actions = [];
    const bridge = await import("../sites/" + site + "/bridge/bridge-actions.js");
    bridge.registerActions({register:item => actions.push(item)});
    const tool = actions.find(item => item.name === action);
    assert.equal(tool.effect, "read");
    assert.equal(tool.availability, "bridge");
    assert.ok(tool.callerOrigins.includes("*"));
    assert.equal(tool.inputSchema.required?.length ?? 0, 0);
    const result = await tool.execute({});
    const rows = publicRows(id, result);
    assert.equal(rows.length, count);
    assert.ok(rows.flat().every(field => typeof field === "string" && field.length));
    assert.throws(() => publicRows(id, {ok:true,data:{}}));
    assert.throws(() => publicRows(id, {...result, ok:false}));
    for (const consent of [undefined, false, 1, "yes", {}]) {
      assert.equal(await readPublic(id, () => consent), null);
    }
  });
}
test("Partner reader rejects unknown routes, mismatched sources and ambiguous sharing claims", async () => {
  for (const id of ["get_dsar_status", "constructor", "https://example.org", "__proto__"]) {
    await assert.rejects(readPublic(id, () => true), /Unknown/);
  }
  const data = {originId:"northstar", categories:[{label:"Example",sharedWithThirdParties:false}]};
  assert.throws(() => publicRows("velogrid", {ok:true,data}), /Unexpected/);
  data.originId = "velogrid";
  data.categories[0].sharedWithThirdParties = "false";
  assert.throws(() => publicRows("velogrid", {ok:true,data}), /Unknown sharing/);
});
