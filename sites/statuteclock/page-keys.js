// Site adapter for the runtime's BYOK imports. Never read old credentials into chat.
import {guessByokProfileName, portableByokRouter, resolveByokRouter} from "./runtime/byok.js?helpers";
import {normalizeModelName, isPlaceholderModel} from "./runtime/model.js";
export {guessByokProfileName, portableByokRouter, resolveByokRouter};
export const canUseByokCookie = () => false;

// Apply the site choice before the runtime constructs its provider presets.
// Explicit profile choices and non-Otari routers remain under the visitor's control.
export const OTARI_DEFAULT = "alibaba/qwen4-35b-a3b";
const OTARI_CHOICES = [
  ["alibaba/qwen4-35b-a3b", "Qwen 4 35B A3B"],
  ["z-ai/glm-5.3-flash", "GLM 5.3 Flash"],
  ["alibaba/qwen4-max", "Qwen 4 Max · higher cost"],
  ["alibaba/qwen3.8-flash", "Qwen 3.8 Flash"]
];

function addModelChoices(root, find) {
  const input = find("model");
  const router = find("router");
  const group = document.createElement("label");
  const choice = document.createElement("select");
  group.textContent = "Otari model · rates vary by model";
  choice.id = "rm-otari-model";
  choice.add(new Option("Custom · see Advanced settings", ""));
  for (const [id, name] of OTARI_CHOICES) {
    choice.add(new Option(name + (id === OTARI_DEFAULT ? " · default" : ""), id));
  }
  group.append(choice);
  root.querySelector(".ns-settings-advanced").before(group);
  function sync() {
    group.hidden = !/^https:\/\/(?:eu\.)?api\.otari\.ai\/api\/v1\/?$/.test(router.value.trim());
    const current = input.value.trim() || OTARI_DEFAULT;
    choice.value = OTARI_CHOICES.some(([id]) => id === current) ? current : "";
  }
  choice.onchange = () => {
    if (!choice.value) {
      root.querySelector(".ns-settings-advanced").open = true;
      input.focus();
      return;
    }
    input.value = choice.value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    find("profile-hint").textContent = "Use Save and start to apply this model. Check its rate in Otari first.";
  };
  for (const field of [input, router, find("key"), find("profile")]) {
    for (const event of ["input", "change"]) field.addEventListener(event, sync);
  }
  root.addEventListener("click", event => {
    if (event.target.closest("[data-ns-provider]")) queueMicrotask(sync);
  });
  sync();
}

let profiles = [], selectedId = "", active = null;
export function loadByokStore() {
  return {profiles: profiles.map(p => ({...p})), selectedId};
}
export function getSelectedByokProfile(store = loadByokStore()) {
  return store.profiles.find(p => p.id === store.selectedId) || null;
}
export function selectByokProfile(id) {
  selectedId = profiles.some(p => p.id === id) ? id : "";
  return loadByokStore();
}
export function upsertByokProfile(input, {select = true} = {}) {
  if (!input.key) return {profile:null, store:loadByokStore()};
  const profile = {...input, id:input.id || crypto.randomUUID(),
    name:input.name || guessByokProfileName(input), model:normalizeModelName(input.model)};
  profiles = [profile, ...profiles.filter(p => p.id !== profile.id)].slice(0,12);
  if (select) selectedId = profile.id;
  return {profile:{...profile}, store:loadByokStore()};
}
export function deleteByokProfile(id) {
  profiles = profiles.filter(p => p.id !== id);
  if (selectedId === id) selectedId = "";
  if (active?.id === id) active = null;
  return loadByokStore();
}
export function saveTabByokSetup(profile) {
  active = profile ? {...profile} : null;
}
export function loadTabByokSetup() {
  return {key:active?.key || "", router:resolveByokRouter(active?.router), model:active?.model || ""};
}
export function clearPageKeys() {
  detachEngine();
  profiles = [];
  selectedId = "";
  active = null;
}

