// Keep all panels mounted so switching workspaces preserves an unfinished draft.
const PAGE_ANCHORS = new Set(['top', 'how-it-works', 'workbench-anchor', 'panel3-heading', 'security-defense', 'compare-without', 'add-kit']);

const OFFICER_CASES = {
  ghost: {
    req: 'EU GDPR · Deletion / Erasure (Art. 17)',
    origin: 'Northstar Cloud (synthetic sample)',
    clock: '30 days base · extension notice missing',
    clockClass: 'st-warn',
    gap: 'Activity logs 90d · backups unscheduled',
    gapClass: 'st-warn'
  },
  tracker: {
    req: 'California CCPA · Withdraw Consent / Opt-Out',
    origin: 'VeloGrid AdTech (synthetic sample)',
    clock: '45 days statutory ceiling (CCPA § 7021)',
    clockClass: 'st-ok',
    gap: 'Audience profiling & partner sharing still active',
    gapClass: 'st-warn'
  },
  silent: {
    req: 'UK DUAA 2025 · Access & Deadline Audit',
    origin: 'Northstar Cloud + StatuteClock (synthetic sample)',
    clock: '1 month base · unnotified extension invalid',
    clockClass: 'st-warn',
    gap: 'No written extension notice within base window',
    gapClass: 'st-warn'
  }
};

const HERO_PRESETS = {
  ghost: {
    verdict: 'Follow-up needed',
    tone: 'warn',
    question: 'A user closed a workspace 45 days ago. Is everything gone?',
    checks: [
      ['Cloud (Northstar)', 'Logs kept 90 days · backups unknown', 'st-warn'],
      ['Ads (VeloGrid)', 'Optional profiling off', 'st-ok'],
      ['Clock (StatuteClock)', 'Notice missing for extension', 'st-warn'],
      ['Vault (Desk)', 'SHA-256 hash local · 0 verified issuers', 'st-neutral']
    ]
  },
  tracker: {
    verdict: 'Consent gap found',
    tone: 'warn',
    question: 'Why are cycling ads still appearing after optional tracking was rejected?',
    checks: [
      ['Cloud (Northstar)', 'Workspace retention within window', 'st-ok'],
      ['Ads (VeloGrid)', 'Audience profile & partner sharing active', 'st-warn'],
      ['Clock (StatuteClock)', 'Base deadline 30 days from receipt', 'st-ok'],
      ['Vault (Desk)', 'SHA-256 hash local · 0 verified issuers', 'st-neutral']
    ]
  },
  silent: {
    verdict: 'Beyond statutory notice',
    tone: 'warn',
    question: 'The company claimed a 2-month extension without sending any notice or reason.',
    checks: [
      ['Cloud (Northstar)', 'Deletion window reached · verify erasure', 'st-warn'],
      ['Ads (VeloGrid)', 'Essential fraud checks only', 'st-ok'],
      ['Clock (StatuteClock)', 'No extension notice within base period', 'st-warn'],
      ['Vault (Desk)', 'Ready for regulator escalation dossier', 'st-neutral']
    ]
  }
};

export function openDeskSection(id) {
  if (location.hash !== '#' + id) location.hash = id;
  showSection(id, true);
}

