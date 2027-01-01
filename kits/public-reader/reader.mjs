// A browser-only reader. The four calls below take no user-supplied arguments.
const sources = new Map([
  ["desk", ["https://rightsmesh-desk.vercel.app", "get_desk_state", "Compare published retention periods"]],
  ["clock", ["https://statuteclock-peer.vercel.app", "list_jurisdictions", "List supported privacy rights by region"]],
  ["northstar", ["https://northstar-cloud-lake.vercel.app", "get_retention_policy", "Read Northstar's retention schedule"]],
  ["velogrid", ["https://velogrid-privacy.vercel.app", "get_data_categories", "Check VeloGrid's third-party sharing"]]
]);
const protocol = "nsdeploy-actions-v1";

export function describeSource(id) {
  if (!sources.has(id)) throw new TypeError("Unknown public source");
  const [origin, action, title] = sources.get(id);
  return {origin, action, title};
}

function list(rows, max = 32) {
  if (!Array.isArray(rows) || !rows.length || rows.length > max) throw Error("Missing or invalid public records");
  return rows;
}
function text(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 512) throw Error("Invalid policy field");
  return value.trim();
}

// Select display fields only. Never forward raw replies to an agent or insert them as HTML.
export function publicRows(id, result) {
  describeSource(id);
  if (result?.ok !== true || !result.data) throw Error("No public result");
  const data = result.data;
  if (id === "clock") return list(data).map(row => [
    text(row.label), list(row.rightsWithVerifiedDeadline).map(text).join(", ")
  ]);
  if (id === "desk") return list(data.publicRetentionComparison).map(row => [
    text(row.company), text(row.category), text(row.retentionPeriod), text(row.startsWhen)
  ]);
  if (data.originId !== id) throw Error("Unexpected policy source");
  if (id === "northstar") return list(data.schedules).map(row => [
    text(row.categoryId), text(row.retentionPeriod), text(row.startsWhen)
  ]);
  return list(data.categories).map(row => {
    if (typeof row.sharedWithThirdParties !== "boolean") throw Error("Unknown sharing status");
    return [text(row.label), row.sharedWithThirdParties ? "Shared with third parties" : "Not shared with third parties"];
  });
}

export async function readPublic(id, approve) {
  const { origin, action, title } = describeSource(id);
  if (typeof approve !== "function" || await approve({origin, action, title}) !== true) return null;
  if (window.location.origin === origin) throw Error("Use the local site directly");
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = title;
  frame.sandbox = "allow-scripts allow-same-origin";
  frame.referrerPolicy = "no-referrer";
  frame.src = origin + "/bridge/action-bridge.html";
  let channel, onReady, timer;
  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error("Public source timed out")), 12000);
      onReady = event => {
        if (channel || event.origin !== origin || event.source !== frame.contentWindow ||
            event.data?.protocol !== protocol || event.data.type !== "ready") return;
        try {
          channel = new MessageChannel();
          channel.port1.onmessage = ({data}) => {
            try {
              if (data?.id !== 1 || data.ok !== true) throw Error("Public read unavailable");
              resolve({origin, action, title, rows: publicRows(id, data.value)});
            } catch (error) { reject(error); }
          };
          event.source.postMessage({protocol, type:"connect"}, origin, [channel.port2]);
          channel.port1.postMessage({type:"execute", id:1, name:action, args:{}, requestId:crypto.randomUUID()});
        } catch (error) { reject(error); }
      };
      window.addEventListener("message", onReady);
      document.body.append(frame);
    });
  } finally {
    clearTimeout(timer);
    window.removeEventListener("message", onReady);
    channel?.port1.close();
    frame.remove();
  }
}
