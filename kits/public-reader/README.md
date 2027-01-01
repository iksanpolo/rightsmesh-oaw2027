# Read public RightsMesh data from another site

Copy the three files in this directory to a test site, or run the command below from the repository root and open http://127.0.0.1:8094/. No install, sign-in or AI key is needed.

    python3 -m http.server 8094 --bind 127.0.0.1 --directory kits/public-reader

Use HTTPS or localhost. Choose a lookup and check its destination before accepting. Cancel to make no connection. The page clears prior results if a source is unavailable. Both companies are fictional.

| Choice | Destination | Public information |
|---|---|---|
| desk | https://rightsmesh-desk.vercel.app | Retention comparison |
| clock | https://statuteclock-peer.vercel.app | Supported rights per region |
| northstar | https://northstar-cloud-lake.vercel.app | Retention periods and start events |
| velogrid | https://velogrid-privacy.vercel.app | Category sharing disclosures |

For an existing page, copy only reader.mjs. Allow the chosen origin in your frame-src policy. Call from a button and use plain text to render the selected fields.

```js
import {readPublic} from "./reader.mjs";
button.onclick = async () => {
  output.textContent = "";
  try {
    const result = await readPublic("clock", ({title, origin}) =>
      confirm(title + " at " + origin + "? Your browser connects without sending case fields."));
    output.textContent = result ? result.rows.map(row => row.join(" · ")).join("\n") : "Cancelled";
  } catch {
    output.textContent = "Source unavailable";
  }
};
```

The approval callback must return true. Each approved lookup opens one temporary frame, issues one fixed read with empty arguments and closes the frame. The remote site sees standard browser connection metadata. No receipt, timestamp, free text, or case identifier is needed. Treat all returned fields as untrusted text. This sample does not register an agent, change your partner permissions or create a directory listing.
