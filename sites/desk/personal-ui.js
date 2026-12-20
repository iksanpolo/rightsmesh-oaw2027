import {clearPageKeys} from "./page-keys.js";
import {openDeskSection} from './workspace.js';
import {watchSession} from "./session-lock.mjs";
import {setupPassport,passportRow} from "./passport-ui.js";
import {setupServices,logEvent} from "./services.js";
import {checkReceipt} from "./passport.mjs";
import {warnings} from "./plan.mjs";
import {companies, recipient, stages, issues, seal, unseal} from "./personal.mjs";
import {byId as $, element, action} from "./desk-vault-ui.js";
import {deskInstance} from "./desk-core.mjs";

const key = "rightsmesh.personal.v1";
const note = text => $("storage-note").textContent = text;
const bundle = () => deskInstance.exportNonPiiVaultBundle({includeEvidence:true});
const snapshot = () => ({requests,bundle:bundle()});
const signature = data => JSON.stringify([data.requests,data.bundle.entries]);
let resume, refreshDraft;
let requests = [], saved = null, fingerprint, busy=false;

function renderList(){
  // Keep the track button and duplicate warnings in sync after list edits.
  refreshDraft?.();
  const list = $("cases");
  list.replaceChildren();
  $("passport-download").disabled=!requests.length && !deskInstance.getVaultEntries().length;
  for(const item of requests) item.id ||= crypto.randomUUID();
  if (!requests.length) list.append(element("p","No requests yet. Prepare a draft and choose Track this request."));
  for(const item of requests){
    const row = element("article");
    const title = item.company+" · "+item.right;
    const status = element("select");
    status.setAttribute("aria-label","Status for "+title);
    for(const stage of stages) status.add(new Option(stage,stage));
    status.value = item.stage;

    status.onchange = () => {
      if(status.value==="Sent by me" && !confirm("Have you actually submitted this request?")) {
        status.value=item.stage;
        return;
      }
      item.stage=status.value;
      logEvent("You changed a request status to "+item.stage+".");
      item.date=new Date().toISOString();
      renderList();
    };
    row.append(element("strong",(item.demo?"Practice · ":"")+title),element("div",item.area+" · Updated "+new Date(item.date).toLocaleString()), status,
      ...(!item.demo && item.right!=="Opt out of sale or sharing"?[action("Rebuild letter",()=>resume(item))]:[]),
      action("Remove from list",()=>{
        if(!confirm("Remove this request from this session? Save again to update your encrypted snapshot.")) return;
        requests=requests.filter(value=>value!==item);
        renderList();
      }));
    passportRow(row,item,requests,renderList);
    list.append(row);
  }
  if(!busy) note(fingerprint===signature(snapshot())?"Saved locally with encryption.":"Session only for new changes. Save a snapshot to keep them.");
}

