# RightsMesh practice studio

The four sites include a self-contained exercise panel. Open #investigation to expand it. Start with The Ghost Account, advance to Review and change the branch to pause rather than close the account. Compare the profile clock with the audit log and the unknown backup period. Check a source to compare the local exercise with a peer. Each check requires a separate decision.

## Running the four sites

With Node 22, run `node scripts/preview-investigation.mjs` from the project root and open http://127.0.0.1:8170/#investigation. Ports 8171, 8172 and 8173 serve Northstar, VeloGrid and StatuteClock. Only the practice links use these loopback mappings. Legacy links may open public sites. Stop with Ctrl+C.

Run `node scripts/build-investigation.mjs` after changes to kits/investigation or a peer model. This copies the shared files into each independently hosted site and regenerates Desk examples. Run `npm test`. Run `node scripts/offline-investigation.mjs` for the standalone HTML practice panels without chat, real requests, the Vault or peer connections.

## Scope and evidence

- Five narratives, two branches each. Exactly one input changes per story. Fictional choices and prepared explanations are not evidence about any real service. StatuteClock's exercise uses the existing EU access calculation with sample dates and no extra holidays. The full calculator remains separate.
- Fourteen read actions across the four sites. Desk can check one selected source via check_practice_source. No arbitrary destination or free text. An approved check opens a fixed peer frame and passes only the preset options over a MessageChannel. The peer sees the network request and may receive cookies. Testing used loopback origins. Hosted frames require the expected Desk origin and the same peer versions. No production or live model session was tested.
- A matching result means identical model output. It is not an independent attestation. A local practice file includes a SHA-256 checksum, not a signature. Recomputing it is possible. The checker also compares against the current simulator, excluding the historical peer-check labels. No company key is approved.
- Desk and peer model checks were tested with synthetic browser data. During browser automation, confirmation was stubbed separately for rejection and acceptance. File export was captured in memory for an unchanged versus edited file test.
- The independent review covered the simulation logic, permission copy and dated service target. The subsequent agent wrapper for check_practice_source was tested separately in the browser. Hosted review and external sign-off remain open.

## P2 design study

Test whether users can identify the one changed fact and its effect without reading every exhibit. Try a short highlight confined to the changed row, preserve keyboard focus on the selected step and offer an instant transition under reduced motion. Compare phone and desktop recordings before adding animation. No animation is required to read the evidence.

## Desk workspace navigation

Start the four local sites with `node scripts/preview-investigation.mjs` and open http://127.0.0.1:8170/. Desk starts at the guided request. My records shows the case passport, Practice opens the fictional investigation, and Advanced tools links to individual tools and the developer reference.

Workspace links use the existing element IDs as URL fragments. `sites/desk/workspace.js` shows the direct workbench panel containing the target. Panels stay mounted while hidden so inputs survive navigation. For a programmatic transition, call `openDeskSection(id)` after preparing the destination. Add advanced entry points to the tool index in `sites/desk/index.html`.
