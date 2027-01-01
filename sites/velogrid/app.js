import { velogridPeer } from "./velogrid-peer.mjs";
import { wireCompanyRequestForm } from "./kit/write-window.mjs";

const CONFIGURED_DESK_ORIGIN = "https://rightsmesh-desk.vercel.app";

function renderPublicData() {
  const categoriesEl = document.querySelector("#categories-list");
  const summaryEl = document.querySelector("#retention-summary");
  const listEl = document.querySelector("#retention-list");
  if (!categoriesEl || !summaryEl || !listEl) return;

  const catRes = velogridPeer.getDataCategories();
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

  const retRes = velogridPeer.getRetentionPolicy();
  if (retRes.ok) {
    summaryEl.textContent = retRes.data.summary;
    listEl.innerHTML = "";
    for (const item of retRes.data.schedules) {
      const li = document.createElement("li");
      const label = catRes.data?.categories.find(cat => cat.id === item.categoryId)?.label ?? item.categoryId;
      const title = document.createElement("strong");
      title.textContent = label;
      li.append(title, document.createElement("br"), item.retentionPeriod,
        document.createElement("br"), "Starts: " + (item.startsWhen ?? "Not specified in this policy."),
        document.createElement("br"), "Method: " + item.deletionMethod);
      listEl.appendChild(li);
    }
  }
}

export const VelogridPage = {
  peer: velogridPeer,
  responder: wireCompanyRequestForm({ window, document, peer: velogridPeer, configuredDeskOrigin: CONFIGURED_DESK_ORIGIN })
};

renderPublicData();

const statusForm = document.querySelector("#ticket-status-form");
const statusInput = document.querySelector("#ticket-status-id");
const statusButton = document.querySelector("#ticket-status-submit");
const statusOutput = document.querySelector("#ticket-status-result");
if (statusForm && statusInput && statusButton && statusOutput) {
  const runStatusCheck = (notifyDesk = false) => {
    const result = velogridPeer.getDsarStatus({ ticketId: statusInput.value });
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
}

// Two-role Persona Switch (Requester vs Privacy Officer)
const roleBtns = document.querySelectorAll(".role-btn");
const roleHint = document.querySelector("#role-hint");
const dsarSection = document.querySelector("#dsar-section");
const officerPanel = document.querySelector("#officer-triage-panel");
const ofTicket = document.querySelector("#of-ticket");
const ofScope = document.querySelector("#of-scope");
const ofPill = document.querySelector("#officer-pill");
const ofStatus = document.querySelector("#of-status");

const syncOfficerTicket = () => {
  const receiptRaw = document.querySelector("#receipt-output")?.textContent?.trim();
  if (!receiptRaw) return;
  try {
    const rec = JSON.parse(receiptRaw);
    if (rec?.ticketId && ofTicket) ofTicket.textContent = `${rec.ticketId} (submitted in this browser)`;
    if (rec?.jurisdiction && rec?.right && ofScope) {
      ofScope.textContent = `${rec.jurisdiction.toUpperCase()} · ${rec.right} · Statutory deadline via StatuteClock`;
    }
  } catch { /* keep synthetic sample */ }
};

const setRole = (role) => {
  const isOfficer = role === "officer";
  for (const b of roleBtns) b.setAttribute("aria-pressed", String(b.dataset.role === role));
  if (dsarSection) dsarSection.hidden = isOfficer;
  if (officerPanel) officerPanel.hidden = !isOfficer;
  if (isOfficer) syncOfficerTicket();
  if (roleHint) {
    roleHint.textContent = isOfficer
      ? "Privacy Officer (inspect non-PII ad-telemetry intake and approve or escalate)"
      : "Requester (submit a synthetic DSAR or opt-out and check receipt status)";
  }
};
for (const btn of roleBtns) btn.addEventListener("click", () => setRole(btn.dataset.role));
document.querySelector("#of-approve")?.addEventListener("click", () => {
  const ts = new Date().toISOString().slice(0, 19) + "Z";
  if (ofPill) ofPill.textContent = "Approved · Opt-out applied";
  if (ofStatus) ofStatus.textContent = `Approved at ${ts} by VeloGrid Privacy Officer (local simulation). Profiling and third-party sharing halted; essential fraud/consent log retained.`;
});
document.querySelector("#of-flag")?.addEventListener("click", () => {
  const ts = new Date().toISOString().slice(0, 19) + "Z";
  if (ofPill) ofPill.textContent = "Escalated · Legal review";
  if (ofStatus) ofStatus.textContent = `Escalated at ${ts} by VeloGrid Privacy Officer (local simulation). Statutory deadline must be verified on StatuteClock.`;
});
document.querySelector("#of-to-requester")?.addEventListener("click", () => setRole("requester"));
