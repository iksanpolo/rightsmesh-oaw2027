import { parseVaultJson } from "./desk-vault.mjs";

export const companies = [
  ["Apple", "https://www.apple.com/legal/privacy/en-ww/", "Sign in at Data and Privacy. Check available options for your region.", "", "https://privacy.apple.com/"],
  ["Dropbox", "https://www.dropbox.com/privacy", "Follow the account settings link under User Controls for access, edits, downloads or deletion."],
  ["GitHub", "https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement", "Use the rights request email. GitHub may ask you to verify your identity.", "privacy@github.com"],
  ["Mozilla", "https://www.mozilla.org/en-US/privacy/", "For corrections only. For other requests check your product’s privacy notice.", "compliance@mozilla.com"],
  ["Spotify", "https://www.spotify.com/us/legal/privacy-policy/", "US policy. See Your personal data rights for account tools and contact options. Check your local policy elsewhere."]
].map(([name,source,note,email,portal])=>({name,source,note,email,portal,checked:"2026-12-17"}));

export function recipient(company,right) {
  return company?.name === "Mozilla" && right !== "correct" ? "" : company?.email || "";
}
export const stages = ["Draft","Sent by me","Reply received","Closed"];
export function issues({name,email,to,body,portal=false}) {
  const errors = [];
  const address = value => /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(value.trim()) && value.length<=254 && !/%0[ad]/i.test(value);
  if (!name.trim()) errors.push("Enter your name.");
  if (!address(email)) errors.push("Check your contact email.");
  if (!portal && !address(to)) errors.push("Enter one valid company email.");
  if (!body.trim() || /\[[^\]]+\]|\{\{.*?\}\}/.test(body)) errors.push("Remove any remaining template placeholders.");
  return errors;
}

const bytes = new TextEncoder();
const encode = arr => {
  let result = "";
  for(let i=0;i<arr.length;i+=8192) result += String.fromCharCode(...arr.subarray(i,i+8192));
  return btoa(result);
};
const decode = str => Uint8Array.from(atob(str), c=>c.charCodeAt(0));
async function derive(password,salt) {
  const material = await crypto.subtle.importKey("raw",bytes.encode(password),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:600000,hash:"SHA-256"},material,
    {name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export async function seal(payload,password) {
  if(password.trim().length<12) throw Error("Short passphrase");
  validate(payload);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({name:"AES-GCM",iv},await derive(password,salt),bytes.encode(JSON.stringify(payload)));
  return JSON.stringify([1,encode(salt),encode(iv),encode(new Uint8Array(cipher))]);
}
export async function unseal(serialized,password) {
  const [version,salt,iv,data] = JSON.parse(serialized);
  if(version!==1 || decode(salt).length!==16 || decode(iv).length!==12) throw Error("Invalid vault");
  const plain = await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(iv)},await derive(password,decode(salt)),decode(data));
  return validate(JSON.parse(new TextDecoder().decode(plain)));
}
function validate(payload) {
  if(!parseVaultJson(JSON.stringify(payload.bundle)).ok || !Array.isArray(payload.requests) ||
    !payload.requests.every(item=>stages.includes(item.stage) && typeof item.company==="string" &&
      typeof item.right==="string" && typeof item.area==="string" && Number.isFinite(Date.parse(item.date))))
    throw Error("Invalid records");
  return payload;
}
