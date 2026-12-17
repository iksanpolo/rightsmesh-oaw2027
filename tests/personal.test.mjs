import test from "node:test";
import assert from "node:assert/strict";
import { companies, issues, recipient, seal, unseal } from "../sites/desk/personal.mjs";
import { createRightsMeshDesk } from "../sites/desk/desk-core.mjs";

const valid={name:"Sample",email:"sample@example.org",to:"privacy@example.com",body:"Please correct my data."};
const password="temporary fixture only";
const payload={requests:[{company:"Example",right:"Access",area:"UK GDPR",stage:"Draft",date:new Date().toISOString()}],
  bundle:createRightsMeshDesk().exportNonPiiVaultBundle({includeEvidence:true})};

test("directory lists distinct HTTPS policy sources and scopes Mozilla corrections",()=>{
  assert.equal(new Set(companies.map(c=>c.name)).size,5);
  for(const company of companies){
    assert.equal(new URL(company.source).protocol,"https:");
    assert.ok(Date.parse(company.checked));
  }
  const mozilla=companies.find(c=>c.name==="Mozilla");
  assert.equal(recipient(mozilla,"delete"),"");
  assert.equal(recipient(mozilla,"correct"),"compliance@mozilla.com");
  assert.equal(recipient(companies.find(c=>c.name==="GitHub"),"access"),"privacy@github.com");
});
test("letter rejects missing fields, placeholders and injected recipients",()=>{
  assert.deepEqual(issues(valid),[]);
  for(const bad of [{name:" "},{email:"x"},{body:"[YOUR FULL NAME]"},{to:""},{to:"a@b.com,c@d.org"},{to:"a@b.com?bcc=test"},{to:"a%0D%0A@example.org"}]){
    assert.ok(issues({...valid,...bad}).length);
  }
  assert.deepEqual(issues({...valid,to:"",portal:true}),[]);
});
test("case list survives encrypted round trip with fresh salt and IV",async()=>{
  const first=await seal(payload,password);
  assert.ok(!first.includes("Example"));
  assert.notEqual(first,await seal(payload,password));
  assert.deepEqual(await unseal(first,password),payload);
});
test("wrong passphrases and modified ciphertext are refused",async()=>{
  const saved=await seal(payload,password);
  await assert.rejects(unseal(saved,"incorrect fixture"));
  const parts=JSON.parse(saved);
  parts[3]=(parts[3][0]==="A"?"B":"A")+parts[3].slice(1);
  await assert.rejects(unseal(JSON.stringify(parts),password));
});
test("invalid records and short passphrases cannot overwrite a snapshot",async()=>{
  await assert.rejects(seal(payload,"short"));
  await assert.rejects(seal({...payload,bundle:{bad:true}},password));
  await assert.rejects(seal({...payload,requests:[{}]},password));
});
