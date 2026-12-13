/* KG's routine: where it is, what it picks up and what it scores, frame by
   frame. Pure functions of time; the drawing is in BootScreen.ts. */
import baked from './baked.json';
import show from './choreography.json';

export type Point = { x: number; y: number };
export type Pose = Point & { scale: number; heading: number };
export type Stage = { width: number; height: number; robotW: number; robotH: number };
export type Pollen = Point & { radius: number; turn: number };
/** A pollen in the air. `inHood` is while KG's shooter still hides it. */
export type Flight = Pollen & { inHood: boolean };

type Key = Pose & { f: number; ease?: string };
type CadPoint = readonly [x: number, y: number, z: number];

const keys: Key[] = show.keys;
const { pollen } = show;
const { rig, hive: hiveSheet } = baked;

const DEGREES = Math.PI / 180;
const STAGE_CENTRE = 0.48;         // the robot's resting height on screen
const PORTRAIT_DROP = 0.1;         // tall screens put the hive above KG, not beside it
const ARC = 0.2;                   // height of a shot's arc, as a share of the screen
const HOOD_SHARE = 0.12;           // of the flight: still inside the shooter
const POLLEN_IN_HIVE = 0.11;       // radius on arrival, as a share of the circle's
const BEAD = 0.15;                 // the same, once it is part of the circle
const HIVE_FRAMES = 6;             // a scored pollen rests in the hive this long
const SETTLE_FRAMES = 18;          // then rolls out to its place in the circle
const TIP_FRAMES = 24;
const NUDGE = 0.05;                // how far each pollen but the last tips the hive
const CIRCLE_SPIN = 0.022;         // radians a frame

export const FRAMES = show;
export const SHOTS = pollen.shots;
export const SCORED_AT = pollen.flightFrames;

export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export const easeInOut = (t: number) => t * t * (3 - 2 * t);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const isPortrait = (stage: Stage) => stage.height > stage.width;

function keyValue(name: keyof Pose, frame: number): number {
  const next = keys.findIndex(key => frame <= key.f);
  if (next === 0) return keys[0][name];
  if (next === -1) return keys[keys.length - 1][name];
  const a = keys[next - 1];
  const b = keys[next];
  const t = (frame - a.f) / (b.f - a.f);
  // same two curves as key_value() in scripts/bake-robot.py
  return mix(a[name], b[name], b.ease === 'out' ? 1 - (1 - t) ** 2 : easeInOut(t));
}

/** Centre of the robot in pixels. x of -1 and 1 sit just off either edge. */
export function poseAt(frame: number, stage: Stage): Pose {
  const aside = keyValue('x', frame);
  const portrait = isPortrait(stage);
  const x = portrait ? aside * Math.abs(aside) : aside;   // no room to stand aside
  return {
    x: stage.width / 2 + (x * (stage.width + stage.robotW)) / 2,
    y: stage.height * (STAGE_CENTRE + keyValue('y', frame) + (portrait ? PORTRAIT_DROP : 0)),
    scale: keyValue('scale', frame),
    heading: keyValue('heading', frame) * DEGREES,
  };
}

/** Where a point of the CAD lands on screen, through the same camera as the bake. */
function onScreen([px, py, pz]: CadPoint, frame: number, stage: Stage): Point {
  const pose = poseAt(frame, stage);
  const turn = pose.heading + Math.PI / 2;
  const x = px - rig.centre[0];
  const y = py - rig.centre[1];
  const right = x * Math.cos(turn) - y * Math.sin(turn);
  const away = x * Math.sin(turn) + y * Math.cos(turn);
  const tilt = rig.elevation * DEGREES;
  const up = away * Math.sin(tilt) + (pz - rig.centre[2]) * Math.cos(tilt) - rig.lift;
  const pixels = (stage.robotW * pose.scale) / rig.width;
  return { x: pose.x + right * pixels, y: pose.y - up * pixels };
}

const radiusOnKg = (frame: number, stage: Stage) =>
  (pollen.radius * stage.robotW * keyValue('scale', frame)) / rig.width;

/** Pollen lying on the floor until KG's rollers touch it. From then on it is in
    the baked frames, going up the ramp. */
