// A provider connection is a public directory entry. No remote code runs.
export const directory = [
  ["Northstar Cloud (demo)", "https://iksanpolo.github.io/rightsmesh-oaw2027/"],
  ["VeloGrid (demo)", "https://velogrid-privacy.vercel.app/"],
  ["StatuteClock", "https://statuteclock-peer.vercel.app/"]
];

export function website(value) {
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.search || u.hash ||
      !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname) ||
      /\.(local|internal|localhost|lan|home|test|invalid)$/.test(u.hostname) ||
      !/^\/[a-zA-Z0-9_./-]*$/.test(u.pathname)) throw Error("Use a public HTTPS website address.");
  u.pathname = u.pathname.replace(/agent-manifest\.json$/, "").replace(/\/*$/, "/");
  return u;
}

export async function inspect(value, read = fetch) {
  const base = website(value);
  const response = await read(new URL("agent-manifest.json",base), {
    credentials:"omit", redirect:"error", referrerPolicy:"no-referrer", signal:AbortSignal.timeout(8000)
  });
  if (!response.ok || !response.body) throw Error("Manifest unavailable");
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let size=0, text="";
  for (;;) {
    const chunk=await reader.read();
    if (chunk.done) break;
    size+=chunk.value.length;
    if(size>131072) { await reader.cancel(); throw Error("Manifest too large"); }
    text+=decoder.decode(chunk.value,{stream:true});
  }
  const data=JSON.parse(text+decoder.decode());
  const valid = s => typeof s==="string" && /^[a-z0-9_-]{1,100}$/i.test(s);
  if(!Array.isArray(data.networks)) throw Error("Missing network");
  const services=data.networks.filter(n=>valid(n?.name) && valid(n.front_man) &&
    typeof n.hocon==="string" && new URL(n.hocon,base).origin===base.origin &&
    /privacy|statute|data.protection|dsar/i.test([n.name,n.description,n.tags].join(" ")));
  if(!services.length) throw Error("No privacy service");
  const names = {get_privacy_profile:"Read privacy information",get_data_categories:"List data types",
    get_retention_policy:"Check how long data is kept",get_dsar_status:"Look up a ticket",
    prepare_dsar_window:"Open a request form",calculate_statutory_deadline:"Estimate a deadline"};
  const tools=Array.isArray(data.actions?.agentTools)
    ? data.actions.agentTools.map(name => name === "submit_dsar_window" ? "prepare_dsar_window" : name)
    : [];
  const capabilities=Object.entries(names).filter(([key])=>tools.includes(key)).map(([,text])=>text);
  return {url:base.href,host:base.hostname,capabilities,services:services.slice(0,6).map(n=>({
    name:n.name,description:typeof n.description==="string"?n.description.slice(0,220):""
  }))};
}

const encoder = new TextEncoder();
export const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export function receiptBytes(data){
  return encoder.encode(JSON.stringify(["RightsMesh-v1",data.issuer,data.requestId,data.ticket,data.received]));
}
export async function checkReceipt(data, key, requestId, origin) {
  if(!origin || website(origin).origin!==origin || data.issuer!==origin ||
      !requestId || data.requestId!==requestId || !/^[A-Za-z0-9_-]{1,80}$/.test(data.ticket) ||
      typeof data.ticket!=="string" || new Date(data.received).toISOString()!==data.received ||
      Date.parse(data.received)>Date.now()+60000 ||
      Object.keys(data).sort().join()!=="issuer,received,requestId,signature,ticket" ||
      key.kty!=="EC" || key.crv!=="P-256" || "d" in key) throw Error("Wrong receipt or public key");
  const publicKey=await crypto.subtle.importKey("jwk",key,{name:"ECDSA",namedCurve:"P-256"},true,["verify"]);
  const signature=Uint8Array.from(atob(data.signature), c=>c.charCodeAt(0));
  if(!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},publicKey,signature,receiptBytes(data)))
    throw Error("Signature mismatch");
  return encode(await crypto.subtle.digest("SHA-256",await crypto.subtle.exportKey("spki",publicKey)));
}

export async function sampleReceipt() {
  const keys=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},false,["sign","verify"]);
  const data={issuer:"https://demo.example.org",requestId:"practice",ticket:"DEMO-42",received:new Date().toISOString()};
  data.signature=encode(await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},keys.privateKey,receiptBytes(data)));
  return {data,key:await crypto.subtle.exportKey("jwk",keys.publicKey)};
}

export function nextStep(item){
  if(item.stage==="Closed") return "Closed. Keep a copy if you need one.";
  if(item.stage==="Reply received") return "Review the reply before closing this request.";
  if(item.proof && !item.ack) return "Check the issuer independently before relying on this ticket. Review your submission before sending again.";
  if(item.ack && item.stage==="Draft") return "A receipt is linked. Check whether you submitted this request before sending it again.";
  if(item.ack) return "Check the company’s response date.";
  if(item.stage==="Sent by me") return "Check for a confirmation from the company.";
  return "Review the letter and submit it yourself.";
}
