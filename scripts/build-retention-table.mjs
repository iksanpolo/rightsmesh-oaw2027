import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { NORTHSTAR_CONFIG } from "../sites/northstar/northstar-peer.mjs";
import { VELOGRID_CONFIG } from "../sites/velogrid/velogrid-peer.mjs";

const desk = new URL("../sites/desk/index.html", import.meta.url);
const companies = [
  [NORTHSTAR_CONFIG, "https://iksanpolo.github.io/rightsmesh-oaw2027/"],
  [VELOGRID_CONFIG, "https://velogrid-privacy.vercel.app/"]
];
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = value => value.replace(/[&<>"']/g, char => entities[char]);
const start = "            <!-- retention rows:start -->";
const end = "            <!-- retention rows:end -->";

export function renderRetentionTable(html) {
  const before = html.indexOf(start);
  const after = html.indexOf(end);
  if (before === -1 || after < before) throw new Error("Desk retention table markers are missing.");

  const rows = companies.flatMap(([company, source]) => {
    const categories = new Map(company.dataCategories.map(category => [category.id, category.label]));
    return company.retentionSchedules.map(schedule => {
      const label = categories.get(schedule.categoryId);
      if (!label) throw new Error(`Unknown retention category: ${schedule.categoryId}`);
      const cells = [label, schedule.retentionPeriod, schedule.startsWhen ?? "Unavailable"];
      return `            <tr><th scope="row"><a href="${source}">${escape(company.companyName)}</a></th>${cells.map(cell => `<td>${escape(cell)}</td>`).join("")}</tr>`;
    });
  });
  return `${html.slice(0, before)}${start}\n${rows.join("\n")}\n${html.slice(after)}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const html = readFileSync(desk, "utf8");
  writeFileSync(desk, renderRetentionTable(html));
}
