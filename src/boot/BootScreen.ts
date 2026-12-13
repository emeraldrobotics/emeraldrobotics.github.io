/* Draws KG's routine on the wall of digits, then clears the wall and drives KG
   to its place on the page.

   Everything on stage is painted into one tiny picture, a pixel per digit, and
   shown through the digits. Painting at fractions of a pixel is what lets things
   glide across the wall instead of hopping from digit to digit. */
import baked from './baked.json';
import { BACKGROUND, DigitField, createLayer, type Layer } from './DigitField';
import {
  FRAMES, SHOTS, clamp, easeInOut, floorPollen, flyingPollen, hiveAt, hiveTilt, loadingCircle,
  mix, poseAt, type Pollen, type Stage,
} from './performance';

const ROBOT_SHEET = '/assets/boot/kg-run.webp';
const PROPS_SHEET = '/assets/boot/props.webp';
const RUSH_SPEED = 4;
const MAX_STEP = 0.05;           // seconds of motion one frame may advance
const EXIT_SECONDS = 1.35;
const STILL_MS = 600;            // how long the motionless version stays up
const MAX_DPR = 2;
const MIN_CELL_WIDTH = 5;        // CSS pixels; below this a digit stops reading as one
const ROBOT_MAX_WIDTH = 0.88;    // shares of the viewport
const ROBOT_MAX_HEIGHT = 0.64;
const UNDERLAY = 0.3;            // colour between the digits, for solidity
const HIVE_DIMMING = 0.12;       // the hive stays quieter than the pollen and KG
const TRACK_ALPHA = 0.16;        // the part of the loading circle still to fill
const ARC_ALPHA = 0.75;
const HIVE_TIP = (54 * Math.PI) / 180;   // HIVE_TIP_DEGREES in the bake
const SPRITE_MARGIN = 1.03;      // the pollen picture is this much wider than the pollen
const CLEAR_SOFTNESS = 0.16;     // how gradually each digit lets go
const CLEAR_SCATTER = 0.2;       // how ragged the clearing edge is
const CLEAR_BY = 0.8;            // share of the exit in which the wall is gone

function fit(canvas: HTMLCanvasElement) {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const width = Math.round(canvas.clientWidth * dpr);
  const height = Math.round(canvas.clientHeight * dpr);
  const { cols, rows, cellAspect } = FRAMES;
  const robotCell = Math.min(
    (width * ROBOT_MAX_WIDTH) / cols,
    (height * ROBOT_MAX_HEIGHT) / (rows * cellAspect),
  );
  // Whole device pixels, so colours land exactly on the digits.
  const cellW = Math.max(1, Math.floor(Math.max(robotCell, MIN_CELL_WIDTH * dpr)));
  const cellH = Math.round(cellW * cellAspect);
  // One baked pixel per digit wherever it fits; small screens use fewer digits.
  const robotW = Math.min(cols * cellW, robotCell * cols);
  const stage: Stage = { width, height, robotW, robotH: (robotW * rows * cellH) / (cols * cellW) };
  return { dpr, width, height, cellW, cellH, stage };
}

