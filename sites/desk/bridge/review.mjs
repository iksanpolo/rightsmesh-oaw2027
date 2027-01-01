import { createRightsMeshDesk } from "../desk-core.mjs";

export async function reviewDraft({ jurisdiction, right }) {
  const desk = createRightsMeshDesk();
  const result = await desk.draftDsarLetter({ jurisdiction, right, expectedVersion: desk.getDeskState().data.version });
  if (!result.ok) throw new Error("Unsupported selection");
  return new Promise(resolve => {
    const root = document.createElement("main");
    root.style.cssText = "max-width:38rem;margin:1rem auto;padding:1rem;font:16px/1.45 system-ui;color:#143a52";
    const title = document.createElement("h1");
    title.textContent = result.data.templateSubject;
    const notice = document.createElement("p");
    notice.textContent = "Local preview only. Copy the template before closing. No case, letter or receipt goes back to StatuteClock.";
    const body = document.createElement("textarea");
    body.readOnly = true;
    body.setAttribute("aria-label", "Draft template");
    body.style.cssText = "width:100%;height:45vh;font:inherit";
    body.value = result.data.templateBody;
    const done = document.createElement("button");
    done.textContent = "Close preview";
    done.style.cssText = "font:inherit;padding:.6rem";
    done.onclick = () => { root.remove(); resolve({ status: "reviewed" }); };
    root.append(title, notice, body, done);
    document.body.append(root);
  });
}
