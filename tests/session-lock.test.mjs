import test from "node:test";
import assert from "node:assert/strict";
import {watchSession} from "../sites/desk/session-lock.mjs";

// Each test runs with a private mock origin. No browser storage is touched.
function setup(t,unlocked=true){
  const values=new Map([["vault","saved"]]);
  let calls=0;
  for(const [key,value] of Object.entries({
    window:new EventTarget(),document:new EventTarget(),BroadcastChannel:undefined,
    localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}
  })){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
  const session=watchSession("vault",()=>"saved",()=>unlocked,()=>calls++);
  return {session,values,calls:()=>calls};
}
test("resumed tab with a replaced snapshot locks exactly once",t=>{
  const {session,values,calls}=setup(t);
  window.dispatchEvent(new Event("focus"));
  assert.equal(session.closed(),false);
  values.set("vault","replacement");
  window.dispatchEvent(new Event("pageshow"));
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(calls(),1);
});
test("snapshot replacement preserves an unrelated tab, deletion clears it",t=>{
  const {session,values}=setup(t,false);
  values.set("vault","replacement");
  window.dispatchEvent(new Event("focus"));
  assert.equal(session.closed(),false);
  values.delete("vault");
  window.dispatchEvent(new Event("focus"));
  assert.equal(session.closed(),true);
});
test("explicit lock preserves encrypted storage and notifies the second session",t=>{
  const {session,values}=setup(t);
  const peer=watchSession("vault",()=>"saved",()=>false,()=>{});
  session.lockAll();
  assert.equal(values.get("vault"),"saved");
  window.dispatchEvent(new Event("focus"));
  assert.ok(session.closed() && peer.closed());
});

test("concurrent writes and deletes reject a stale snapshot or lock marker",async t=>{
  const {session,values}=setup(t);
  const other=watchSession("vault",()=>"saved",()=>true,()=>{});
  let queue=Promise.resolve();
  const locks={request(name,fn){assert.equal(name,"vault");return queue=queue.then(fn)}};
  for(const [a,b] of [["new","other"],["new",null],[null,"new"]]){
    values.set("vault","saved");
    const write=(tab,value)=>tab.mutate("saved",()=>value===null?values.delete("vault"):values.set("vault",value),locks);
    assert.deepEqual(await Promise.all([write(session,a),write(other,b)]),[true,false]);
    assert.equal(values.get("vault")??null,a);
  }
  values.set("vault.lock","changed");
  assert.equal(await other.mutate(null,()=>assert.fail(),locks),false);
});
