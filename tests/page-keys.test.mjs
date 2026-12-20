import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

for (const site of ["desk","northstar","velogrid","statuteclock"]) {
  const dir = new URL("../sites/"+site+"/", import.meta.url);
  const read = file => readFileSync(new URL(file, dir),"utf8");
  test(site+" maps credentials before boot under the page CSP", async () => {
    const html = read("index.html");
    const map = html.match(/<script type="importmap">(.*?)<\/script>/)[1];
    assert.ok(html.indexOf(map)<html.indexOf('<script type="module"'));
    assert.equal(JSON.parse(map).imports["./runtime/byok.js"],"./page-keys.js");
    const hash = createHash("sha256").update(map).digest("base64");
    const csp = JSON.parse(read("vercel.json")).headers.find(h=>h.source==="/(.*)").headers.find(h=>h.key==="Content-Security-Policy").value;
    assert.ok(csp.split("script-src ")[1].split(";")[0].includes("'sha256-"+hash+"'"));
    const js = read("site.js");
    assert.ok(js.includes("await preparePageKeys()") && js.indexOf("await preparePageKeys()")<js.indexOf("await boot("));
    const api = await import(new URL("page-keys.js",dir));
    // Node ignores import maps. The fallback must refuse to boot.
    await assert.rejects(api.preparePageKeys(), /storage unavailable/);
  });
  test(site+" keeps key, model and provider together only in page memory", async t => {
    let touches = 0;
    for (const name of ["localStorage","sessionStorage","document"]) {
      const old = Object.getOwnPropertyDescriptor(globalThis,name);
      Object.defineProperty(globalThis,name,{configurable:true,get(){ touches++; throw Error("blocked"); }});
      t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
    }
    const api = await import(new URL("page-keys.js",dir));
    const input = {key:"fictional",router:"https://example.invalid",model:"fixture"};
    const {profile} = api.upsertByokProfile(input);
    api.saveTabByokSetup(profile);
    const second = api.upsertByokProfile({...input,key:"other",router:"https://other.invalid"}).profile;
    assert.deepEqual(api.loadTabByokSetup(),input);
    api.deleteByokProfile(second.id);
    assert.deepEqual(api.loadTabByokSetup(),input);
    api.deleteByokProfile(profile.id);
    assert.equal(api.loadTabByokSetup().key,"");
    api.saveTabByokSetup(api.upsertByokProfile(input).profile);
    api.clearPageKeys();
    assert.equal(api.getSelectedByokProfile(),null);
    assert.equal(api.loadTabByokSetup().key,"");
    assert.equal(api.loadByokStore().profiles.length,0);
    assert.equal(touches,0);
  });
}
