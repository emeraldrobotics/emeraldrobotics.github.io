/* The real BIOBUZZ game piece, as twelve pictures of one full roll. They come from
   the loading screen's sheet, where they are grey; here they get their yellow. */
import baked from '@/boot/baked.json';

const SHEET = '/assets/boot/props.webp';
const YELLOW = '#ffcf2e';
export const POLLEN_TURNS = baked.pollen.turns;
export const POLLEN_SIZE = baked.pollen.size;

let sheet: Promise<HTMLCanvasElement> | undefined;

export function loadPollen(): Promise<HTMLCanvasElement> {
  sheet ??= (async () => {
    const image = new Image();
    image.src = SHEET;
    await image.decode();
    const { size, turns, top } = baked.pollen;
    const canvas = document.createElement('canvas');
    canvas.width = size * turns;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is unavailable');
    const stamp = () => ctx.drawImage(image, 0, top, size * turns, size, 0, 0, size * turns, size);
    stamp();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = YELLOW;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'destination-in';
    stamp();
    return canvas;
  })();
  return sheet;
}

/** Draws the ball rolled by `turn` (1 = once round) towards `heading` (radians). */
export function drawPollen(
  ctx: CanvasRenderingContext2D, pictures: HTMLCanvasElement, turn: number, heading: number,
) {
  const side = ctx.canvas.width;
  const picture = ((Math.floor(turn * POLLEN_TURNS) % POLLEN_TURNS) + POLLEN_TURNS) % POLLEN_TURNS;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, side, side);
  ctx.translate(side / 2, side / 2);
  ctx.rotate(heading - Math.PI / 2);
  ctx.drawImage(pictures, picture * POLLEN_SIZE, 0, POLLEN_SIZE, POLLEN_SIZE, -side / 2, -side / 2, side, side);
}
