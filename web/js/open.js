// Runs before the first paint, on every page. The opening plays each time the front page is opened or reloaded. It does not
// play when you come from another page here (the page transition does that move), go back, or follow a link to a section.
(() => {
  const root = document.documentElement; const kind = performance.getEntriesByType('navigation')[0]?.type;
  if (window.ArbiNative) root.classList.add('is-app');
  const inside = kind === 'navigate' && document.referrer.startsWith(location.origin);
  if (kind !== 'back_forward' && !inside && !location.hash && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const skip = ['wheel', 'touchmove', 'keydown', 'pointerdown']; root.dataset.opening = ''; history.scrollRestoration = 'manual';
    const top = () => { if ('opening' in root.dataset) scrollTo(0, 0); }; addEventListener('DOMContentLoaded', top); addEventListener('load', top); // a reload halfway down starts at the top too
    const done = () => { delete root.dataset.opening; history.scrollRestoration = 'auto'; clearTimeout(timer); skip.forEach((n) => removeEventListener(n, done)); };
    const timer = setTimeout(done, 4200); skip.forEach((n) => addEventListener(n, done, { passive: true }));
  }
  // going back in history puts the page on top away again, instead of laying another one over it
  addEventListener('pagereveal', (e) => {
    const go = window.navigation && navigation.activation; if (!e.viewTransition || !go || !go.from) return;
    if (go.navigationType === 'traverse' && go.entry.index < go.from.index) { root.dataset.way = 'back'; e.viewTransition.finished.catch(() => {}).then(() => delete root.dataset.way); }
  });
})();
