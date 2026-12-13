/* One pollen out of KG's shooter: up in an arc, one bounce off the bottom of the
   window, and gone. It also grows on the way, as if it were flying towards you. */
import { drawPollen, loadPollen } from './pollen';

const PIXELS = 64;                 // the ball is drawn once at this size and scaled
const START_SIZE = 13;             // a pollen at the scale of the parked robot
const END_SIZE = 34;
const GROW_SECONDS = 0.8;
const GRAVITY = 1900;              // px per second squared
const RISE = 0.5;                  // of the window's height
const TOP_GAP = 90;                // stays below the top bar
const DRIFT = [110, 260] as const; // sideways speed, px per second
const BOUNCE = 0.45;
const FADE_SECONDS = 0.35;
const STILL_MS = 900;
const MOST_IN_AIR = 12;

let inAir = 0;

function makeBall(): HTMLCanvasElement {
  const ball = document.createElement('canvas');
  ball.width = PIXELS;
  ball.height = PIXELS;
  ball.setAttribute('aria-hidden', 'true');
  Object.assign(ball.style, {
    position: 'fixed', left: '0', top: '0', zIndex: '55', pointerEvents: 'none',
    width: `${PIXELS}px`, height: `${PIXELS}px`, margin: `${-PIXELS / 2}px 0 0 ${-PIXELS / 2}px`,
  });
  return ball;
}

const place = (ball: HTMLElement, x: number, y: number, size: number) => {
  ball.style.transform = `translate(${x}px, ${y}px) scale(${size / PIXELS})`;
};

export async function shootPollen(x: number, y: number, signal: AbortSignal): Promise<void> {
  if (inAir >= MOST_IN_AIR) return;
  const pictures = await loadPollen();
  if (signal.aborted) return;
  const ball = makeBall();
  const ctx = ball.getContext('2d');
  if (!ctx) return;
  inAir += 1;
  document.body.append(ball);

  let frame = 0;
  const finish = () => {
    if (!ball.isConnected) return;
    cancelAnimationFrame(frame);
    ball.remove();
    inAir -= 1;
  };
  signal.addEventListener('abort', finish, { once: true });

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    drawPollen(ctx, pictures, 0, 0);
    place(ball, x, y - END_SIZE, END_SIZE);
    window.setTimeout(finish, STILL_MS);
    return;
  }

  const speed = DRIFT[0] + Math.random() * (DRIFT[1] - DRIFT[0]);
  const at = {
    x, y, turn: Math.random(), age: 0, landed: 0,
    vx: x < window.innerWidth * 0.7 ? speed : -speed,
    vy: -Math.sqrt(2 * GRAVITY * Math.max(60, Math.min(window.innerHeight * RISE, y - TOP_GAP))),
  };
  let last = performance.now();
  const step = (now: number) => {
    const seconds = Math.min(0.04, Math.max(0, now - last) / 1000);
    last = now;
    at.age += seconds;
    at.vy += GRAVITY * seconds;
    at.x += at.vx * seconds;
    at.y += at.vy * seconds;
    const size = START_SIZE + (END_SIZE - START_SIZE) * Math.min(1, at.age / GROW_SECONDS);
    const floor = window.innerHeight - size / 2;
    if (at.y > floor && at.vy > 0) {
      at.y = floor;
      at.vy *= -BOUNCE;
      at.landed ||= at.age;
    }
    at.turn += (Math.hypot(at.vx, at.vy) * seconds) / (Math.PI * size * 3);
    const fade = at.landed ? Math.max(0, 1 - (at.age - at.landed) / FADE_SECONDS) : 1;
    if (fade === 0) { finish(); return; }
    ball.style.opacity = String(fade);
    drawPollen(ctx, pictures, at.turn, Math.atan2(at.vy, at.vx));
    place(ball, at.x, at.y, size);
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}
