import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {inspect,website,checkReceipt,sampleReceipt,nextStep} from "../sites/desk/passport.mjs";
import {summary} from "../sites/desk/passport-ui.js";
import {guardPeerCalls} from "../sites/desk/peer-consent.mjs";
import {seal,unseal} from "../sites/desk/personal.mjs";
import {createRightsMeshDesk} from "../sites/desk/desk-core.mjs";

test("three privacy sites offer directory records without credentials", async()=>{
  for(const name of ["northstar","velogrid","statuteclock"]){
    const file=await readFile(new URL("../sites/"+name+"/agent-manifest.json",import.meta.url));
    const provider=await inspect("https://demo.example.org/"+name,async(url,opts)=>{
      assert.equal(url.href,"https://demo.example.org/"+name+"/agent-manifest.json");
      assert.equal(opts.credentials,"omit");
      assert.equal(opts.redirect,"error");
      assert.equal(opts.referrerPolicy,"no-referrer");
      return new Response(file);
    });
    assert.ok(provider.services.length);
    if(name==="velogrid") assert.ok(provider.capabilities.includes("Open a request form"));
  }
});
test("reject unsafe addresses and broken or oversized manifests",async()=>{
  for(const u of ["http://a.com","https://localhost","https://192.168.1.1","https://a.com/?private=1","https://a@b.org","javascript:void(0)"])
    assert.throws(()=>website(u));
  for(const body of ["{}", "a".repeat(131073),JSON.stringify({networks:[{name:"privacy",front_man:"a",hocon:"https://other.org/file"}]})])
    await assert.rejects(inspect("https://a.org",async()=>new Response(body)));
});
test("signed receipt survives snapshot and binds issuer, ID, ticket and time",async()=>{
  const {data,key}=await sampleReceipt();
  const fingerprint=await checkReceipt(data,key,data.requestId,data.issuer);
  const req={id:data.requestId,company:"Example",area:"UK GDPR",right:"Access",stage:"Sent by me",date:data.received,proof:{data,key,fingerprint}};
  const payload={requests:[req],bundle:createRightsMeshDesk().exportNonPiiVaultBundle()};
  const password="example fixture only";
  const saved=await unseal(await seal(payload,password),password);
  const p=saved.requests[0].proof;
  assert.equal(await checkReceipt(p.data,p.key,req.id,data.issuer),fingerprint);
  for(const change of [{ticket:"CHANGED"},{received:"2025-01-01T00:00:00.000Z"},{issuer:"https://elsewhere.org"},{requestId:"wrong"},{extra:true}]){
    await assert.rejects(checkReceipt({...data,...change},key,req.id,data.issuer));
  }
  await assert.rejects(checkReceipt(data,(await sampleReceipt()).key,req.id,data.issuer));
  await assert.rejects(checkReceipt(data,{...key,d:"private"},req.id,data.issuer));
});
test("passport separates practice records and excludes letter fields",()=>{
  const item={id:"x",company:"Example",demo:true,right:"Access",stage:"Sent by me",email:"private@example.org"};
  const text=summary([item],[]);
  assert.match(text,/Practice · Example/);
  assert.doesNotMatch(text,/@/);
  assert.match(nextStep(item),/confirmation/);
  assert.match(nextStep({...item,ack:true}),/response date/);
});
test("partner activity reports host only, without questions or replies",async()=>{
  const events=[];
  const engine={requestConsent:async()=>"allow",resolveRemote:async()=>({invoke:async()=>"public result"})};
  guardPeerCalls(engine,{activity:message=>events.push(message)});
  engine.onConsent=async()=>"allow";
  await engine.requestConsent({kind:"network",peerOrigin:"statuteclock-peer.vercel.app",requestText:"List the jurisdictions and privacy rights with a source-backed base deadline."});
  const peer=await engine.resolveRemote("https://statuteclock-peer.vercel.app/statute_clock");
  await peer.invoke();
  assert.equal(events.length,3);
  assert.doesNotMatch(events.join(""),/public result/);
});
test("a matching receipt does not assert that the user sent the request",()=>{
  const item={stage:"Draft",id:"a",company:"Sample",proof:{data:{issuer:"https://demo.example.org",ticket:"SAMPLE"}}};
  assert.match(nextStep({...item,ack:true}),/before sending it again/);
  const text=summary([item],[]);
  assert.match(text,/You set each status/);
  assert.match(text,/\nDraft\n/);
  assert.doesNotMatch(text,/Sent by me/);
});
