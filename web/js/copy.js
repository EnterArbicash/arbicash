// Buttons that copy the text in their data-copy. When the browser refuses, the text on the page is selected instead.
for (const b of document.querySelectorAll('[data-copy]')) {
  const label = b.textContent; let back = 0;
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch {
      const at = [...document.querySelectorAll('.ca, .hash')].find((x) => x.textContent === b.dataset.copy);
      if (at) getSelection().selectAllChildren(at);
      b.textContent = 'Selected, now copy it';
    }
    clearTimeout(back); back = setTimeout(() => { b.textContent = label; }, 2200);
  });
}
