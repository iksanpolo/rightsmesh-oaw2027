import test from "node:test";
import assert from "node:assert/strict";
import {checkSummary, previewCheck, verifyPublic} from "../kits/public-reader/verify.mjs";
import {readFileSync} from "node:fs";

for (const [id,site] of [["desk","desk"],["clock","statuteclock"],["northstar","northstar"],["velogrid","velogrid"]]) {
  test(id+" matches its public name and requires explicit consent",async () => {
    const m = JSON.parse(readFileSync(new URL("../sites/"+site+"/agent-manifest.json",import.meta.url)));
    assert.equal(previewCheck(id).target.split("/").pop(),m.networks[0].name);
    for (const v of [false,null,1,"yes",{}]) assert.equal(await verifyPublic(id,()=>v),null);
    assert.equal(await verifyPublic(id),null);
  });
}
const item = {id:"manifest",label:"Public manifest",status:"pass"};
const sample = {target:{url:previewCheck("desk").target},counts:{pass:1,warn:0,fail:0},checks:[item]};
test("Report is bounded and scoped to the selected site",async () => {
  await assert.rejects(verifyPublic("https://example.org",()=>true));
  assert.throws(()=>checkSummary("northstar",sample));
  for (const checks of [[],[null],[item,item],[{...item,label:" ".repeat(241)}],
    [{...item,status:"good"}],Array(65).fill(item)]) assert.throws(()=>checkSummary("desk",{...sample,checks}));
  assert.throws(()=>checkSummary("desk",{...sample,counts:{pass:0,warn:0,fail:0}}));
});
test("Warnings and failures survive, unrequested fields do not",()=>{
  const checks = [item,{...item,id:"other",status:"warn"},{...item,id:"last",status:"fail"}];
  const out = checkSummary("desk",{...sample,checks,counts:{pass:1,warn:1,fail:1},untrusted:"not displayed"});
  assert.deepEqual(out.counts,[1,1,1]);
  assert.deepEqual(out.rows.map(row=>row[0]),["pass","warn","fail"]);
  assert.equal(out.untrusted,undefined);
});
