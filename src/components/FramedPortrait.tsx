import type { Portrait } from '@/data/portraits';

/* Frames are measured in "torsos": top of the head to the middle of the chest.
   That is what makes photos shot from very different distances line up. The
   frame stops at 0.89 of a torso, just above where a shirt logo sits, so no
   logo shows on anyone. */
const FRAME_HEIGHT = 1.02;
const HEADROOM = 0.13;
const FRAME_RATIO = 3 / 4;

export default function FramedPortrait({ src, name, portrait: p }: { src: string; name: string; portrait: Portrait }) {
  const head = p.height * p.top / 100;
  const x = p.width * p.x / 100;
  const torso = p.height * p.chest / 100 - head;
  const h = torso * FRAME_HEIGHT;
  const w = h * FRAME_RATIO;
  return (
    <svg className="framed-portrait" viewBox={`${x - w / 2} ${head - torso * HEADROOM} ${w} ${h}`} role="img" aria-label={name} preserveAspectRatio="xMidYMid slice">
      <image href={src} width={p.width} height={p.height} />
    </svg>
  );
}
