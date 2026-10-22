// The lightweight brand intro does not wait for the 3D module or font downloads.
(() => {
  const root = document.documentElement, intro = document.querySelector('#pre');
  const started = performance.now();
  let finished = false, timeout;
  root.classList.add('booting');
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    setTimeout(() => {
      intro.classList.add('done');
      document.body.dataset.ready = '1';
      root.classList.remove('booting');
    }, Math.max(0, 620 - (performance.now() - started)));
  };
  addEventListener('landing-ready', finish, { once: true });
  // Fonts, a GPU driver or a failed module must never trap the page behind an intro.
  timeout = setTimeout(finish, 3500);
})();
