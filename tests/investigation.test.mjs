import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {ActionRegistry} from '../sites/desk/runtime/actions.js';
import {cases} from '../sites/desk/lab-model.mjs';
import {run as desk} from '../sites/desk/lab-core.mjs';
import {run as cloud} from '../sites/northstar/lab-core.mjs';
import {run as ad} from '../sites/velogrid/lab-core.mjs';
import {run as clock} from '../sites/statuteclock/lab-core.mjs';

test('workspace clocks have separate triggers and never certify backup erasure',()=>{
  assert.match(cloud({day:29}).headline,/1 days? left/);
  assert.match(cloud({day:30}).headline,/reached/);
  for(const action of ['pause','withdraw'])assert.match(cloud({action,day:180}).headline,/not started/);
  assert.match(cloud({resolved:'no',day:180}).rows[2][1],/not started/);
  assert.equal(cloud({day:180}).rows[3][1],'Unknown');
});
test('optional sharing and targeting require a profile, essential flows stay on',()=>{
  for(let bits=0;bits<16;bits++){
    const [analytics,profile,share,ads]=[1,2,4,8].map(b=>bits&b?'on':'off');
    const {rows}=ad({analytics,profile,share,ads});
    assert.deepEqual(rows.slice(0,6).map(r=>r[1].endsWith('On')),[!!(bits&1),!!(bits&2),(bits&6)===6,(bits&10)===10,true,true]);
  }
});
test('dispute replay shows missing dates, notice, reason, lateness and ceiling',()=>{
  assert.match(clock({receipt:'missing'}).headline,/Cannot/);
  assert.match(clock({receipt:'later'}).rows[0][2],/2026-12-16/);
  assert.match(clock({claim:'mar'}).next,/ceiling/);
  assert.match(clock({notice:'late'}).next,/after base/);
  assert.match(clock({notice:'bare'}).next,/reason/);
  assert.match(clock({notice:'none'}).next,/notice/);
  assert.equal(clock({stage:1}).rows.length,1);
});
for(const story of Object.keys(cases))test(story+' has two distinct findings and exactly one changed input',()=>{
  const a=desk({story,stage:5}),b=desk({story,stage:5,fork:'alternate'});
  assert.notEqual(a.headline,b.headline);
  assert.equal(a.evidence.reduce((sum,{input},i)=>sum+Object.keys(input).filter(k=>input[k]!==b.evidence[i].input[k]).length,0),1);
  for(const fork of ['original','alternate'])for(let stage=1;stage<=5;stage++){
    const result=desk({story,stage,fork});
    assert.equal(result.rows.length,stage);
    assert.equal(result.issuerVerified,false);
    for(const {peer,input,result:expected} of result.evidence)
      assert.deepEqual(({northstar:cloud,velogrid:ad,statuteclock:clock})[peer](input),expected);
  }
});
for(const [site,count] of Object.entries({desk:4,northstar:3,velogrid:3,statuteclock:3})){
  test(site+' exposes bounded practice tools through the browser registry',async()=>{
    const {registerLab,receipt,digest}=await import('../sites/'+site+'/lab-core.mjs');
    const {registerActions}=await import('../sites/'+site+'/site-actions.js');
    const all=[],lab=[];
    registerLab({register:t=>lab.push(t)});
    registerActions({register:t=>all.push(t)});
    assert.equal(lab.length,count);
    const registry=new ActionRegistry();
    for(const tool of lab){
      assert.ok(all.some(t=>t.name===tool.name));
      assert.equal(tool.effect,'read');
      assert.ok(JSON.parse(read('sites/'+site+'/agent-manifest.json')).actions.agentTools.includes(tool.name));
      registry.register({base:'https://example.com/',network:'practice'},tool);
      assert.equal((await tool.execute({email:'forbidden'})).ok,false);
      assert.equal((await tool.execute({stage:99})).ok,false);
      const entry=[...registry.entries.values()].at(-1);
      const plan=registry.prepare({kind:'action',action:entry.ref,arguments:{}});
      const receipts=await registry.execute(plan,async()=>true,'practice-'+tool.name);
      assert.equal(receipts[0].status,'succeeded');
    }
    const {record,sha256}=await receipt({});
    assert.equal(await digest(record),sha256);
    assert.notEqual(await digest({...record,issuerVerified:true}),sha256);
    for(const file of ['core.mjs','ui.mjs','style.css',...(site==='desk'?[]:['responder.mjs','responder.html'])])
      assert.equal(read('sites/'+site+'/lab-'+file,'utf8'),read('kits/investigation/'+file,'utf8'));
  });
}
test('company promise is dated and compared separately from the calendar ceiling',()=>{
  const result=desk({story:'promise',stage:5});
  assert.match(result.rows[1][2],/Verified 2026-11-02 · 14 calendar days/);
  assert.match(result.rows[1][1],/2026-11-16/);
  assert.match(result.rows[3][2],/2027-01-15/);
  assert.match(result.headline,/exceeds service target/);
  assert.match(desk({story:'promise',stage:5,fork:'alternate'}).headline,/Beyond calendar ceiling/);
  assert.ok(ad({}).rows.every(row=>row.every(field=>typeof field==='string'&&field.length)));
});
test('Desk practice peer checks reject arbitrary origins, extra fields and non-page contexts',async()=>{
  const {registerActions}=await import('../sites/desk/site-actions.js');
  const tools=[];
  registerActions({register:t=>tools.push(t)});
  const check=tools.find(t=>t.name==='check_practice_source');
  for(const args of [{peer:'other',story:'ghost'},{peer:'velogrid',story:'ghost',note:'unexpected'},{peer:'statuteclock',story:'ghost'}]){
    assert.equal((await check.execute(args)).ok,false);
  }
  assert.ok(JSON.parse(read('sites/desk/agent-manifest.json')).actions.agentTools.includes(check.name));
});

test('each Desk preview points to a distinct supported Practice Lab story',()=>{
  const html=read('sites/desk/index.html','utf8');
  const presets=[...html.matchAll(/data-preset="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(presets.length,3);
  assert.equal(new Set(presets).size,presets.length);
  for(const story of presets) assert.ok(Object.hasOwn(cases,story));
});

test('Desk preview and original review use identical findings and source results',async()=>{
  const {previewCase}=await import('../sites/desk/workspace.js');
  const html=read('sites/desk/index.html','utf8');
  for(const [,story] of html.matchAll(/data-preset="([^"]+)"/g)){
    const preview=previewCase(story);
    const review=desk({story,stage:5,fork:'original'});
    assert.equal(preview.verdict,review.headline);
    assert.deepEqual(preview.checks.slice(0,3).map(row=>row[1]),review.evidence.map(e=>e.result.headline));
    if(story==='ghost')for(const value of [preview.verdict,preview.question,...preview.checks.map(row=>row[1])])
      assert.ok(html.includes('>'+value+'<'),value);
  }
});
