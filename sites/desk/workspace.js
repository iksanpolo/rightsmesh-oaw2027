// Keep all panels mounted so switching workspaces preserves an unfinished draft.
export function openDeskSection(id) {
  if (location.hash !== '#' + id) location.hash = id;
  showSection(id, true);
}

function showSection(id, focus) {
  const main = document.querySelector('.workbench');
  if (!main) return;
  const target = document.getElementById(id) || document.getElementById('guide-title');
  const panel = target.closest('.workbench > section, .workbench > div');
  if (!panel) return;
  for (const item of main.querySelectorAll(':scope > section, :scope > div')) {
    item.hidden = item !== panel;
  }
  const home = panel.contains(document.getElementById('guide-title')) ? 'guide-title'
    : ['requests','investigation'].includes(panel.id) ? panel.id : 'advanced';
  for (const link of main.querySelectorAll('.desk-nav a')) {
    if (link.hash === '#' + home) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (target.matches('details')) target.open = true;
  if (panel.id === 'investigation' && panel.shadowRoot) panel.shadowRoot.querySelector('details').open = true;
  if (focus) {
    const heading = target.querySelector('h2') || target;
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
    main.scrollIntoView({block:'start'});
  }
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('hashchange', () => showSection(location.hash.slice(1), true));
  showSection(location.hash.slice(1), false);
}