function setupStorage(renderVault){
  const session = watchSession(key,()=>saved,()=>!!fingerprint,()=>{
    clearPageKeys();
    document.body.dataset.locked="true";
    requests=[];
    saved=fingerprint=null;
    for (const input of document.querySelectorAll("input,textarea")) input.value="";
    document.body.replaceChildren(element("p","Desk locked. Reload to start a fresh session."));
    location.reload();
  });
  $("lock-tabs").onclick=()=>{
    if(confirm("Lock open Desk tabs in this browser? Unsaved work will be lost. Current chat keys will be cleared. Encrypted snapshots and downloads stay on this device.")) session.lockAll();
  };
  const buttons = ["persist","restore","forget"];
  function controls(){
    $("persist").disabled=busy || (saved!==null && !fingerprint);
    $("restore").disabled=busy || saved===null || !!fingerprint;
    $("forget").disabled=busy || saved===null;
  }
  try {
    saved=localStorage.getItem(key);
    if(saved!==null){
      $("storage").open=true;
      note("Saved snapshot found. Unlock before starting new work.");
    }
  } catch {
    buttons.forEach(id=>$(id).disabled=true);
    note("Storage unavailable. This session still works.");
    return;
  }
  controls();
  async function operate(id){
    if(busy || session.closed()) return;
    if(id!=="restore" && !navigator.locks) return note("Saving and deleting require a browser with Web Locks. Use a supported browser on HTTPS.");
    const expected=saved;
    busy=true;
    controls();
    const password=$("phrase").value;
    $("phrase").value="";
    try {
      if(id==="forget"){
        if(!confirm("Delete the encrypted snapshot and clear open Desk tabs in this browser? Unsaved work will be lost. Existing downloads and clipboard copies remain.")) return;
        const deleted=await session.mutate(expected,()=>{
          localStorage.removeItem(key);
          saved=null;
          fingerprint=null;
          session.lockAll();
        });
        if(!deleted && !session.closed()) note("Snapshot changed elsewhere. Reload before deleting.");
        return;
      }
      if(id==="restore"){
        const changed=()=>session.closed() || localStorage.getItem(key)!==saved;
        const stale="Saved snapshot changed or was deleted in another tab. Reload before unlocking.";
        if(changed()) return note(stale);
        const data=await unseal(saved,password);
        for(const item of data.requests){
          if(item.proof && await checkReceipt(item.proof.data,item.proof.key,item.id,item.origin)!==item.proof.fingerprint) throw Error();
        }
        if(changed()) return note(stale);
        if(requests.length || deskInstance.getVaultEntries().length) {
          note("Unlock in a fresh tab to avoid replacing current records.");
          return;
        }
        if(!deskInstance.importVaultJson(JSON.stringify(data.bundle)).ok) throw Error();
        requests=data.requests;
        logEvent("Unlocked the encrypted snapshot on this device.");
        fingerprint=signature(snapshot());
        renderList();
        renderVault();
        note("Snapshot unlocked. Save again after changes. Use Lock Desk tabs when finished.");
        return;
      }
      if(password.trim().length<12) return note("Use a passphrase of 12 or more characters.");
      if(saved!==null) {
        if(!confirm("Replace the snapshot? Other tabs using the old snapshot will lock and lose unsaved changes.")) return;
        await unseal(saved,password);
      }
      if(session.closed()) return;
      const data=structuredClone(snapshot());
      const encrypted=await seal(data,password);
      if(session.closed()) return;
      const written=await session.mutate(expected,()=>{
        localStorage.setItem(key,encrypted);
        saved=encrypted;
      });
      if(session.closed()) return;
      if(!written) return note("Snapshot changed elsewhere. Reload before saving.");
      logEvent("Saved an encrypted snapshot in this browser.");
      fingerprint=signature(data);
      note(fingerprint===signature(snapshot())?"Encrypted snapshot saved. Use Lock Desk tabs when finished.":"Saved earlier changes. Save again for newer edits.");
    } catch {
      if(session.closed()) return;
      note("Unable to complete. Check your passphrase, storage space and snapshot integrity.");
    } finally {
      busy=false;
      if(!session.closed()) controls();
    }
  }
  buttons.forEach(id=>$(id).onclick=()=>operate(id));
  const receipts=$("vault-list");
  new MutationObserver(()=>{
    if(session.closed()) return;
    $("passport-download").disabled=!requests.length && !deskInstance.getVaultEntries().length;
    $("receipt-count").textContent="View receipts ("+deskInstance.getVaultEntries().length+")";
    if(fingerprint && fingerprint!==signature(snapshot())) note("Unsaved changes. Save your snapshot again.");
  }).observe(receipts,{childList:true,subtree:true});
}

