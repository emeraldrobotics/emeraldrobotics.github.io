/* The wall of binary digits, and the trick that makes it cheap.

   Colouring every digit with its own fillText would be ~15,000 calls a frame.
   Instead the digits are one white stencil that rarely changes, and whatever is
   on stage is a tiny picture (one pixel per digit) scaled up and cut out
   through it. */

export const BACKGROUND = '#07080b';
const FONT = 'Menlo, ui-monospace, Consolas, monospace';
const FIELD_ALPHA = 0.17;
const LABEL_COLOUR = '#f2f4f7';
const LABEL_SIZE = 2;               // label characters are this many digits across
const FLIPS_PER_SECOND = 0.18;      // share of all digits

export type Layer = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };

export function createLayer(width: number, height: number): Layer {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  return { canvas, ctx };
}

/** A rectangle measured in digits, not pixels. */
export type Cells = { col: number; row: number; cols: number; rows: number };

export class DigitField {
  readonly cols: number;
  readonly rows: number;
  readonly cellW: number;
  readonly cellH: number;
  private readonly glyphs: Layer;     // "0" and "1", side by side
  private readonly stencil: Layer;    // every digit on screen, in white
  private readonly cut: Layer;        // scratch: a picture cut through the stencil

  constructor(width: number, height: number, cellW: number, cellH: number) {
    this.cellW = cellW;
    this.cellH = cellH;
    this.cols = Math.ceil(width / cellW);
    this.rows = Math.ceil(height / cellH);
    this.glyphs = createLayer(cellW * 2, cellH);
    const g = this.glyphs.ctx;
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(cellH * 0.98)}px ${FONT}`;
    ['0', '1'].forEach((digit, i) => g.fillText(digit, cellW * (i + 0.5), cellH * 0.54, cellW));

    this.stencil = createLayer(this.cols * cellW, this.rows * cellH);
    this.cut = createLayer(this.stencil.canvas.width, this.stencil.canvas.height);
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) this.writeDigit(col, row);
    }
  }

  private writeDigit(col: number, row: number) {
    const { cellW, cellH } = this;
    const digit = Math.random() < 0.5 ? 0 : 1;
    this.stencil.ctx.clearRect(col * cellW, row * cellH, cellW, cellH);
    this.stencil.ctx.drawImage(
      this.glyphs.canvas, digit * cellW, 0, cellW, cellH, col * cellW, row * cellH, cellW, cellH,
    );
  }

  flip(seconds: number) {
    const count = Math.round(this.cols * this.rows * FLIPS_PER_SECOND * seconds);
    for (let i = 0; i < count; i++) {
      this.writeDigit(Math.floor(Math.random() * this.cols), Math.floor(Math.random() * this.rows));
    }
  }

  drawBackground(ctx: CanvasRenderingContext2D) {
    ctx.globalAlpha = 1;
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.globalAlpha = FIELD_ALPHA;
    ctx.drawImage(this.stencil.canvas, 0, 0);
    ctx.globalAlpha = 1;
  }

  /** Lights up the digits under `picture`, which holds one pixel per digit.
      `underlay` is how much of its colour also shows between the digits. */
  drawThrough(ctx: CanvasRenderingContext2D, picture: HTMLCanvasElement, at: Cells, alpha: number, underlay: number) {
    const { cellW, cellH } = this;
    const width = at.cols * cellW;
    const height = at.rows * cellH;
    const x = at.col * cellW;
    const y = at.row * cellH;
    const c = this.cut.ctx;
    c.save();
    c.beginPath();
    c.rect(0, 0, width, height);
    c.clip();
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, width, height);
    c.drawImage(picture, 0, 0, at.cols, at.rows, 0, 0, width, height);
    ctx.globalAlpha = alpha * underlay;
    ctx.drawImage(this.cut.canvas, 0, 0, width, height, x, y, width, height);
    c.globalCompositeOperation = 'destination-in';
    c.drawImage(this.stencil.canvas, -x, -y);
    c.restore();
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.cut.canvas, 0, 0, width, height, x, y, width, height);
    ctx.globalAlpha = 1;
  }

  /** Writes text into the wall itself, in place of the digits it covers. */
  drawLabel(ctx: CanvasRenderingContext2D, text: string) {
    const charW = this.cellW * LABEL_SIZE;
    const charH = this.cellH * LABEL_SIZE;
    const left = Math.round((this.cols - text.length * LABEL_SIZE) / 2) * this.cellW;
    const top = Math.round(this.rows * 0.93 - LABEL_SIZE) * this.cellH;
    ctx.fillStyle = BACKGROUND;
    ctx.fillRect(left - charW / 2, top, (text.length + 1) * charW, charH);
    ctx.fillStyle = LABEL_COLOUR;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(charH * 0.82)}px ${FONT}`;
    [...text].forEach((char, i) => ctx.fillText(char, left + charW * (i + 0.5), top + charH * 0.53));
  }
}
