import {describeSource, readPublic} from "./reader.mjs";
import {verifyPublic, previewCheck} from "./verify.mjs";
const verify = document.querySelector("#verify");
const summary = document.querySelector("#summary");
const checks = document.querySelector("#checks");
const topic = document.querySelector("#topic");
const go = document.querySelector("#go");
const notice = document.querySelector("#notice");
const rows = document.querySelector("#rows");
for (const id of ["desk", "clock", "northstar", "velogrid"]) {
  topic.add(new Option(describeSource(id).title, id));
}
function preview() {
  const info = previewCheck(topic.value);
  document.querySelector("#destination").textContent = info.verifier + " will inspect " + info.target;
  checks.replaceChildren(); summary.textContent = "";
  const {origin, action} = describeSource(topic.value);
  document.querySelector("#source").textContent = origin + " · " + action + "({})";
  rows.replaceChildren();
  notice.textContent = "";
}
topic.onchange = preview;
preview();
go.onclick = async () => {
  preview();
  go.disabled = verify.disabled = topic.disabled = true;
  notice.textContent = "Waiting for the source…";
  try {
    const result = await readPublic(topic.value, ({title,origin}) =>
      confirm(title + " at " + origin + "? No case data will be sent."));
    if (!result) { notice.textContent = "Cancelled. No connection made."; return; }
    for (const fields of result.rows) {
      const row = document.createElement("li");
      row.textContent = fields.join(" · ");
      rows.append(row);
    }
    notice.textContent = result.rows.length + " public records from " + result.origin;
  } catch {
    notice.textContent = "Source unavailable. No records to show.";
  } finally {
    go.disabled = verify.disabled = topic.disabled = false;
  }
};
verify.onclick = async () => {
  checks.replaceChildren();
  summary.textContent = "Waiting for TrustDesk…";
  go.disabled = verify.disabled = topic.disabled = true;
  try {
    const report = await verifyPublic(topic.value, ({target,verifier}) =>
      confirm("Ask " + verifier + " to check " + target + "? No case details are sent."));
    if (!report) { summary.textContent = "Cancelled. No connection made."; return; }
    for (const [state, label] of report.rows) {
      const row = document.createElement("li");
      row.textContent = state.toUpperCase() + " · " + label;
      checks.append(row);
    }
    const [pass, warn, fail] = report.counts;
    summary.textContent = "TrustDesk file checks · " + pass + " passed, " + warn +
      " warnings, " + fail + " failed.";
  } catch {
    checks.replaceChildren();
    summary.textContent = "External check unavailable. No verdict.";
  } finally {
    go.disabled = verify.disabled = topic.disabled = false;
  }
};
