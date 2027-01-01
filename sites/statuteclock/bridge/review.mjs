import { calculateStatutoryDeadline } from "../statute-clock.mjs";
import { saveDeadlineWatch } from "../statute-watchlist.mjs";

export function reviewDeadline({ jurisdiction, right }) {
  return new Promise(resolve => {
    const root = document.createElement("main");
    root.style.cssText = "max-width:36rem;margin:1.2rem auto;color:#1a2d25;font:16px/1.48 system-ui;padding:1.2rem;border:1px solid #c6d6cd;border-radius:14px;background:#fbfaf5;overflow-wrap:anywhere";
    function add(tag, text) {
      const el = document.createElement(tag);
      el.textContent = text;
      root.append(el);
      return el;
    }
    add("h1", "StatuteClock").style.cssText = "margin:0;font:600 2rem Georgia,serif";
    const areas = { pdp_id: "Indonesia UU PDP", ccpa_ca: "California CCPA", gdpr_eu: "EU GDPR", uk_gdpr: "UK GDPR" };
    add("h2", areas[jurisdiction] + " · " + right.replaceAll("_", " ")).style.fontSize = "1.1rem";
    add("p", "Desk sent these two selections. Enter anonymous dates here. Only the outcome goes back to Desk.");
    function field(label, type = "text", values = []) {
      const holder = add("label", label);
      holder.style.display = "block";
      const input = document.createElement(values.length ? "select" : "input");
      if (values.length) for (const value of values) input.add(new Option(value || "Choose a region", value));
      else input.type = type;
      input.autocomplete = "off";
      input.style.cssText = "display:block;font:inherit;margin:.4rem 0 1rem;box-sizing:border-box;max-width:100%;min-width:1rem;padding:.55rem;border:1px solid #6e857a;border-radius:6px";
      if (type !== "checkbox") input.style.width = "100%";
      holder.append(input);
      return input;
    }
    const received = field("Received at · ISO date and time with offset");
    received.placeholder = "2027-01-01T09:00:00+07:00";
    const uk = jurisdiction === "uk_gdpr";
    const start = uk && field("Verified clock start · ISO time with offset");
    const region = uk && field("UK calendar", "", ["", "england-and-wales", "scotland", "northern-ireland"]);
    const zone = jurisdiction === "ccpa_ca" && field("Business time zone · e.g. America/Los_Angeles");
    const holidays = jurisdiction === "gdpr_eu" && field("Public holidays near the deadline · YYYY-MM-DD, separated by commas");
    const checked = holidays && field("I checked the applicable calendar. Blank means no holidays.", "checkbox");
    const estimate = add("button", "Calculate");
    const output = add("p", "");
    output.setAttribute("role", "status");
    const save = add("button", "Save in StatuteClock");
    const cancel = add("button", "Cancel");
    for (const el of [estimate, save, cancel]) el.style.cssText = "font:inherit;padding:.6rem .9rem;margin:0 .4rem .4rem 0;border:1px solid #496255;color:#1a2d25;background:white;border-radius:6px;cursor:pointer";
    estimate.style.background = "#efdfba";
    save.style.background = "#164536";
    save.style.color = "white";
    output.style.cssText = "border-left:3px solid #a97727;padding:0 .8rem;white-space:pre-line";
    let reviewed;
    function invalidate() { reviewed = null; save.disabled = true; save.style.opacity = ".55"; output.textContent = ""; }
    invalidate();
    root.oninput = root.onchange = invalidate;
    estimate.onclick = () => {
      invalidate();
      const input = { jurisdiction, right, receivedAt: received.value.trim() };
      if (uk) Object.assign(input, { clockStartAt: start.value.trim(), ukHolidayRegion: region.value || undefined });
      if (zone) input.receiptTimeZone = zone.value.trim();
      if (checked?.checked) input.euHolidayDates = holidays.value.trim() ? holidays.value.split(",").map(x => x.trim()) : [];
      const result = calculateStatutoryDeadline(input);
      if (!result.ok) { output.textContent = result.reason.replaceAll("_", " "); return; }
      const { dueAt, dueDate, explanation, sourceId } = result.data;
      output.textContent = [dueAt || dueDate, explanation, sourceId].filter(Boolean).join("\n");
      if (dueDate) { reviewed = input; save.disabled = false; save.style.opacity = "1"; }
    };
    function finish(status) { root.remove(); resolve({ status }); }
    save.onclick = () => {
      if (!reviewed) return;
      const result = saveDeadlineWatch(reviewed, { requirePersistent: true });
      if (result.ok) finish("saved");
      else output.textContent = result.reason === "comparison_list_full" ? "List full. Review your saved entries on StatuteClock." : "Unable to save. Check browser storage.";
    };
    cancel.onclick = () => finish("cancelled");
    document.body.append(root);
    received.focus();
  });
}
