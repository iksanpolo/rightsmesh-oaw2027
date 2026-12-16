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

const statusForm = document.querySelector("#ticket-status-form");
const statusInput = document.querySelector("#ticket-status-id");
const statusButton = document.querySelector("#ticket-status-submit");
const statusOutput = document.querySelector("#ticket-status-result");
if (statusForm && statusInput && statusButton && statusOutput) {
  const runStatusCheck = (notifyDesk = false) => {
    const result = northstarPeer.getDsarStatus({ ticketId: statusInput.value });
    statusOutput.textContent = !result.ok ? result.reason : !result.found ? result.message : [
      `Status: ${result.status.replaceAll("_", " ")}.`,
      `Updated: ${result.updatedAt}.`,
      `Company target (not a statutory deadline): ${result.companyTargetDate ?? "none"}.`,
      `Extension claimed: ${result.extensionClaimed ? "yes" : "no"}.`,
      result.extensionReason ? `Reason: ${result.extensionReason}.` : ""
    ].filter(Boolean).join(" ");
    if (notifyDesk && result.ok && window.opener && !window.opener.closed) {
      if (result.found) {
        window.opener.postMessage({
          type: "rightsmesh.status_snapshot",
          payload: {
            ticketId: result.ticketId,
            status: result.status,
            updatedAt: result.updatedAt,
            companyTargetDate: result.companyTargetDate ?? null,
            extensionClaimed: Boolean(result.extensionClaimed),
            extensionReason: result.extensionReason ?? null
          }
        }, CONFIGURED_DESK_ORIGIN);
      } else {
        window.opener.postMessage({
          type: "rightsmesh.status_lookup_miss",
          payload: { ticketId: result.ticketId, message: result.message }
        }, CONFIGURED_DESK_ORIGIN);
      }
    }
  };
  statusForm.addEventListener("submit", event => {
    event.preventDefault();
    runStatusCheck(true);
  });
  statusInput.addEventListener("input", () => { statusOutput.textContent = ""; });
  statusButton.disabled = false;
  const checkTicket = new URLSearchParams(window.location.search).get("checkTicket");
  if (checkTicket) {
    statusInput.value = checkTicket;
    runStatusCheck(true);
  }
}
