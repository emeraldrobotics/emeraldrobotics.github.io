import { useEffect, useRef } from 'react';
import { shootPollen } from '@/lib/shootPollen';

const MUZZLE = { x: 0.72, y: 0.2 };          // where the shooter opens, as a share of the picture
const KICK: Keyframe[] = [
  { transform: 'none' },
  { transform: 'translate(-3px, 3px) rotate(-2.5deg)', offset: 0.25 },
  { transform: 'none' },
];

/* KG, parked on the Home page. Click it and it shoots a pollen. */
export default function ShootingRobot({ name }: { name: string }) {
  const picture = useRef<HTMLImageElement>(null);
  const page = useRef<AbortController | null>(null);

  useEffect(() => {
    const stop = new AbortController();
    page.current = stop;
    return () => stop.abort();               // takes any flying pollen with it
  }, []);

  const shoot = () => {
    const image = picture.current;
    if (!image || !page.current) return;
    const box = image.getBoundingClientRect();
    shootPollen(box.left + box.width * MUZZLE.x, box.top + box.height * MUZZLE.y, page.current.signal)
      .catch((error: unknown) => console.warn('Pollen picture did not load', error));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    image.animate(KICK, { duration: 260, easing: 'ease-out' });
  };

  return (
    <button type="button" className="hero__shoot" onClick={shoot} aria-label={`${name}, our DECODE robot. Shoot a pollen`}>
      <img ref={picture} src="/assets/boot/kg-parked.webp" alt="" width="480" height="384" draggable={false} />
    </button>
  );
}
