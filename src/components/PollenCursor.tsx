import { useEffect, useRef, useState } from 'react';
import Glass from './Glass';
import { drawPollen, loadPollen } from '@/lib/pollen';
import './PollenCursor.css';

const BALL = 26;                   // px across
const TARGETS = 'a, button, label, summary, [role="button"], [role="tab"], [role="listitem"][tabindex]';
const NATIVE = 'input, textarea, select, [contenteditable="true"], .admin';
const LENS_LAG = 14;               // how quickly the glass ring catches up, per second
const TURN_LAG = 16;

/* The cursor is a pollen. It sits exactly on the pointer and rolls the way you
   move it; over anything clickable a glass ring closes around it. Mouse only:
   touch screens, and text fields, keep what they had. */
export default function PollenCursor() {
  const ball = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [on] = useState(() => window.matchMedia('(hover: hover) and (pointer: fine)').matches);

  useEffect(() => {
    const canvas = ball.current;
    const lens = ring.current;
    const ctx = canvas?.getContext('2d');
    if (!on || !canvas || !lens || !ctx) return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const root = document.documentElement;
    const stop = new AbortController();
    const { signal } = stop;
    const at = { x: -100, y: -100, lensX: -100, lensY: -100, turn: 0, heading: Math.PI / 2, toward: Math.PI / 2 };
    let pictures: HTMLCanvasElement | null = null;
    let frame = 0;
    let last = 0;
    let seen = false;

    const tick = (now: number) => {
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      const swing = Math.atan2(Math.sin(at.toward - at.heading), Math.cos(at.toward - at.heading));
      at.heading += swing * (1 - Math.exp(-TURN_LAG * seconds));
      const catchUp = still ? 1 : 1 - Math.exp(-LENS_LAG * seconds);
      at.lensX += (at.x - at.lensX) * catchUp;
      at.lensY += (at.y - at.lensY) * catchUp;
      canvas.style.translate = `${at.x}px ${at.y}px`;
      lens.style.translate = `${at.lensX}px ${at.lensY}px`;
      if (pictures) drawPollen(ctx, pictures, at.turn, at.heading);
      const settled = Math.abs(swing) < 0.01 && Math.hypot(at.x - at.lensX, at.y - at.lensY) < 0.1;
      frame = settled ? 0 : requestAnimationFrame(tick);
    };
    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    loadPollen().then(made => {
      if (signal.aborted) return;
      pictures = made;
      root.classList.add('has-pollen');      // only now is it safe to hide the real cursor
      wake();
    }).catch((error: unknown) => console.warn('Custom cursor unavailable, keeping the normal one', error));

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const dx = e.clientX - at.x;
      const dy = e.clientY - at.y;
      const far = Math.hypot(dx, dy);
      if (!seen) { seen = true; at.lensX = e.clientX; at.lensY = e.clientY; root.classList.add('pollen-in'); }
      else if (far > 0.5 && !still) {
        at.toward = Math.atan2(dy, dx);
        at.turn += far / (Math.PI * BALL);
      }
      at.x = e.clientX;
      at.y = e.clientY;
      const under = e.target instanceof Element ? e.target : null;
      root.classList.toggle('pollen-native', Boolean(under?.closest(NATIVE)));
      root.classList.toggle('pollen-on', Boolean(under?.closest(TARGETS)));
      wake();
    };
    window.addEventListener('pointermove', onMove, { signal, passive: true });
    window.addEventListener('pointerdown', () => root.classList.add('pollen-down'), { signal, passive: true });
    for (const type of ['pointerup', 'pointercancel', 'blur']) {
      window.addEventListener(type, () => root.classList.remove('pollen-down'), { signal });
    }
    root.addEventListener('pointerleave', () => { seen = false; root.classList.remove('pollen-in'); }, { signal });

    return () => {
      stop.abort();
      cancelAnimationFrame(frame);
      root.classList.remove('has-pollen', 'pollen-in', 'pollen-on', 'pollen-down', 'pollen-native');
    };
  }, [on]);

  if (!on) return null;
  return (
    <div className="pollen" aria-hidden="true">
      <div className="pollen__ring" ref={ring}>
        <Glass className="pollen__lens" radius={99} bezel={15} bend={13} frost={0} />
      </div>
      <canvas className="pollen__ball" ref={ball} width={BALL * 2} height={BALL * 2} />
    </div>
  );
}