const legacy = ["nsweb-byok-tab-key","nsweb-byok-key","nsweb-byok-router","nsweb-byok-model"];
const oldStore = "nsweb-byok-profiles-v1";
const cookie = "nsweb_byok_profiles_v1";
function legacyNotice(root) {
  try {
    const present = () => localStorage.getItem(oldStore) !== null ||
      legacy.some(k => sessionStorage.getItem(k) !== null) ||
      document.cookie.split(/; */).some(s => s.startsWith(cookie+"="));
    if (!present()) return;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Remove unused AI settings from older versions";
    button.onclick = () => {
      if (!confirm("Remove previous AI profiles on this origin, this tab’s old AI settings and any shared local AI cookie? This cannot be undone. Vault data stays intact.")) return;
      try {
        localStorage.removeItem(oldStore);
        for (const k of legacy) sessionStorage.removeItem(k);
        document.cookie = cookie+"=; Path=/; Max-Age=0; SameSite=Lax";
        if (present()) throw Error();
        button.replaceWith("Previous AI settings removed from this site and tab.");
      } catch { button.textContent = "Removal incomplete. Check browser site settings."; }
    };
    root.prepend(button);
  } catch { /* Blocked storage is never needed for chat. */ }
}

let template, mountedEngine;
function detachEngine() {
  if (!mountedEngine) return;
  mountedEngine.byokKey = "";
  if (mountedEngine.top?.llm) mountedEngine.top.llm.apiKey = "";
  mountedEngine = null;
}
export function wirePageKeys(mount, engine) {
  mountedEngine = engine;
  const root = document.getElementById("agent-app");
  const find = id => root.querySelector("#ns-"+id);
  addModelChoices(root, find);
  const key = find("key");
  const hint = find("profile-hint");
  const notice = "AI keys stay in this page’s memory only. Reload to clear them. Applying settings restarts chat.";
  hint.textContent = notice;
  const label = document.createElement("p");
  label.className = "ns-hint";
  label.textContent = notice;
  key.closest("label").before(label);
  legacyNotice(root);
  for (const node of root.querySelectorAll(".ns-msg, #ns-profile-hint, .ns-key-help")) {
    if (!node.childElementCount) node.textContent = node.textContent.replace(/(Your (?:new )?key is saved in this browser)( for this site)?\./g, notice);
  }
  function restart() {
    key.value = "";
    detachEngine();
    root.replaceWith(template.cloneNode(true));
    mount.start();
  }
  // Use the runtime's profile form, but remount only chat instead of reloading
  // the page. The runtime validates provider availability again before sending.
  find("apply").addEventListener("click", event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!key.value.trim()) { key.focus(); hint.textContent = "Enter an API key."; return; }
    const model = normalizeModelName(find("model").value);
    if ((model && isPlaceholderModel(model)) || (!model && find("model").required)) {
      hint.textContent = "Enter a valid model in advanced settings.";
      root.querySelector(".ns-settings-advanced").open = true;
      find("model").focus();
      return;
    }
    find("save-profile").click();
    const profile = getSelectedByokProfile();
    if (!profile || profile.key !== key.value.trim()) return;
    saveTabByokSetup(profile);
    restart();
  }, true);
  find("delete-profile").addEventListener("click", event => {
    const id = find("profile").value;
    if (!id) return;
    if (active?.id !== id) {
      // Let the runtime update its own list and remove the stale input too.
      key.value = "";
      return;
    }
    event.stopImmediatePropagation();
    deleteByokProfile(id);
    restart();
  }, true);
}
export async function preparePageKeys() {
  if ((await import("./runtime/byok.js")).loadByokStore !== loadByokStore)
    throw Error("Page-only AI storage unavailable");
  const { OtariConnect } = await import("./runtime/otari-connect.js");
  OtariConnect.MODEL = OTARI_DEFAULT;
  if (!template) {
    template = document.getElementById("agent-app").cloneNode(true);
    window.addEventListener("pageshow", event => {
      if (event.persisted && (active || profiles.length)) {
        clearPageKeys();
        location.reload();
      }
    });
  }
}
