/* The shape of a piece of glass, as a picture an SVG displacement filter can use.

   The glass is flat in the middle and rounds off towards its edge. Light passing
   through that rounded edge bends inwards (Snell's law), so the page behind is
   squeezed along the rim and untouched in the middle. Red holds the sideways
   bend, green the vertical one, and mid grey means "straight through". */

const GLASS_INDEX = 1.5;
const BASE_THICKNESS = 0.7;        // flat glass under the rounded edge, in bezel heights
const SAMPLES = 128;
const MAX_SIDE = 720;              // big panels get a smaller map; the bend is smooth enough

/** How far light lands from where it entered, edge (0) to flat (1), scaled to 0..1. */
const BEND = (() => {
  const height = (t: number) => (1 - (1 - t) ** 4) ** 0.25;
  const raw = Array.from({ length: SAMPLES }, (_, i) => {
    const t = (i + 0.5) / SAMPLES;
    const slope = (height(t + 0.002) - height(t - 0.002)) / 0.004;
    const incoming = Math.atan(slope);
    const inside = Math.asin(Math.sin(incoming) / GLASS_INDEX);
    return Math.tan(incoming - inside) * (height(t) + BASE_THICKNESS);
  });
  const most = Math.max(...raw);
  return raw.map(v => v / most);
})();

const cache = new Map<string, string>();

export function lensMap(width: number, height: number, radius: number, bezel: number): string {
  const key = [width, height, radius, bezel].join('x');
  const known = cache.get(key);
  if (known) return known;

  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const w = Math.max(2, Math.round(width * scale));
  const h = Math.max(2, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const r = Math.min(radius, width / 2, height / 2);
  const depth = Math.min(bezel, width / 2, height / 2);
  const image = ctx.createImageData(w, h);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const x = (px + 0.5) / scale - width / 2;
      const y = (py + 0.5) / scale - height / 2;
      const qx = Math.abs(x) - width / 2 + r;
      const qy = Math.abs(y) - height / 2 + r;
      const corner = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const inside = r - corner - Math.min(Math.max(qx, qy), 0);
      let nx = 0;
      let ny = 0;
      if (inside < depth) {
        const bend = BEND[Math.min(SAMPLES - 1, Math.max(0, Math.floor((inside / depth) * SAMPLES)))];
        if (qx > 0 && qy > 0 && corner > 0) {
          nx = (qx / corner) * Math.sign(x) * bend;
          ny = (qy / corner) * Math.sign(y) * bend;
        } else if (qx > qy) nx = Math.sign(x) * bend;
        else ny = Math.sign(y) * bend;
      }
      const at = (py * w + px) * 4;
      image.data[at] = Math.round(127.5 - nx * 127.5);
      image.data[at + 1] = Math.round(127.5 - ny * 127.5);
      image.data[at + 2] = 128;
      image.data[at + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const url = canvas.toDataURL('image/png');
  if (cache.size > 60) cache.clear();
  cache.set(key, url);
  return url;
}

/** Only Chromium can bend what is behind an element; the others get frosted glass. */
export function canRefract(): boolean {
  const ua = navigator.userAgent;
  return /Chrome\//.test(ua) && !/Firefox/.test(ua)
    && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}
