import {openDeskSection} from './workspace.js';
import {byId as $, action, element, downloadText} from "./desk-vault-ui.js";
import {checkReceipt, nextStep} from "./passport.mjs";
import {warnings, calendar} from "./plan.mjs";
import {receiptState} from "./issuer.mjs";
import {logEvent} from "./services.js";

function field(parent,text,type,value=""){
  const label=element("label",text);
  const input=element("input");
  input.type=type;
  if(type==="checkbox") input.checked=!!value;
  else input.value=value;
  label.append(input);
  parent.append(label);
  return input;
}

function verifyBox(row,item,refresh){
  const box=element("details");
  box.append(element("summary","Check a signed receipt"),
    element("p","Use this request ID when contacting the company. Only services that support RightsMesh receipts can sign it."),
    element("code",item.id),
    element("p","No company keys are currently approved. Get the public key separately from the company’s official website. A matching signature only proves that the owner of that key signed the receipt."));
  const origin=field(box,"Receipt issuer origin, such as https://company.example","url",item.proof ? item.origin : "");
  if(item.proof) origin.readOnly=true;
  const key=field(box,"Company public key file (JWK)","file");
  const file=field(box,"Signed receipt file (JSON)","file");
  const feedback=element("p");
  feedback.setAttribute("role","status");
  const read=async input=>{
    const f=input.files[0];
    if(!f || f.size>8192) throw Error();
    return JSON.parse(await f.text());
  };
  box.append(action("Check signature",async()=>{
    try{
      const data=await read(file);
      const jwk=await read(key);
      const issuer=origin.value.trim().replace(/\/$/,"");
      if(item.proof && item.origin!==issuer) throw Error();
      const fingerprint=await checkReceipt(data,jwk,item.id,issuer);
      if(item.proof && item.proof.fingerprint!==fingerprint) throw Error();
      if(!box.isConnected || document.body.dataset.locked) return;
      if(!confirm("Link ticket "+data.ticket+" claiming "+issuer+" to "+item.company+"?\nKey fingerprint (SHA-256, Base64)\n"+fingerprint+"\nCompare with an independent official source. Matching a supplied key alone does not verify the company.")) return;
      item.origin=issuer;
      item.proof={data,key:{kty:jwk.kty,crv:jwk.crv,x:jwk.x,y:jwk.y},fingerprint};

      item.date=new Date().toISOString();
      logEvent("Checked a signed receipt locally and linked it to a request.");
      refresh();
    }catch{
      feedback.textContent="Could not verify this receipt. Check the files, website address, request ID and public key.";
      logEvent("Receipt check failed. No receipt was linked.");
    }
  }), feedback);
  row.append(box);
}

export function passportRow(row,item,all,refresh){
  const proof=item.proof;
  const state=receiptState(item);
  row.append(element("p",nextStep(state)));
  if(proof){
    row.append(element("p",state.issuerNote+" "+proof.data.issuer+" · "+proof.data.ticket+" · "+proof.data.received),
      element("p","Key fingerprint (SHA-256, Base64) · "+proof.fingerprint),
      action("Save signed receipt (unencrypted)",()=>{
        if(confirm("This file includes your request ID and ticket. Save an unencrypted copy?"))
          downloadText(JSON.stringify(proof.data),"receipt.json","application/json");
      }));
  }
  if(item.due || item.target || item.reminder) row.append(element("p",[
    item.due && "Estimated response "+item.due, item.target && "Company target "+item.target,
    item.reminder && "Follow up "+item.reminder].filter(Boolean).join(" · ")));
  if(item.demoTicket) row.append(element("p","Demo ticket "+item.demoTicket+" · See Evidence Vault for details."));
  for(const message of warnings(state,all)) row.append(element("p",message,"caution"));
  const dates=element("details");
  dates.append(element("summary","Check dates and set a reminder"));
  const clock=element("a","Estimate a date in StatuteClock");
  clock.href="https://statuteclock-peer.vercel.app/";
  clock.target="_blank";
  clock.rel="noopener noreferrer";
  clock.onclick=()=>logEvent("Opened StatuteClock without sending case details.");
  dates.append(clock,element("p","Enter your estimate below. Leave it blank if you are unsure."));
  const due=field(dates,"Estimated response date","date",item.due);
  const target=field(dates,"Date the company promised","date",item.target);
  const extension=field(dates,"The company asked for more time","checkbox",item.extension);
  const reason=field(dates,"The company gave a reason","checkbox",item.reason);
  const reminder=field(dates,"When to follow up","date",item.reminder || item.due);
  const feedback=element("p");
  feedback.setAttribute("role","status");
  dates.append(action("Apply dates",()=>{
    Object.assign(item,{due:due.value,target:target.value,extension:extension.checked,
      reason:reason.checked?"given":"",reminder:reminder.value,date:new Date().toISOString()});
    logEvent("Updated dates in this tab.");
    refresh();
  }),action("Download calendar event",async()=>{
    try{
      const file=await calendar(reminder.value || due.value,item.id);
      downloadText(file,"follow-up.ics","text/calendar");
      feedback.textContent="Import the file into your calendar. Choose any alerts there.";
      logEvent("Created a calendar file without the company name or ticket.");
    }catch{ feedback.textContent="Choose a follow-up date or an estimated response date first."; }
  }),feedback);
  row.append(dates);
  if(!item.demo) verifyBox(row,item,refresh);
}

export function summary(requests,entries){
  const lines=["RightsMesh case summary",new Date().toISOString(),"You set each status. A signature applies only to the ticket, request ID, issuer and receipt time.",""];
  for(const item of requests){
    const state=receiptState(item);
    lines.push((item.demo?"Practice · ":"")+item.company+" / "+item.right+" / "+item.area,item.stage,
      "Estimated response "+(item.due||"unknown")+" | Company target "+(item.target||"unknown"),
      "Follow up "+(item.reminder||"not set"),
      item.proof?state.issuerNote+" "+item.proof.data.issuer+" / "+item.proof.data.ticket:
      item.demoTicket?"Practice receipt "+item.demoTicket:"No signed receipt linked",
      ...warnings(state,requests),nextStep(state),"");
  }
  lines.push("Separate vault records (local or demo only)",...entries.map(e=>e.ticketId+" · "+e.sourceLabel));
  return lines.join("\n");
}

export function setupPassport(getList,refresh,desk){
  $("passport-download").onclick=()=>{
    if(!confirm("Save an unencrypted summary with company names, dates and ticket numbers?")) return;
    downloadText(summary(getList(),desk.getVaultEntries()),"my-requests.txt","text/plain");
    logEvent("Created a private case summary on this device.");
  };
  $("add-queue").onclick=()=>{
    const sweep=desk.getActiveSweep();
    if(!sweep) return;
    const label=(id,value)=>Array.from($(id).options).find(o=>o.value===value)?.text;
    const list=getList();
    for(const company of sweep.companies){
      const source=sweep.createdAt+"-"+company.companyId;
      let item=list.find(i=>i.source===source);
      if(!item){
        item={id:crypto.randomUUID(),source,company:company.companyName,
          area:label("desk-jurisdiction",sweep.jurisdiction),right:label("desk-right",sweep.right)||"Opt out of sale or sharing",
          date:sweep.createdAt,stage:"Draft",demo:["northstar","velogrid"].includes(company.companyId)};
        list.unshift(item);
      }
      if(item.demo && company.ticketId) item.demoTicket=company.ticketId;
    }
    logEvent("Copied the company list into your case passport. Nothing was sent.");
    refresh();
    openDeskSection("requests");
  };
}