function showSection(id, focus) {
  if (id && PAGE_ANCHORS.has(id)) return;
  const main = document.querySelector('.workbench');
  if (!main) return;
  const target = (id && document.getElementById(id)) || document.getElementById('guide-title');
  const panel = target?.closest('.workbench > section, .workbench > div');
  if (!panel) return;
  for (const item of main.querySelectorAll(':scope > section, :scope > div')) {
    item.hidden = item !== panel;
  }
  const home = panel.contains(document.getElementById('guide-title')) ? 'guide-title'
    : panel.id === 'requests' ? 'requests'
    : panel.id === 'investigation' ? 'investigation'
    : panel.id === 'evidence-vault' ? 'evidence-vault'
    : 'advanced';
  for (const link of main.querySelectorAll('.desk-nav a')) {
    if (link.hash === '#' + home) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (target.matches('details')) target.open = true;
  if (panel.id === 'investigation' && panel.shadowRoot) {
    const det = panel.shadowRoot.querySelector('details');
    if (det) det.open = true;
  }
  if (focus) {
    const heading = target.querySelector('h2') || target;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    document.getElementById('workbench-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function initStoryInteractions() {
  const verdictEl = document.getElementById('hero-verdict');
  const questionEl = document.getElementById('hero-case-q');
  const checksEl = document.getElementById('hero-checks');
  const presetBtns = document.querySelectorAll('.preset-btn');
  for (const btn of presetBtns) {
    btn.addEventListener('click', () => {
      const data = HERO_PRESETS[btn.dataset.preset];
      if (!data || !checksEl) return;
      for (const b of presetBtns) b.setAttribute('aria-pressed', String(b === btn));
      if (verdictEl) verdictEl.textContent = data.verdict;
      if (questionEl) questionEl.textContent = data.question;
      checksEl.replaceChildren();
      for (const [label, value, cls] of data.checks) {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        dt.textContent = label;
        const dd = document.createElement('dd');
        dd.className = cls;
        dd.textContent = value;
        row.append(dt, dd);
        checksEl.append(row);
      }
    });
  }

  const pauseBtn = document.getElementById('flow-pause');
  const flowStrip = document.getElementById('flow-strip');
  if (pauseBtn && flowStrip) {
    pauseBtn.addEventListener('click', () => {
      const paused = flowStrip.classList.toggle('paused');
      pauseBtn.setAttribute('aria-pressed', String(paused));
      pauseBtn.textContent = paused ? 'Resume animation' : 'Pause animation';
    });
  }

  const tourBtn = document.getElementById('tour-btn');
  const tourDialog = document.getElementById('tour-dialog');
  const tourClose = document.getElementById('tour-close');
  const tourTry = document.getElementById('tour-try-lab');
  if (tourBtn && tourDialog?.showModal) {
    tourBtn.addEventListener('click', () => tourDialog.showModal());
    tourClose?.addEventListener('click', () => tourDialog.close());
    tourTry?.addEventListener('click', () => tourDialog.close());
  }

  // Two-role Persona Switch (Requester vs Privacy Officer)
  const personaBtns = document.querySelectorAll('.persona-btn');
  const personaHint = document.getElementById('persona-hint');
  const workbenchMain = document.querySelector('main.workbench');
  const officerPanel = document.getElementById('officer-workbench');
  const setPersona = (role) => {
    const isOfficer = role === 'officer';
    for (const b of personaBtns) b.setAttribute('aria-pressed', String(b.dataset.persona === role));
    if (workbenchMain) workbenchMain.hidden = isOfficer;
    if (officerPanel) officerPanel.hidden = !isOfficer;
    if (personaHint) {
      personaHint.textContent = isOfficer
        ? 'Privacy Officer (Reviewer): inspect non-PII intake, verify security boundaries, and approve or flag requests.'
        : 'Individual (Requester): draft requests, audit deadlines, and lock local SHA-256 receipts.';
    }
  };
  for (const btn of personaBtns) {
    btn.addEventListener('click', () => setPersona(btn.dataset.persona));
  }

  const officerCaseBtns = document.querySelectorAll('.officer-case-btn');
  const ofReq = document.getElementById('of-req');
  const ofOrigin = document.getElementById('of-origin');
  const ofClock = document.getElementById('of-clock');
  const ofGap = document.getElementById('of-gap');
  const ofBadge = document.getElementById('officer-status-badge');
  const ofDecision = document.getElementById('officer-decision');
  let activeOfficerCase = 'ghost';

  const renderOfficerCase = (key) => {
    activeOfficerCase = key;
    for (const b of officerCaseBtns) b.setAttribute('aria-pressed', String(b.dataset.officerCase === key));
    if (key === 'active') {
      const jurSel = document.getElementById('desk-jurisdiction');
      const rightSel = document.getElementById('desk-right');
      const jurText = jurSel?.options?.[jurSel.selectedIndex]?.text || 'EU GDPR';
      const rightText = rightSel?.options?.[rightSel.selectedIndex]?.text || 'Access to Personal Data';
      if (ofReq) ofReq.textContent = `${jurText} · ${rightText}`;
      if (ofOrigin) ofOrigin.textContent = 'Live Requester Case Builder (local browser)';
      if (ofClock) { ofClock.textContent = 'Ready for StatuteClock deterministic check'; ofClock.className = 'st-ok'; }
      if (ofGap) { ofGap.textContent = '0 PII fields exposed to agent or URL'; ofGap.className = 'st-ok'; }
    } else {
      const c = OFFICER_CASES[key];
      if (!c) return;
      if (ofReq) ofReq.textContent = c.req;
      if (ofOrigin) ofOrigin.textContent = c.origin;
      if (ofClock) { ofClock.textContent = c.clock; ofClock.className = c.clockClass; }
      if (ofGap) { ofGap.textContent = c.gap; ofGap.className = c.gapClass; }
    }
    if (ofBadge) ofBadge.textContent = 'Pending human review';
    if (ofDecision) ofDecision.textContent = 'Awaiting Privacy Officer decision. Nothing is transmitted externally in this local two-role preview.';
  };
  for (const btn of officerCaseBtns) {
    btn.addEventListener('click', () => renderOfficerCase(btn.dataset.officerCase));
  }
  document.getElementById('btn-officer-approve')?.addEventListener('click', () => {
    const stamp = new Date().toISOString().slice(0, 19) + 'Z';
    if (ofBadge) ofBadge.textContent = 'Approved · Receipt signed';
    if (ofDecision) ofDecision.textContent = `Approved at ${stamp} by Privacy Officer (local simulation). Non-PII fulfillment receipt ready for requester verification (${activeOfficerCase}).`;
  });
  document.getElementById('btn-officer-flag')?.addEventListener('click', () => {
    const stamp = new Date().toISOString().slice(0, 19) + 'Z';
    if (ofBadge) ofBadge.textContent = 'Flagged · Escalation needed';
    if (ofDecision) ofDecision.textContent = `Flagged at ${stamp} by Privacy Officer (local simulation). Missing statutory notice or retention gap logged for follow-up (${activeOfficerCase}).`;
  });
  document.getElementById('btn-officer-back')?.addEventListener('click', () => setPersona('requester'));
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('hashchange', () => showSection(location.hash.slice(1), true));
  showSection(location.hash.slice(1), false);
  initStoryInteractions();
}
