/* One light for every piece of glass on the page: the cursor. Each pane's rim
   brightens on the side that faces it. One listener serves them all. */

const panes = new Set<HTMLElement>();
const REACH = 420;                 // px beyond which a pane no longer notices the cursor
let frame = 0;
let x = 0;
let y = 0;

function light() {
  frame = 0;
  // read everything first, then write, so the browser lays the page out once
  const boxes = [...panes].map(pane => [pane, pane.getBoundingClientRect()] as const);
  for (const [pane, box] of boxes) {
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    const near = Math.max(0, 1 - Math.hypot(dx, dy) / REACH);
    if (near === 0 && pane.dataset.lit !== 'true') continue;
    pane.dataset.lit = String(near > 0);
    pane.style.setProperty('--gx', `${(x - box.left).toFixed(1)}px`);
    pane.style.setProperty('--gy', `${(y - box.top).toFixed(1)}px`);
    pane.style.setProperty('--glow', near.toFixed(3));
  }
}

function onMove(event: PointerEvent) {
  x = event.clientX;
  y = event.clientY;
  if (!frame) frame = requestAnimationFrame(light);
}

export function watchLight(pane: HTMLElement): () => void {
  if (panes.size === 0) window.addEventListener('pointermove', onMove, { passive: true });
  panes.add(pane);
  return () => {
    panes.delete(pane);
    if (panes.size === 0) window.removeEventListener('pointermove', onMove);
  };
}