async function loadImage(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

/** Darkens the hive's half of the sheet but not the pollen's. */
function dimHive(props: HTMLImageElement) {
  const { canvas, ctx } = createLayer(props.naturalWidth, props.naturalHeight);
  ctx.drawImage(props, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = HIVE_DIMMING;
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, canvas.width, baked.pollen.top);
  return canvas;
}

export class BootScreen {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly still: boolean;
  private layout!: ReturnType<typeof fit>;
  private field!: DigitField;
  private scene!: Layer;         // everything on stage, one pixel per digit
  private robot!: Layer;         // scratch: the robot on its own, for the exit
  private robotDigits!: Layer;   // scratch: the same, one pixel per digit
  private sheet?: HTMLImageElement;
  private props?: HTMLCanvasElement;
  private loaded = 0;
  private frame = 0;             // position in the routine; waits for loading
  private clock = 0;             // never waits, so pollen in the air keeps flying
  private launches: number[] = [];   // clock time of each shot so far
  private speed = 1;
  private exit = 0;              // 0 to 1 once KG is leaving
  private dock: HTMLElement | null = null;
  private clearing?: { mask: Layer; pixels: ImageData; order: Float32Array };
  private onPerformed?: () => void;
  private onParked?: () => void;
  private lastTick = performance.now();
  private raf = 0;

  constructor(canvas: HTMLCanvasElement, options: { still: boolean }) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is unavailable');
    this.canvas = canvas;
    this.ctx = ctx;
    this.still = options.still;
    this.resize();
    window.addEventListener('resize', this.resize);
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Resolves once the robot can perform. Rejects if a picture fails. */
  async loadRobot(): Promise<void> {
    const [sheet, props] = await Promise.all([loadImage(ROBOT_SHEET), loadImage(PROPS_SHEET)]);
    this.props = dimHive(props);
    this.sheet = sheet;
  }

  /** How much of the site has loaded, 0 to 1. KG shoots one pollen per share. */
  setLoaded(value: number) {
    this.loaded = value;
  }

  /** Resolves when the routine is over, which takes everything being loaded. */
  performed(): Promise<void> {
    if (!this.sheet) return Promise.resolve();
    if (this.still) return new Promise(resolve => window.setTimeout(resolve, STILL_MS));
    return new Promise(resolve => { this.onPerformed = resolve; });
  }

  /** Plays the rest of the routine quickly, so leaving early never cuts. */
  rush() {
    this.speed = RUSH_SPEED;
  }

  /** Clears the wall and parks KG on `dock`, or drives it off if there is none. */
  leave(dock: HTMLElement | null): Promise<void> {
    if (this.still || !this.sheet) return Promise.resolve();
    this.dock = dock;
    this.clearing = this.planClearing();
    return new Promise(resolve => { this.onParked = resolve; });
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    this.onPerformed?.();
    this.onParked?.();
  }

  private resize = () => {
    this.layout = fit(this.canvas);
    const { width, height, cellW, cellH, stage } = this.layout;
    this.canvas.width = width;
    this.canvas.height = height;
    this.field = new DigitField(width, height, cellW, cellH);
    this.scene = createLayer(this.field.cols, this.field.rows);
    const cols = Math.min(FRAMES.cols, Math.round(stage.robotW / cellW));
    const rows = Math.min(FRAMES.rows, Math.round(stage.robotH / cellH));
    this.robotDigits = createLayer(cols, rows);
    this.robot = createLayer(cols * cellW, rows * cellH);
    if (this.clearing) this.clearing = this.planClearing();
    this.draw();
  };

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    // A stalled frame pauses KG for a moment rather than making it jump.
    const seconds = Math.min(MAX_STEP, Math.max(0, now - this.lastTick) / 1000);
    this.lastTick = now;
    if (!this.still) this.field.flip(seconds);
    if (this.sheet) this.advance(seconds * FRAMES.fps * this.speed);
    if (this.clearing) this.exit = clamp(this.exit + seconds / EXIT_SECONDS);
    this.draw();
  };

  /** Moves time on. KG holds its fire until the next share of the site is in. */
  private advance(frames: number) {
    this.clock += frames;
    let next = this.frame + frames;
    for (let i = this.launches.length; i < SHOTS.length && next >= SHOTS[i]; i++) {
      if (this.loaded < (i + 1) / SHOTS.length) {
        next = SHOTS[i] - 0.001;
        break;
      }
      this.launches.push(this.clock - (next - SHOTS[i]));
    }
    this.frame = Math.min(FRAMES.finish, next);
    if (this.frame >= FRAMES.finish) {
      this.onPerformed?.();
      this.onPerformed = undefined;
    }
  }

  private draw() {
    const { ctx, field } = this;
    if (this.clearing) {
      this.drawExit(this.exit);
      return;
    }
    field.drawBackground(ctx);
    if (this.sheet) this.drawScene(true);
    field.drawLabel(ctx, 'LOADING');
  }

  /** Paints the stage back to front, then shows it through the digits. */
  private drawScene(withRobot: boolean) {
    const { field, layout, clock, launches, frame } = this;
    const { ctx, canvas } = this.scene;
    const { stage, cellW, cellH } = layout;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(1 / cellW, 0, 0, 1 / cellH, 0, 0);    // paint in screen pixels
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (!this.still) {
      const flights = flyingPollen(clock, launches, stage);
      const paint = (pollen: Pollen) => this.paintPollen(ctx, pollen);
      this.paintHive(ctx);
      this.paintCircle(ctx);
      flights.filter(flight => flight.inHood).forEach(paint);
      if (withRobot) this.paintRobot(ctx, frame);
      floorPollen(frame, stage).forEach(paint);
      flights.filter(flight => !flight.inHood).forEach(paint);
    } else if (withRobot) {
      this.paintRobot(ctx, FRAMES.finish);
    }
    field.drawThrough(this.ctx, canvas, { col: 0, row: 0, cols: field.cols, rows: field.rows }, 1, UNDERLAY);
  }

  /** KG at any moment, easing between the two nearest baked frames. */
  private paintFrame(ctx: CanvasRenderingContext2D, frame: number, x: number, y: number, w: number, h: number) {
    const { cols, rows } = FRAMES;
    const first = Math.floor(frame);
    const paint = (at: number, alpha: number) => {
      const picture = baked.index[Math.min(at, FRAMES.end)];
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        this.sheet!, (picture % baked.sheetCols) * cols, Math.floor(picture / baked.sheetCols) * rows,
        cols, rows, x, y, w, h,
      );
    };
    paint(first, 1);
    if (frame > first) paint(first + 1, frame - first);
    ctx.globalAlpha = 1;
  }

  private paintRobot(ctx: CanvasRenderingContext2D, frame: number) {
    const { stage, cellW, cellH } = this.layout;
    const pose = poseAt(frame, stage);
    const before = poseAt(frame - 0.5, stage);
    const after = poseAt(frame + 0.5, stage);
    const w = stage.robotW * pose.scale;
    const h = stage.robotH * pose.scale;
    // Moving, it glides between digits; at rest it settles exactly onto them, sharp.
    const moving = clamp(Math.hypot(after.x - before.x, after.y - before.y) / cellW);
    const settle = (edge: number, cell: number) => mix(Math.round(edge / cell) * cell, edge, moving);
    this.paintFrame(ctx, frame, settle(pose.x - w / 2, cellW), settle(pose.y - h / 2, cellH), w, h);
  }

  private paintPollen(ctx: CanvasRenderingContext2D, { x, y, radius, turn }: Pollen) {
    const { size, turns, top } = baked.pollen;
    const r = radius * SPRITE_MARGIN;
    const picture = Math.floor(turn * turns) % turns;
    ctx.drawImage(this.props!, picture * size, top, size, size, x - r, y - r, r * 2, r * 2);
  }

  private paintHive(ctx: CanvasRenderingContext2D) {
    const { width, height, cols, mouths } = baked.hive;
    const hive = hiveAt(this.layout.stage);
    const tilt = hiveTilt(this.clock, this.launches) * (mouths.length - 1);
    const picture = Math.round(tilt);
    ctx.save();
    ctx.translate(hive.x, hive.y);
    // Turning the nearest picture the last few degrees hides the steps between them.
    ctx.rotate(((picture - tilt) * HIVE_TIP) / (mouths.length - 1));
    ctx.drawImage(
      this.props!, (picture % cols) * width, Math.floor(picture / cols) * height, width, height,
      -hive.width / 2, -hive.height / 2, hive.width, hive.height,
    );
    ctx.restore();
  }

  private paintCircle(ctx: CanvasRenderingContext2D) {
    const { x, y, radius, start, closed, beads } = loadingCircle(this.clock, this.launches, this.layout.stage);
    const arc = (length: number, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, radius, start, start + length);
      ctx.stroke();
    };
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = radius * 0.08;
    arc(Math.PI * 2, TRACK_ALPHA);
    if (closed > 0) arc(Math.min(closed, Math.PI * 2), ARC_ALPHA);
    ctx.globalAlpha = 1;
    beads.forEach(bead => this.paintPollen(ctx, bead));
  }

  /** Decides when each digit lets go: outward from the robot, a little ragged. */
  private planClearing() {
    const { field, layout } = this;
    const origin = poseAt(FRAMES.finish, layout.stage);
    const order = new Float32Array(field.cols * field.rows);
    const furthest = Math.hypot(
      Math.max(origin.x, layout.width - origin.x), Math.max(origin.y, layout.height - origin.y),
    );
    for (let i = 0; i < order.length; i++) {
      const x = ((i % field.cols) + 0.5) * layout.cellW;
      const y = (Math.floor(i / field.cols) + 0.5) * layout.cellH;
      const distance = Math.hypot(x - origin.x, y - origin.y) / furthest;
      order[i] = distance * (1 - CLEAR_SCATTER) + Math.random() * CLEAR_SCATTER;
    }
    const mask = createLayer(field.cols, field.rows);
    return { mask, order, pixels: mask.ctx.createImageData(field.cols, field.rows) };
  }

  private drawExit(t: number) {
    const { ctx, field, layout } = this;
    const { mask, order, pixels } = this.clearing!;
    ctx.clearRect(0, 0, layout.width, layout.height);
    if (t < CLEAR_BY) {
      const front = easeInOut(t / CLEAR_BY) * (1 + CLEAR_SOFTNESS);
      for (let i = 0; i < order.length; i++) {
        pixels.data[i * 4 + 3] = clamp((front - order[i]) / CLEAR_SOFTNESS) * 255;
      }
      mask.ctx.putImageData(pixels, 0, 0);
      field.drawBackground(ctx);
      this.drawScene(false);                  // the hive and its circle go with the wall
      ctx.globalCompositeOperation = 'destination-out';
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mask.canvas, 0, 0, field.cols * layout.cellW, field.rows * layout.cellH);
      ctx.globalCompositeOperation = 'source-over';
    }
    this.drawDeparture(t);
    if (t >= 1) {
      this.onParked?.();
      this.onParked = undefined;
    }
  }

  /** KG on its own, shrinking from the stage to its parking spot. Its digits
      shrink with it until they close up into a solid robot. */
  private drawDeparture(t: number) {
    const { ctx, layout, robot, robotDigits, field } = this;
    const { stage, dpr, cellW, cellH } = layout;
    const frame = mix(FRAMES.finish, FRAMES.end, t);
    const { width, height } = robot.canvas;
    const { width: cols, height: rows } = robotDigits.canvas;
    const body = repaint(robotDigits, () => this.paintFrame(robotDigits.ctx, frame, 0, 0, cols, rows));
    const start = poseAt(FRAMES.finish, stage);
    const at = {
      col: Math.max(0, Math.round((start.x - width / 2) / cellW)),
      row: Math.max(0, Math.round((start.y - height / 2) / cellH)),
      cols, rows,
    };
    const r = robot.ctx;
    r.clearRect(0, 0, width, height);
    r.imageSmoothingEnabled = true;
    this.paintFrame(r, frame, 0, 0, width, height);
    r.globalCompositeOperation = 'source-atop';
    r.globalAlpha = 1 - mix(UNDERLAY, 1, clamp(t * 1.4));
    r.fillStyle = BACKGROUND;
    r.fillRect(0, 0, width, height);          // dark between the digits, and never see-through
    r.globalAlpha = 1;
    r.globalCompositeOperation = 'source-over';
    r.save();
    r.translate(-at.col * cellW, -at.row * cellH);
    field.drawThrough(r, body, at, clamp(1.6 - t * 1.6), 0);
    r.restore();

    const box = this.dock?.getBoundingClientRect();
    const end = box
      ? { x: (box.left + box.width / 2) * dpr, y: (box.top + box.height / 2) * dpr, width: box.width * dpr }
      : { x: -stage.robotW, y: start.y + stage.robotH * 0.3, width: stage.robotW };
    // Sideways leads and the drop follows, so it drives a curve and not a ruler line.
    const across = easeInOut(clamp(t * 1.12));
    const down = easeInOut(clamp(t * 1.12 - 0.12));
    const drawn = mix(stage.robotW, end.width, down);
    const tall = (drawn * stage.robotH) / stage.robotW;
    const x = mix(start.x, end.x, across);
    const y = mix(start.y, end.y, down);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(robot.canvas, x - drawn / 2, y - tall / 2, drawn, tall);
  }
}

/** Repaints a scratch layer from empty and hands back its picture. */
function repaint({ ctx, canvas }: Layer, paint: () => void) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  paint();
  return canvas;
}
