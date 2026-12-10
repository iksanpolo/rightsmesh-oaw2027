import { northstarPeer } from "./northstar-peer.mjs";
import { wireCompanyRequestForm } from "./kit/write-window.mjs";

const CONFIGURED_DESK_ORIGIN = "https://rightsmesh-desk.vercel.app";

function renderPublicData() {
  const categoriesEl = document.querySelector("#categories-list");
  const summaryEl = document.querySelector("#retention-summary");
  const listEl = document.querySelector("#retention-list");
  if (!categoriesEl || !summaryEl || !listEl) return;

  const catRes = northstarPeer.getDataCategories();
  if (catRes.ok) {
    categoriesEl.innerHTML = "";
    for (const cat of catRes.data.categories) {
      const div = document.createElement("div");
      div.className = "cat-item";
      const strong = document.createElement("strong");
      strong.textContent = cat.label;
      const p = document.createElement("p");
      p.textContent = `${cat.purpose} Third-party sharing: ${cat.sharedWithThirdParties ? "Yes" : "No"}.`;
      div.append(strong, p);
      categoriesEl.appendChild(div);
    }
  }

  const retRes = northstarPeer.getRetentionPolicy();
  if (retRes.ok) {
    summaryEl.textContent = retRes.data.summary;
    listEl.innerHTML = "";
    for (const item of retRes.data.schedules) {
      const li = document.createElement("li");
      li.textContent = `${item.categoryId}: ${item.retentionPeriod} (${item.deletionMethod})`;
      listEl.appendChild(li);
    }
  }
}

export const NorthstarPage = {
  peer: northstarPeer,
  responder: wireCompanyRequestForm({ window, document, peer: northstarPeer, configuredDeskOrigin: CONFIGURED_DESK_ORIGIN })
};

renderPublicData();
