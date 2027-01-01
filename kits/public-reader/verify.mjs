// Optional browser check. The user's policy lookup and verification are separate.
import {describeSource} from "./reader.mjs";

const verifier = "https://ghea12.github.io/trustdesk/";
const names = new Map([["desk","rightsmesh_desk"],["clock","statute_clock"],
  ["northstar","northstar_privacy"],["velogrid","velogrid_privacy"]]);
const action = "validate_agent_site";
const protocol = "nsdeploy-actions-v1";

export function previewCheck(id) {
  return {verifier, target: describeSource(id).origin + "/" + names.get(id), action};
}

export function checkSummary(id, result) {
  const {target} = previewCheck(id);
  const checks = result?.checks;
  if (result?.target?.url !== target || !Array.isArray(checks) ||
      checks.length < 1 || checks.length > 64) throw Error("Unrecognized report");
  const seen = new Set();
  const rows = checks.map(item => {
    if (!/^[a-z0-9_]{1,64}$/.test(item?.id ?? "") || typeof item.id !== "string" ||
        seen.has(item.id) || !["pass","warn","fail"].includes(item.status) ||
        typeof item.label !== "string" || !item.label.trim() || item.label.length > 240)
      throw Error("Invalid check");
    seen.add(item.id);
    return [item.status, item.label.trim()];
  });
  const counts = ["pass","warn","fail"].map(key => {
    const count = rows.filter(([s]) => s === key).length;
    if (count !== result.counts?.[key]) throw Error("Check counts disagree");
    return count;
  });
  return {target, counts, rows};
}

export async function verifyPublic(id, approve) {
  const info = previewCheck(id);
  if (typeof approve !== "function" || (await approve({...info})) !== true) return null;
  const origin = new URL(verifier).origin;
  if (location.origin === origin) throw Error("Open this on another origin");
  const frame = document.createElement("iframe");
  frame.title = "Check published network files";
  frame.hidden = true;
  frame.referrerPolicy = "no-referrer";
  frame.sandbox = "allow-scripts allow-same-origin";
  frame.src = verifier + "bridge/action-bridge.html";
  let channel, timer, connect;
  try {
    return await new Promise((resolve, reject) => {
      const fail = () => reject(Error("External check unavailable"));
      timer = setTimeout(fail, 20000);
      connect = event => {
        if (channel || event.origin !== origin || event.source !== frame.contentWindow ||
            event.data?.protocol !== protocol || event.data.type !== "ready") return;
        try {
          channel = new MessageChannel();
          let expected = 1;
          channel.port1.onmessageerror = fail;
          channel.port1.onmessage = ({data}) => {
            try {
              if (data?.id !== expected || data.ok !== true) return fail();
              if (expected === 1) {
                if (!Array.isArray(data.value) || data.value.length > 100) return fail();
                const match = data.value.filter(item => item?.name === action);
                if (match.length !== 1 || match[0].effect !== "read") return fail();
                expected = 2;
                channel.port1.postMessage({id:2, type:"execute", name:action,
                  args:{url:info.target}, requestId:crypto.randomUUID()});
              } else {
                resolve(checkSummary(id, data.value));
              }
            } catch { fail(); }
          };
          event.source.postMessage({protocol, type:"connect"}, origin, [channel.port2]);
          channel.port1.postMessage({type:"catalog", id:1});
        } catch { fail(); }
      };
      window.addEventListener("message", connect);
      document.body.append(frame);
    });
  } finally {
    clearTimeout(timer);
    window.removeEventListener("message", connect);
    channel?.port1.close();
    frame.remove();
  }
}
