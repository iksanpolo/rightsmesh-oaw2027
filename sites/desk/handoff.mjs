// Keep this workbench prompt independent from the optional assistant's chat UI.
import { ActionBridgeClient, setActionWindowPrompt } from "./runtime/action-transport.js?workbench";
setActionWindowPrompt(({ url }) => {
  const popup = window.open(url, "_blank", "popup,width=700,height=650");
  if (!popup) throw new Error("Popup blocked");
  return popup;
});

const destinations = {
  clock: ["https://statuteclock-peer.vercel.app", "review_deadline_watch", "Saved in StatuteClock."],
  desk: ["https://rightsmesh-desk.vercel.app", "review_draft_template", "Preview closed. No request was sent."]
};

export async function handoff(target, { jurisdiction, right }, button, status) {
  const [origin, name, completed] = destinations[target];
  const args = { jurisdiction, right };
  if (!window.confirm("Share only " + jurisdiction + " and " + right + " with " + origin +
    "? Dates, draft text and tickets stay on their own sites. Review before saving.")) {
    status.textContent = "Cancelled before connecting.";
    return;
  }
  const client = new ActionBridgeClient(origin + "/bridge/action-bridge.html");
  button.disabled = true;
  status.textContent = "Review the selection in the partner window.";
  try {
    await client.connect(true);
    const result = await client.request("execute", { name, args, requestId: crypto.randomUUID() });
    if (result?.status === "cancelled") status.textContent = "Cancelled. Nothing changed.";
    else if (result?.status === (target === "clock" ? "saved" : "reviewed")) status.textContent = completed;
    else throw new Error("Unknown result");
  } catch {
    status.textContent = "No confirmation received. Check the partner site before retrying.";
  } finally {
    client.dispose();
    button.disabled = false;
  }
}
