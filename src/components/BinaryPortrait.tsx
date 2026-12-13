import { useEffect, useRef } from 'react';

const WIDTH = 480;
const HEIGHT = 640;
const COLS = 26;
const ROWS = 24;
const FONT = '"IBM Plex Mono", ui-monospace, Menlo, monospace';
const GROUND = '#05070b';
const FIELD = '#8592aa';
const FIELD_ALPHA = 0.2;
const SEEDS = 233280;
const INSIDE = 90;                 // how covered (0-255) a cell must be to count as part of the letter

/** Which cells of the grid a letter covers. */
function letterCells(letter: string): (col: number, row: number) => boolean {
  const mask = document.createElement('canvas');
  mask.width = COLS;
  mask.height = ROWS;
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  if (!ctx) return () => false;
  // the grid's cells are taller than they are wide, so the letter is squashed to match
  const squash = (HEIGHT / ROWS) / (WIDTH / COLS);
  ctx.setTransform(1, 0, 0, 1 / squash, COLS / 2, ROWS / 2);
  ctx.font = '800 22px Archivo, sans-serif';
  ctx.textAlign = 'center';
  const box = ctx.measureText(letter);
  ctx.fillText(letter, 0, (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
  const { data } = ctx.getImageData(0, 0, COLS, ROWS);
  return (col, row) => data[(row * COLS + col) * 4 + 3] > INSIDE;
}

function draw(ctx: CanvasRenderingContext2D, name: string, tint: string) {
  const covered = letterCells(name.charAt(0).toUpperCase());
  const cellW = WIDTH / COLS;
  const cellH = HEIGHT / ROWS;
  let seed = [...name].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7) % SEEDS;
  ctx.fillStyle = GROUND;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.font = `700 ${Math.round(cellH * 0.98)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      seed = (seed * 9301 + 49297) % SEEDS;       // the same person always gets the same digits
      const lit = covered(col, row);
      ctx.globalAlpha = lit ? 1 : FIELD_ALPHA;
      ctx.fillStyle = lit ? tint : FIELD;
      ctx.fillText(seed > SEEDS / 2 ? '1' : '0', cellW * (col + 0.5), cellH * (row + 0.54), cellW);
    }
  }
  ctx.globalAlpha = 1;
}

/* Stands in for a missing photo: the person's initial, drawn in 1s and 0s like
   KG on the loading screen. */
export default function BinaryPortrait({ name, tint }: { name: string; tint: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    let current = true;
    const paint = () => { if (current) draw(ctx, name, tint); };
    Promise.all([document.fonts.load('700 24px "IBM Plex Mono"'), document.fonts.load('800 22px Archivo')])
      .catch((error: unknown) => console.warn('Drawing the initial in a fallback font', error))
      .finally(paint);
    return () => { current = false; };
  }, [name, tint]);

  return <canvas className="binary-portrait" ref={ref} width={WIDTH} height={HEIGHT} role="img" aria-label={`${name}, no photo yet`} />;
}
