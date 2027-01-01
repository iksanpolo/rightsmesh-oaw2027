import { peerInstance } from "./peer-config.mjs";
import { guardPeerCalls } from "./kit/peer-consent.mjs";
import { preparePageKeys, wirePageKeys } from "./page-keys.js";

const profile = peerInstance.getPrivacyProfile().data;
document.querySelector("#company").textContent = profile.companyName;
document.querySelector("#target").textContent = profile.servicePromiseNote;
const categories = peerInstance.getDataCategories().data.categories;
for (const entry of peerInstance.getRetentionPolicy().data.schedules) {
  const category = categories.find(item => item.id === entry.categoryId);
  const article = document.createElement("article");
  const heading = document.createElement("h3");
  heading.textContent = category.label;
  article.append(heading);
  for (const text of [category.purpose, "Third-party sharing: " + (category.sharedWithThirdParties ? "Yes" : "No"),
    entry.retentionPeriod, "Starts: " + (entry.startsWhen ?? "Unspecified"), "Method: " + entry.deletionMethod]) {
    const line = document.createElement("p");
    line.textContent = text;
    article.append(line);
  }
  document.querySelector("#policies").append(article);
}

async function start() {
  try {
    await preparePageKeys();
    const { boot } = await import("./runtime/index.js");
    const { engine, trace } = await boot("#agent-app", {
      originUrl: new URL("./", import.meta.url).href,
      sandboxWorkerUrl: new URL("./runtime/sandbox-worker.js", import.meta.url).href
    });
    for (const method of ["start", "update", "end", "note"]) {
      const record = trace[method].bind(trace);
      trace[method] = (id, { parent, status, toolKind } = {}) => record(id, { parent, status, toolKind });
    }
    guardPeerCalls(engine, { site: "starter" });
    wirePageKeys({ start }, engine);
  } catch {
    document.querySelector("#status").textContent = "Chat unavailable. Public policies are still readable above.";
  }
}
start();
