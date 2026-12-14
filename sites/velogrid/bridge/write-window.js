// Standard bridge write-window for VeloGrid AdTech (fictional adtech demo peer).
// Runs in a visible window on VeloGrid's origin so the visitor confirms the DSAR
// directly on the company site. Only the 3-field non-PII receipt returns to the caller.
import { createCompanyPrivacyPeer } from "../kit/company-core.mjs";
import { VALID_JURISDICTIONS, VALID_RIGHTS } from "../kit/privacy-guard.mjs";
import { VELOGRID_CONFIG } from "../velogrid-peer.mjs";

export class WriteWindow {
  static CALLERS = [
    "https://rightsmesh-desk.vercel.app"
  ];

  static FIELDS = [
    {
      fieldKey: "demoIdentifier",
      label: "Demo device or ad profile identifier (fictional only, stays in this window)",
      type: "text",
      autocomplete: "off",
      maxLength: 80
    }
  ];

  static SITE_NAME = "VeloGrid AdTech";
  static CONFIRM_LABEL = "Submit Demo Privacy Request";

  static definition() {
    return {
      name: "submit_company_dsar",
      description: "Submit a zero-PII demo privacy request on VeloGrid AdTech in a confirmation window on VeloGrid's origin. Call get_privacy_profile first. Never ask the visitor for personal details in chat; they enter a demo identifier inside VeloGrid's window. Returns only ticketId, dueDate (null; refer to StatuteClock), and sha256Receipt, or ok false if cancelled.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: ["https://rightsmesh-desk.vercel.app"],
      confirmsInWindow: true,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["jurisdiction", "right"],
        properties: {
          jurisdiction: {
            type: "string",
            enum: [...VALID_JURISDICTIONS],
            description: "Privacy law area supported by VeloGrid AdTech."
          },
          right: {
            type: "string",
            enum: [...VALID_RIGHTS],
            description: "Privacy request type supported by VeloGrid AdTech."
          }
        }
      },
      execute: WriteWindow.start
    };
  }

  static start(args, context) {
    const peer = createCompanyPrivacyPeer(VELOGRID_CONFIG);
    const version = peer.getState().version;
    const preflight = peer.preflightLocalDsar({
      jurisdiction: args?.jurisdiction,
      right: args?.right,
      expectedVersion: version
    });
    if (!preflight.ok) {
      return { ok: false, reason: preflight.reason };
    }
    const state = {
      peer,
      version,
      request: { jurisdiction: args.jurisdiction, right: args.right },
      preflight: preflight.data,
      caller: WriteWindow.hostOf(context?.callerOrigin),
      done: false
    };
    return new Promise(WriteWindow.showForm.bind(null, state));
  }

  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = `${WriteWindow.SITE_NAME} — Confirm Privacy Request`;
    WriteWindow.addStyles();
    const box = WriteWindow.element("main", "");
    box.append(
      WriteWindow.intro(state),
      WriteWindow.summaryCard(state),
      WriteWindow.form(state, box)
    );
    document.body.append(WriteWindow.header(), box);
    state.form.elements[WriteWindow.FIELDS[0].fieldKey].focus();
  }

  static addStyles() {
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../style.css", import.meta.url).href;
    document.head.append(sheet);
  }

  static header() {
    const header = document.createElement("header");
    header.className = "hero";
    header.append(WriteWindow.element("span", WriteWindow.SITE_NAME, "brand"));
    return header;
  }

  static intro(state) {
    const intro = WriteWindow.element("section", "", "panel");
    intro.append(
      WriteWindow.element("h1", "Confirm demo privacy request on VeloGrid AdTech"),
      WriteWindow.element("p", `The assistant on ${state.caller} asked to prepare a demo request here. Use a fictional demo identifier only — it stays in this window and is never returned to the calling chat. Only the ticket number, statutory-only target note, and SHA-256 verification code return.`)
    );
    return intro;
  }

  static summaryCard(state) {
    const card = WriteWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "What you are confirming");
    card.append(
      WriteWindow.element("p", `Company: ${state.preflight.companyName} (fictional demo origin)`),
      WriteWindow.element("p", `Privacy law area: ${state.request.jurisdiction}`),
      WriteWindow.element("p", `Request type: ${state.request.right}`),
      WriteWindow.element("p", `Target date policy: ${state.preflight.claimedDueDateLabel}`)
    );
    return card;
  }

  static form(state, box) {
    const form = WriteWindow.element("form", "", "panel");
    form.noValidate = true;
    state.form = form;
    state.messages = {};
    state.messages.request = WriteWindow.message("request");
    state.messages.request.setAttribute("role", "alert");
    const fieldset = document.createElement("fieldset");
    fieldset.append(WriteWindow.element("legend", "Local demo confirmation"));
    for (const field of WriteWindow.FIELDS) {
      fieldset.append(WriteWindow.field(state, field));
    }
    const confirmButton = WriteWindow.element("button", WriteWindow.CONFIRM_LABEL);
    confirmButton.type = "submit";
    const cancelButton = WriteWindow.element("button", "Cancel", "secondary");
    cancelButton.type = "button";
    const actions = WriteWindow.element("div", "", "btn-row");
    actions.append(confirmButton, cancelButton);
    form.append(state.messages.request, fieldset, actions);
    form.addEventListener("submit", WriteWindow.submit.bind(null, state, box));
    cancelButton.addEventListener("click", WriteWindow.cancel.bind(null, state, box));
    return form;
  }

  static field(state, field) {
    const id = `write-${field.fieldKey}`;
    const wrap = WriteWindow.element("div", "", "field");
    const label = WriteWindow.element("label", field.label);
    label.htmlFor = id;
    const input = document.createElement("input");
    input.id = id;
    input.name = field.fieldKey;
    input.type = field.type;
    input.autocomplete = field.autocomplete;
    input.maxLength = field.maxLength;
    input.placeholder = "e.g. demo-ad-profile-01";
    input.required = true;
    state.messages[field.fieldKey] = WriteWindow.message(field.fieldKey);
    input.setAttribute("aria-describedby", state.messages[field.fieldKey].id);
    wrap.append(label, input, state.messages[field.fieldKey]);
    return wrap;
  }

  static async submit(state, box, event) {
    event.preventDefault();
    if (state.done) return;
    const demoId = String(state.form.elements.demoIdentifier.value || "").trim();
    const errors = {};
    if (demoId.length < 2) {
      errors.demoIdentifier = "Enter a short fictional demo identifier (at least 2 characters).";
    }
    WriteWindow.showErrors(state, errors);
    if (Object.keys(errors).length > 0) return;

    const res = await state.peer.submitLocalDsar({
      jurisdiction: state.request.jurisdiction,
      right: state.request.right,
      expectedVersion: state.version
    });
    if (!res.ok) {
      WriteWindow.showErrors(state, { request: res.reason });
      return;
    }
    state.done = true;
    box.replaceChildren(WriteWindow.confirmation(state, res.data));
    state.resolve(WriteWindow.result(res.data));
  }

  static showErrors(state, errors) {
    let first = null;
    for (const name of Object.keys(state.messages)) {
      const text = errors[name] || "";
      state.messages[name].textContent = text;
      state.messages[name].hidden = !text;
      const input = state.form.elements[name];
      if (input) {
        input.setAttribute("aria-invalid", text ? "true" : "false");
        if (text && !first) first = input;
      }
    }
    first?.focus();
  }

  static confirmation(state, done) {
    const box = WriteWindow.element("section", "", "panel");
    box.append(
      WriteWindow.element("h2", "Demo Request Submitted"),
      WriteWindow.element("p", `Ticket: ${done.ticketId}`),
      WriteWindow.element("p", "Company target date: none (refer to StatuteClock for statutory deadlines)."),
      WriteWindow.element("p", `Verification code (SHA-256): ${done.sha256Receipt}`),
      WriteWindow.element("p", `This window closes now. The chat on ${state.caller} receives only the non-PII receipt.`)
    );
    return box;
  }

  static cancel(state, box) {
    if (state.done) return;
    state.done = true;
    const notice = WriteWindow.element("section", "", "panel");
    notice.append(
      WriteWindow.element("h2", "Cancelled"),
      WriteWindow.element("p", `Nothing was submitted. This window closes now, and the chat on ${state.caller} carries on.`)
    );
    box.replaceChildren(notice);
    state.resolve({
      ok: false,
      reason: "The visitor cancelled in VeloGrid AdTech's window. Nothing was submitted."
    });
  }

  static result(done) {
    return {
      ok: true,
      ticketId: done.ticketId,
      dueDate: done.dueDate,
      sha256Receipt: done.sha256Receipt,
      note: "Submitted on VeloGrid AdTech's origin. Only the 3-field non-PII receipt is returned."
    };
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  static message(name) {
    const line = WriteWindow.element("p", "", "help-note");
    line.id = `write-${name}-error`;
    line.hidden = true;
    return line;
  }
}
