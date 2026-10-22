// One owner for each animation frame; hidden pages and lost contexts suspend work.
export function createFrameLoop(draw, {
  request = requestAnimationFrame, cancel = cancelAnimationFrame,
  onError = error => console.warn('Animation frame failed; retrying.', error), onFatal = () => {},
} = {}) {
  let pending = null, running = false, failures = 0;
  const schedule = () => { if (running && pending === null) pending = request(tick); };
  const tick = time => {
    pending = null;
    if (!running) return;
    let continuous = true;
    try { continuous = draw(time) !== false; failures = 0; }
    catch (error) {
      failures++;
      try { onError(error, failures); }
      finally {
        if (failures >= 3) {
          running = false;
          if (pending !== null) cancel(pending);
          pending = null;
          onFatal(error);
        }
      }
    } finally { if (continuous) schedule(); }
  };
  return {
    start() { if (!running) { running = true; failures = 0; } schedule(); },
    stop() { running = false; if (pending !== null) cancel(pending); pending = null; },
  };
}

export function bindGraphicsLifecycle(canvas, { pause, resume, lost, restored }, page = document, host = window) {
  let contextLost = false, suspended = false;
  const sync = () => suspended || page.hidden ? pause('page') : contextLost ? pause('context') : resume();
  const lose = event => { event.preventDefault(); contextLost = true; lost(); sync(); };
  const restore = () => { contextLost = false; restored(); sync(); };
  const hide = () => { suspended = true; sync(); };
  const show = () => { suspended = false; sync(); };
  canvas.addEventListener('webglcontextlost', lose);
  canvas.addEventListener('webglcontextrestored', restore);
  page.addEventListener('visibilitychange', sync);
  host.addEventListener('pagehide', hide);
  host.addEventListener('pageshow', show);
  sync();
  return () => {
    pause();
    canvas.removeEventListener('webglcontextlost', lose);
    canvas.removeEventListener('webglcontextrestored', restore);
    page.removeEventListener('visibilitychange', sync);
    host.removeEventListener('pagehide', hide);
    host.removeEventListener('pageshow', show);
  };
}

export function resizeDrawingBuffer(renderer, width, height, pixelRatio) {
  const size = renderer.getSize({ set(x, y) { this.x = x; this.y = y; return this; } });
  if (size.x === width && size.y === height && renderer.getPixelRatio() === pixelRatio) return false;
  // setPixelRatio calls setSize internally. This sets dimensions and ratio once.
  renderer.setDrawingBufferSize(width, height, pixelRatio);
  return true;
}

// Browser chrome and orientation can emit a stream of different viewport
// heights. Track layout now and reallocate the backing buffer once it settles.
export function createResizeHandler(measure, commit, {
  delay = 120, schedule = setTimeout, cancel = clearTimeout,
} = {}) {
  let pending;
  return () => {
    measure();
    if (pending !== undefined) cancel(pending);
    pending = schedule(() => { pending = undefined; commit(); }, delay);
  };
}

// A layout fallback must retain the reader's paragraph, even when preceding
// card heights change as virtual scrolling is replaced by native scrolling.
export function preserveReadAnchor(anchor, changeLayout, {
  request = requestAnimationFrame, scrollBy = dy => window.scrollBy(0, dy),
} = {}) {
  const before = anchor?.getBoundingClientRect().top;
  changeLayout();
  if (!Number.isFinite(before)) return;
  request(() => {
    if (!anchor.isConnected) return;
    const after = anchor.getBoundingClientRect().top;
    if (Number.isFinite(after)) scrollBy(after - before);
  });
}
