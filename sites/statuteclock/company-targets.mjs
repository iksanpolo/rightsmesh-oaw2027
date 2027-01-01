import { ActionBridgeClient } from "./runtime/action-transport.js";

const companies = {
  northstar: ["Northstar Cloud", "https://northstar-cloud-lake.vercel.app"],
  velogrid: ["VeloGrid AdTech", "https://velogrid-privacy.vercel.app"]
};

export function describeTarget(id, response) {
  const data = response?.data;
  const days = data?.servicePromiseDays;
  if (!Object.hasOwn(companies, id) || response?.ok !== true || data?.originId !== id ||
      data.companyName !== companies[id][0] || data.fictionalScenario !== true ||
      !(days === null || (Number.isSafeInteger(days) && days > 0 && days <= 3650))) {
    throw new Error("Unverified company profile");
  }
  return days === null ? "No separate company target stated." : days + " days for verified requests.";
}

export function companyTargets(due) {
  const panel = document.createElement("div");
  panel.className = "targets";
  const intro = document.createElement("p");
  intro.textContent = "Compare this estimate (" + due + ") with fictional service targets. These do not change the statutory estimate.";
  panel.append(intro);
  for (const [id, [company, origin]] of Object.entries(companies)) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Check " + company;
    button.dataset.profile = id;
    const result = document.createElement("p");
    result.setAttribute("role", "status");
    button.onclick = async () => {
      if (!window.confirm("Read the public profile at " + origin + "? The site receives a request with no case fields. It can see your browser connection.")) {
        result.textContent = "Cancelled. No lookup made.";
        return;
      }
      button.disabled = true;
      result.textContent = "Checking " + company + "…";
      const client = new ActionBridgeClient(origin + "/bridge/action-bridge.html");
      try {
        await client.connect();
        const response = await client.request("execute", { name: "get_privacy_profile", args: {}, requestId: crypto.randomUUID() });
        const summary = describeTarget(id, response);
        const link = document.createElement("a");
        link.href = origin;
        link.rel = "noreferrer";
        link.textContent = company + " · public profile";
        result.replaceChildren(link, " — " + summary);
      } catch {
        result.textContent = company + " profile unavailable. No target inferred.";
      } finally {
        client.dispose();
        button.disabled = false;
      }
    };
    const card = document.createElement("div");
    card.append(button, result);
    panel.append(card);
  }
  return panel;
}
