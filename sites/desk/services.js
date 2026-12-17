import {directory,website,inspect,sampleReceipt,checkReceipt} from "./passport.mjs";
import {byId as $, element, action} from "./desk-vault-ui.js";

export function logEvent(message){
  const list=$("events");
  list.prepend(element("li",new Date().toLocaleTimeString()+" · "+message));
  if(list.children.length>40) list.lastChild.remove();
}

function practice(){
  const stories=[
    ["Select two companies. This example uses Northstar and VeloGrid.",
     "You send both requests in this example. Only Northstar replies.",
     "Northstar sent a receipt. VeloGrid still needs a follow-up. Check the sample signature below."],
    ["You sent a request last month. Your inbox is empty.",
     "Find the original message and check the address. Look for a ticket before sending a duplicate.",
     "Set a reminder to follow up. A missed target alone does not prove a legal violation."],
    ["You want a copy of your information before closing your account.",
     "Choose “See my data”. If you need a file for another service, check whether a portable copy is available.",
     "Save the copy first. Then decide if you still want to request deletion."]
  ];
  const panel=$("walkthrough");
  function show(step){
    const index=$("scenario").selectedIndex;
    panel.replaceChildren(element("p","Practice · "+(step+1)+" of 3"),element("p",stories[index][step]));
    if(step>0) panel.append(action("Previous step",()=>show(step-1)));
    panel.append(action(step===2?"Start again":"Next step",()=>show((step+1)%3)));
    if(index!==0 || step!==2) return;
    const result=element("p");
    const check=async change=>{
      try{
        const {data,key}=await sampleReceipt();
        await checkReceipt(data,key,"practice",data.issuer);
        if(change){
          try{ await checkReceipt({...data,ticket:"DEMO-43"},key,"practice",data.issuer); }
          catch {result.textContent="The ticket number changed. The sample signature no longer matches.";return;}
          result.textContent="Unexpected match. Do not rely on this result.";
        } else result.textContent="The sample signature matches. This practice receipt was created in your browser.";
      }catch {result.textContent="Your browser could not check this sample.";}
    };
    panel.append(action("Check sample receipt",()=>check(false)),action("Change the ticket number",()=>check(true)),result);
  }
  $("scenario").onchange=()=>show(0);
  show(0);
}

export function setupServices(addCompany){
  practice();
  $("clear-events").onclick=()=>$("events").replaceChildren();
  const linked=new Map();
  const review=$("review-site");
  let generation=0;
  function render(){
    const list=$("linked-sites");
    list.replaceChildren();
    for(const provider of linked.values()){
      const row=element("p");
      const open=element("a","Open "+provider.url);
      open.href=provider.url;
      open.rel="noopener noreferrer";
      open.target="_blank";
      open.onclick=()=>logEvent("Opened "+provider.host+". No letter was attached.");
      row.append(open,action("Check for changes",()=>check(provider.url)),action("Remove",()=>{
        generation++;
        review.replaceChildren();
        linked.delete(provider.url);
        logEvent("Removed "+provider.host+" from this tab.");
        render();
      }));
      list.append(row);
    }
    addCompany([...linked.values()]);
  }
  async function check(value){
    const current=++generation;
    review.replaceChildren();
    try{
      const base=website(value);
      review.textContent="Checking "+base.hostname+"…";
      logEvent("Requested the public service list from "+base.hostname+". No case details included.");
      const provider=await inspect(base.href);
      if(generation!==current) return;
      review.replaceChildren(element("strong",provider.url),element("p","The site describes these services. Check the address before adding it. Adding a site lets you use its public information in this tab. It cannot send requests for you."));
      if(provider.capabilities.length) {
        const list=element("ul");
        provider.capabilities.forEach(text=>list.append(element("li",text)));
        review.append(list);
      }
      const details=element("details");
      details.append(element("summary","Read the site's own description"));
      for(const service of provider.services) details.append(element("p",service.name+" · "+service.description));
      review.append(details);
      const old=linked.get(provider.url);
      if(old) review.append(element("p",JSON.stringify(old.services)===JSON.stringify(provider.services) &&
        JSON.stringify(old.capabilities)===JSON.stringify(provider.capabilities) ?
        "The service list is unchanged." : "The site changed its service list. Review it before updating."));
      review.append(action(old?"Update directory entry":"Add to my directory",()=>{
        linked.set(provider.url,provider);
        render();
        review.textContent="Added "+provider.host+". You can choose it in the guide.";
        logEvent("Saved a shortcut to "+provider.host+" for this tab.");
      }));
    }catch{
      if(current===generation) review.textContent="We couldn't read a privacy service list. Check the HTTPS address or use the manual company option.";
    }
  }
  for(const [name,url] of directory) $("known-sites").append(action("Check "+name,()=>check(url)));
  $("inspect-site").onclick=()=>check($("address").value.trim());
  $("address").oninput=()=>{generation++;review.replaceChildren();};
}
