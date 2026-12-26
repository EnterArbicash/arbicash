// The menu: a full sheet on phones, and on every screen the same move from one place to the next.
const root = document.documentElement; const button = document.querySelector('#menu'); const main = document.querySelector('main');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function open(on) { if (!button) return; root.toggleAttribute('data-menu', on); button.setAttribute('aria-expanded', String(on)); main.inert = on; }
if (button) {
  button.addEventListener('click', () => open(!root.hasAttribute('data-menu')));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.hasAttribute('data-menu')) { open(false); button.focus(); } });
  matchMedia('(min-width: 901px)').addEventListener('change', () => open(false)); addEventListener('pageshow', () => open(false));
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href*="#"]:not(.skip)'); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const url = new URL(a.href); const to = url.pathname === location.pathname && url.hash && document.getElementById(url.hash.slice(1)); if (!to) return;
  e.preventDefault();
  const jump = () => {
    open(false); if (url.hash !== location.hash) history.pushState(null, '', url.hash);
    to.scrollIntoView(); to.tabIndex = -1; to.focus({ preventScroll: true });
  };
  if (!document.startViewTransition || calm.matches) { jump(); return; }
  root.dataset.way = to.getBoundingClientRect().top < 0 ? 'back' : 'on';
  document.startViewTransition(jump).finished.catch(() => {}).then(() => delete root.dataset.way);
});
