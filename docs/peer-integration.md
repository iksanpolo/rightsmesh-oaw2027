# Checking a privacy policy across sites

Use the anonymous path first. It needs no model key, registry entry, ticket, or user account. The two example companies and their promises are fictional.

## Reproduce the journey

1. On [StatuteClock](https://statuteclock-peer.vercel.app/#calculator-title), choose the Indonesia access example. Save it, change the right to correction, recalculate, and save again. Both comparisons should remain. An unsupported right should leave Save disabled.
2. Under the estimate choose **Check Northstar Cloud**. Decline to stop before any connection. Approve a fresh lookup to see the public target of 14 days. Repeat for VeloGrid, which states no separate target. Compare what is promised, without treating a company target as a statutory deadline.
3. Choose **Preview a letter in Desk**. Only the region and right are sent. Confirm in the Desk window. The template lives only in that window. Closing it returns a status without copying the letter or accessing the personal vault.
4. In [Case Builder](https://rightsmesh-desk.vercel.app/#draft-workbench), select the region and right. Choose **Review and save a deadline**. Inspect both fields before continuing. Enter the anonymous timestamp in the StatuteClock window, calculate, and choose Save or Cancel. Check the list on StatuteClock. If the connection closes without confirmation, inspect the list before retrying.
5. Review all 12 available positions before clearing a list. Clearing is destructive and requires confirmation. A date without a time cannot establish whether an hourly deadline was met on its last day.

## Connect a new reader

Read the destination's agent manifest and resolve its bridge on the same origin. A browser using the included runtime can call the following function from a click handler. Use the function only for the public example origins. Allow the exact origin in the reader's frame policy. Treat responses as data and render using textContent.

```js
import { ActionBridgeClient } from "./runtime/action-transport.js";

export async function readPolicy() {
  const origin = "https://northstar-cloud-lake.vercel.app";
  if (!confirm("Read the public retention schedule from " + origin + "? No case fields are sent.")) return;
  const client = new ActionBridgeClient(origin + "/bridge/action-bridge.html");
  try {
    await client.connect();
    const result = await client.request("execute", {
      name: "get_retention_policy", args: {}, requestId: crypto.randomUUID()
    });
    if (!result?.ok || result.data?.originId !== "northstar" || !Array.isArray(result.data.schedules)) {
      throw new Error("Policy unavailable");
    }
    return result.data.schedules.map(({categoryId, retentionPeriod, startsWhen, deletionMethod}) =>
      ({categoryId, retentionPeriod, startsWhen: startsWhen ?? "Unspecified", deletionMethod}));
  } finally {
    client.dispose();
  }
}
```

| Destination | Public to any caller | Restricted to a named first-party review flow |
|---|---|---|
| Desk | get_desk_state returns a public overview | StatuteClock can open review_draft_template |
| StatuteClock | list_jurisdictions, calculate_statutory_deadline, get_escalation_authority, audit_statutory_extension | Desk can open review_deadline_watch |
| Northstar and VeloGrid | get_privacy_profile, get_data_categories, get_retention_policy | Only Desk can request a top-level ticket lookup or company window |

Public calculations accept anonymous inputs. The review flows use only two enum fields. No shared action can clear a watchlist or lock a Desk receipt. The independent StatuteClock MCP endpoint remains read-only.

## Build a practice company

From a clean checkout with Node 22 or later, use a new directory outside the repository.

```sh
npm test
npm run init-peer -- --list
npm run init-peer -- --industry saas --out ../sample-company
python3 -m http.server 8080 --bind 127.0.0.1 --directory ../sample-company
```

Visit http://127.0.0.1:8080/ to inspect the three schedules before using any assistant. Repeat with adtech, ecommerce, fintech or healthcare in separate empty directories. The server above is for local review. For HTTPS deployment, apply the generated response headers, adapt the fictional policies and review the Desk origin restriction before enabling any ticket lookup.

Public labels, periods and triggers in Desk come from both company configurations. After editing a policy, run `node scripts/build-retention-table.mjs` and `npm test`. The tests compare the public overview, HTML and policy data. A missing trigger remains unspecified. The checks cannot establish a company's actual deletion practices.
