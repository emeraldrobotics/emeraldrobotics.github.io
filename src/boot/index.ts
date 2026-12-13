import { BootScreen } from './BootScreen';
import './boot.css';

const MAX_MS = 5000;           // a slow photo or font never holds the site hostage
const CALM_FRAMES = 8;         // this many quick frames in a row: the page has finished building
const CALM_FRAME_MS = 34;
const MAX_CALM_MS = 1500;
const HERO_PHOTO = '/assets/hi/team.jpg';

const wait = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));

const nextFrame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));

/** Building the page briefly blocks the browser. Waiting it out here, while KG
    is standing still, is what keeps the drive onto the page smooth. */
async function untilCalm() {
  const giveUp = performance.now() + MAX_CALM_MS;
  let last = await nextFrame();
  for (let calm = 0; calm < CALM_FRAMES && last < giveUp;) {
    const now = await nextFrame();
    calm = now - last < CALM_FRAME_MS ? calm + 1 : 0;
    last = now;
  }
}

/** A click, tap or key press hurries things along. */
function skipRequested(signal: AbortSignal) {
  return new Promise<void>(resolve => {
    for (const type of ['pointerdown', 'keydown']) {
      window.addEventListener(type, () => resolve(), { signal, once: true });
    }
  });
}

function loadHeroPhoto(): Promise<void> {
  const image = new Image();
  image.crossOrigin = 'anonymous';   // same mode as RippleDistortion, so it reuses this download
  image.src = HERO_PHOTO;
  return image.decode();
}

/** Counts settled tasks. A failed asset still counts: the page copes without it. */
function trackProgress(tasks: Promise<unknown>[], onChange: (share: number) => void) {
  let settled = 0;
  return Promise.all(tasks.map(task =>
    task
      .catch((error: unknown) => console.warn('Loading screen: an asset failed to load', error))
      .finally(() => {
        settled += 1;
        onChange(settled / tasks.length);
      }),
  ));
}

/** KG's parking spot, if this page has one and it is on screen. */
function findDock(): HTMLElement | null {
  const dock = document.querySelector<HTMLElement>('[data-kg-dock]');
  const box = dock?.getBoundingClientRect();
  return box && box.width > 0 && box.bottom <= window.innerHeight ? dock : null;
}

/** Runs the loading screen, mounts the app underneath, then hands over to it. */
export async function boot(loadApp: () => Promise<{ mount: () => void }>) {
  const app = loadApp();
  const root = document.getElementById('boot');
  const canvas = root?.querySelector('canvas');
  const status = root?.querySelector<HTMLElement>('.boot__status');
  if (!root || !canvas || !status) {
    (await app).mount();
    return;
  }

  let screen: BootScreen | undefined;
  let mounted = false;
  const listeners = new AbortController();
  try {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stage = new BootScreen(canvas, { still });
    screen = stage;
    const setLoaded = (share: number) => {
      stage.setLoaded(share);
      status.setAttribute('aria-valuenow', String(Math.round(share * 100)));
    };
    const everything = trackProgress(
      [app, stage.loadRobot(), document.fonts.ready, loadHeroPhoto()], setLoaded,
    );
    const skipped = skipRequested(listeners.signal).then(() => stage.rush());
    await Promise.race([everything, skipped, wait(MAX_MS)]);
    const { mount } = await app;
    setLoaded(1);
    await stage.performed();
    document.documentElement.classList.add('kg-arriving');
    mount();
    mounted = true;
    await untilCalm();
    root.classList.add('boot--leaving');
    await stage.leave(findDock());
  } catch (error) {
    console.error('Loading screen failed', error);
    if (!mounted) (await app).mount();
  } finally {
    listeners.abort();
    document.documentElement.classList.remove('kg-arriving');
    screen?.destroy();
    root.remove();
  }
}