export function floorPollen(frame: number, stage: Stage): Pollen[] {
  return pollen.intakes.flatMap((at, i) => {
    if (frame >= at) return [];
    const [y, z] = pollen.path[0];
    return [{ ...onScreen([pollen.lanes[i], y, z], at, stage), radius: radiusOnKg(at, stage), turn: 0 }];
  });
}

/** The loading circle, and the hive in the middle of it. */
export function hiveAt(stage: Stage) {
  const portrait = isPortrait(stage);
  const radius = portrait
    ? Math.min(stage.width * 0.33, stage.height * 0.16)
    : Math.min(stage.width * 0.165, stage.height * 0.3);
  const width = radius * 2.08;
  return {
    x: stage.width * (portrait ? 0.56 : 0.79),
    y: stage.height * (portrait ? 0.21 : 0.37),
    radius, width, height: (width * hiveSheet.height) / hiveSheet.width,
  };
}

/** How far the seesaw has tipped, 0 to 1. Every pollen nudges it; the last tips it. */
export function hiveTilt(clock: number, launches: number[]): number {
  return launches.reduce((tilt, launch, i) => {
    const share = i === SHOTS.length - 1 ? 1 - NUDGE * (SHOTS.length - 1) : NUDGE;
    return tilt + share * easeInOut(clamp((clock - launch - SCORED_AT) / TIP_FRAMES));
  }, 0);
}

function hiveMouth(tilt: number, stage: Stage): Point {
  const { mouths } = hiveSheet;
  const hive = hiveAt(stage);
  const along = tilt * (mouths.length - 1);
  const i = Math.min(mouths.length - 2, Math.floor(along));
  return {
    x: hive.x + mix(mouths[i][0], mouths[i + 1][0], along - i) * hive.width,
    y: hive.y + mix(mouths[i][1], mouths[i + 1][1], along - i) * hive.height,
  };
}

/** Pollen in the air between KG's shooter and the hive. */
export function flyingPollen(clock: number, launches: number[], stage: Stage): Flight[] {
  const tilt = hiveTilt(clock, launches);
  return launches.flatMap((launch, i) => {
    const t = (clock - launch) / SCORED_AT;
    if (t < 0 || t >= 1) return [];
    const [x, y, z] = pollen.muzzle;
    const from = onScreen([x, y, z], SHOTS[i], stage);
    const to = hiveMouth(tilt, stage);
    return [{
      x: mix(from.x, to.x, t),
      y: mix(from.y, to.y, t) - 4 * ARC * stage.height * t * (1 - t) * (isPortrait(stage) ? 0.5 : 1),
      radius: mix(radiusOnKg(SHOTS[i], stage), hiveAt(stage).radius * POLLEN_IN_HIVE, t),
      turn: t * 1.5,
      inHood: t < HOOD_SHARE,
    }];
  });
}

/** The loading circle: its scored pollen, and how much of the ring they close. */
export function loadingCircle(clock: number, launches: number[], stage: Stage) {
  const hive = hiveAt(stage);
  const start = clock * CIRCLE_SPIN - Math.PI / 2;
  const step = (Math.PI * 2) / SHOTS.length;
  const mouth = hiveMouth(hiveTilt(clock, launches), stage);
  const settled = launches.map(launch => (clock - launch - SCORED_AT - HIVE_FRAMES) / SETTLE_FRAMES);
  const beads: Pollen[] = settled.flatMap((s, i) => {
    if (s <= -HIVE_FRAMES / SETTLE_FRAMES) return [];
    const t = easeInOut(clamp(s));
    const angle = start + step * i;
    return [{
      x: mix(mouth.x, hive.x + Math.cos(angle) * hive.radius, t),
      y: mix(mouth.y, hive.y + Math.sin(angle) * hive.radius, t),
      radius: hive.radius * mix(POLLEN_IN_HIVE, BEAD, t),
      turn: t + clock * 0.012,
    }];
  });
  const closed = settled.reduce((sum, s) => sum + easeInOut(clamp(s)), 0) * step;
  return { x: hive.x, y: hive.y, radius: hive.radius, start, closed, beads };
}
