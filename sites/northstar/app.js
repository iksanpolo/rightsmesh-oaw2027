import { northstarPeer } from "./northstar-peer.mjs";
import { createCompanyWriteWindowResponder } from "./kit/write-window.mjs";

const CONFIGURED_DESK_ORIGIN = "https://rightsmesh-desk.vercel.app";

const responder = createCompanyWriteWindowResponder({
  configuredDeskOrigin: CONFIGURED_DESK_ORIGIN,
  submitHandler: async ({ jurisdiction, right }) => {
    const version = northstarPeer.getState().version;
    return northstarPeer.submitLocalDsar({ jurisdiction, right, expectedVersion: version });
  }
});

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

function wireWriteWindow() {
  const banner = document.querySelector("#write-window-banner");
  const ctxText = document.querySelector("#write-window-context");
  const jurisdictionEl = document.querySelector("#jurisdiction");
  const rightEl = document.querySelector("#right");

  window.addEventListener("message", event => {
    const accepted = responder.acceptContext(event, window.opener);
    if (!accepted.ok) return;
    if (jurisdictionEl) jurisdictionEl.value = accepted.data.jurisdiction;
    if (rightEl) rightEl.value = accepted.data.right;
    if (banner && ctxText) {
      banner.hidden = false;
      ctxText.textContent = `Context verified from ${CONFIGURED_DESK_ORIGIN}: ${accepted.data.jurisdiction} / ${accepted.data.right}. Enter local verification details below and confirm to return a 3-field non-PII receipt.`;
    }
  });
}

function wireForm() {
  const form = document.querySelector("#dsar-form");
  const receiptBox = document.querySelector("#receipt-box");
  const receiptOut = document.querySelector("#receipt-output");
  if (!form || !receiptBox || !receiptOut) return;

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const jurisdiction = document.querySelector("#jurisdiction").value;
    const right = document.querySelector("#right").value;
    const localVerifier = document.querySelector("#local-verifier").value.trim();
    const confirmed = document.querySelector("#confirm-submit").checked;

    let result;
    if (responder.hasActiveContext()) {
      result = await responder.confirmAndSend({
        localPiiProvided: localVerifier.length > 0,
        confirmed
      });
    } else if (localVerifier.length === 0 || !confirmed) {
      result = { ok: false, reason: "Enter a local verification identifier and check confirmation." };
    } else {
      const version = northstarPeer.getState().version;
      result = await northstarPeer.submitLocalDsar({
        jurisdiction,
        right,
        expectedVersion: version
      });
    }

    receiptBox.hidden = false;
    receiptOut.textContent = JSON.stringify(result, null, 2);
  });
}

export const NorthstarPage = {
  peer: northstarPeer,
  responder
};

renderPublicData();
wireWriteWindow();
wireForm();