export function setupPersonal({generate,change,refresh,renderVault}){
  renderList();
  refreshDraft = refresh;
  setupStorage(renderVault);
  setupPassport(()=>requests,renderList,deskInstance);
  let links=[];
  setupServices(sites=>{
    links=sites.map(site=>({
      name:site.host+new URL(site.url).pathname.replace(/\/$/,""),source:site.url,
      demo:site.url==="https://northstar-cloud-lake.vercel.app/" || site.url==="https://velogrid-privacy.vercel.app/",
      note:site.capabilities.length?"The site offers these options. "+site.capabilities.join(". ")+".":"Check the site before sharing any details.",
      manual:true
    }));
    search();
  });
  const law=$("desk-jurisdiction"), right=$("desk-right"), target=$("local-company-email");
  let step=0, goal, company, tracked;
  const labels=["What would you like to do?","Which company holds your data?","Confirm your region"];
  function go(n){
    step=n;
    ["goals","directory","region"].forEach((id,i)=>$(id).hidden=n!==i);
    $("progress").textContent="Step "+(n+1)+" of 3";
    $("guide-title").textContent=labels[n];
    $("previous").hidden=!n;
    $("guide-title").focus();
  }
  $("previous").onclick=()=>go(step-1);
  ["See my data","Correct my data","Delete my data","Get a portable copy","Withdraw my consent","Limit use of my data"].forEach((label,i)=>{
    $("goals").append(action(label,()=>{goal=right.options[i].value;go(1)}));
  });
  let chosen;
  function choose(value){
    chosen=value;
    go(2);
    $("guide-title").textContent=chosen.name+" · "+labels[2];
  }
  function search(){
    $("matches").replaceChildren();
    [...companies,...links].filter(c=>c.name.toLowerCase().includes($("lookup").value.toLowerCase()))
      .forEach(c=>$("matches").append(action(c.name,()=>choose(c))));
    if(!$("matches").childElementCount) $("matches").textContent="No match. Add a company below.";
  }
  $("lookup").oninput=search;
  search();
  $("custom").onclick=()=>{
    const name=$("other").value.trim();
    if(!name || name.includes("@")) return $("other").focus();
    choose(companies.find(c=>c.name.toLowerCase()===name.toLowerCase()) || {name});
  };
  for(const opt of law.options) $("area").add(opt.cloneNode(true));
  $("area").onchange=()=>$("prepare").disabled=!$("area").value;
  function route(){
    const box=$("route");
    box.replaceChildren();
    box.hidden=!company;
    if(!company) return;
    if(company.demo) box.append(element("p","Practice only. Use made-up details.","caution"));
    box.append(element("strong",company.name+" · "+(company.checked?"Checked "+company.checked:"Custom company")),
      element("p",company.note || "Verify the privacy email on the official company website before sending."));
    for(const [text,url] of [[company.manual?"Open website":"Official policy",company.source],["Open privacy portal",company.portal]]){
      if(!url) continue;
      const link=element("a",text);
      link.href=url;
      link.target="_blank";
      link.rel="noopener noreferrer";
      link.onclick=()=>logEvent("Opened "+link.hostname+". No draft was attached.");
      box.append(link," ");
    }
    if(company.source) box.append(action("Use another recipient",()=>{
      company=null;
      target.value="";
      target.readOnly=false;
      tracked=null;
      route();
      refresh();
    }));
  }
  function sync(){
    tracked=null;
    target.readOnly=!!company?.source;
    if(company?.source) target.value=recipient(company,right.value);
    route();
  }
  resume = item => {
    chosen=[...companies,...links].find(c=>c.name===item.company) || {name:item.company};
    goal=Array.from(right.options).find(o=>o.text===item.right)?.value;
    $("area").value=Array.from(law.options).find(o=>o.text===item.area)?.value || "";
    if(!goal || !$("area").value) return note("Select the request type and region again in the guide.");
    prepare(item);
  };
  $("prepare").onclick=()=>prepare();
  async function prepare(item){
    law.value=$("area").value;
    right.value=goal;
    company=chosen;
    target.value="";
    $("local-account-ref").value="";
    $("local-name").value="";
    $("local-email").value="";
    $("lookup").value="";
    $("other").value="";
    search();
    $("area").value="";
    $("prepare").disabled=true;
    $("desk-industry").value="general";
    sync();
    tracked=item;
    change();
    await generate();
    document.querySelector(".draft-details").open=true;
    go(0);
    openDeskSection("panel1-heading");
  };
  target.addEventListener("input",()=>{tracked=null;});
  for(const field of [law,right]) field.addEventListener("change",sync);
  $("copy-letter").onclick=async()=>{
    refresh();
    if($("copy-letter").disabled) return;
    try{
      await navigator.clipboard.writeText($("draft-preview").value);
      $("tracked").textContent="Copied to your clipboard. Review before submitting.";
    } catch { $("draft-preview").select(); $("tracked").textContent="Use your device’s Copy command."; }
  };
  $("track").onclick=()=>{
    if(requests.includes(tracked)) return openDeskSection("requests");
    tracked={id:crypto.randomUUID(),demo:!!company?.demo,policyOrigin:company?.source?new URL(company.source).origin:"",company:company?.name || target.value.split("@")[1] || "Manual request",
      area:law.selectedOptions[0].text,right:right.selectedOptions[0].text,stage:stages[0],date:new Date().toISOString()};
    requests.unshift(tracked);
    logEvent("Added a draft to this tab. Nothing was sent.");
    refresh();
    renderList();
    $("tracked").textContent="Added as a draft. Change status after submission.";
    openDeskSection("requests");
  };
  return (body,href)=>{
    const portal=!!company?.source && !target.value;
    const errors=issues({body,portal,name:$("local-name").value,email:$("local-email").value,to:target.value});
    const link=$("btn-open-email");
    link.removeAttribute("href");
    link.setAttribute("aria-disabled","true");
    link.hidden=portal;
    $("copy-letter").disabled=!body || errors.length>0;
    $("track").disabled=!body;
    $("track").textContent=requests.includes(tracked)?"View tracked request":"Track this request";
    $("email-note").hidden=portal;
    target.closest(".field").hidden=portal;
    $("tracked").textContent="";
    const candidate={company:company?.name||target.value.split("@")[1],right:right.selectedOptions[0].text,area:law.selectedOptions[0].text,stage:"Draft"};
    $("draft-risks").textContent=body?warnings(candidate,requests.filter(r=>r!==tracked)).join(" "):"";
    $("checks").textContent=!body?"":errors.join(" ") || (portal?"Copy and review before using the official channel.":"Review the recipient and letter before sending.");
    if(body && !errors.length && !portal){
      link.href=href;
      link.removeAttribute("aria-disabled");
    }
  };
}
