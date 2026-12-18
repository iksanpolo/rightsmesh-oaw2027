import test from "node:test";
import assert from "node:assert/strict";
import {checkReceipt,sampleReceipt} from "../sites/desk/passport.mjs";
import {matchesIssuer,receiptState} from "../sites/desk/issuer.mjs";
import {summary} from "../sites/desk/passport-ui.js";
import {createRightsMeshDesk} from "../sites/desk/desk-core.mjs";
import {readVault} from "../sites/desk/portable.mjs";
const {data,key}=await sampleReceipt();
const fingerprint=await checkReceipt(data,key,data.requestId,data.issuer);
const item={id:data.requestId, company:"Example",policyOrigin:"https://policy.example.org", origin:data.issuer,proof:{data,fingerprint},stage:"Draft",right:"Access",area:"Example"};
const now=Date.parse(data.received);
const binding={company:item.company,policyOrigin:item.policyOrigin,issuer:item.origin,fingerprint,revoked:false,from:data.received,until:new Date(now+5000).toISOString()};
test("a matching signature and saved trust flags never confer issuer identity",()=>{
  assert.equal(receiptState({...item,ack:true,verified:true}).ack,false);
  assert.match(summary([item],[]),/Company identity is unconfirmed/);
  assert.match(summary([item],[]),/Draft/);
});
test("issuer approval is bound to the case, policy, key and active review period",()=>{
  assert.ok(matchesIssuer(item,[binding],now));
  for(const delta of [{company:"Different"},{policyOrigin:data.issuer},{issuer:item.policyOrigin},{revoked:true},{fingerprint:"different"},{from:binding.until}])
    assert.equal(matchesIssuer(item,[{...binding,...delta}],now),false);
  assert.equal(matchesIssuer(item,[binding],now+5000),false);
  assert.equal(matchesIssuer({...item,demo:true},[binding],now),false);
});
test("private evidence drops legacy personal-data assertion, older v1 files still import",async()=>{
  const desk=createRightsMeshDesk();
  const full=desk.exportNonPiiVaultBundle({includeEvidence:true});
  assert.equal(full.schema,"rightsmesh-evidence-vault/v2");
  assert.equal("personalDataIncluded" in full,false);
  const legacy=JSON.stringify(desk.exportNonPiiVaultBundle());
  assert.equal(await readVault(legacy,""),null);
  assert.ok(desk.importVaultJson(await readVault(legacy,"",()=>true)).ok);
});
