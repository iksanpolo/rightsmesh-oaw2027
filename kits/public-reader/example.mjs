import {describeSource, readPublic} from "./reader.mjs";
const topic = document.querySelector("#topic");
const go = document.querySelector("#go");
const notice = document.querySelector("#notice");
const rows = document.querySelector("#rows");
for (const id of ["desk", "clock", "northstar", "velogrid"]) {
  topic.add(new Option(describeSource(id).title, id));
}
function preview() {
  const {origin, action} = describeSource(topic.value);
  document.querySelector("#source").textContent = origin + " · " + action + "({})";
  rows.replaceChildren();
  notice.textContent = "";
}
topic.onchange = preview;
preview();
go.onclick = async () => {
  preview();
  go.disabled = topic.disabled = true;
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
    go.disabled = topic.disabled = false;
  }
};
