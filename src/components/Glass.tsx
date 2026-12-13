import { createElement, useEffect, useId, useRef, useState, type ElementType, type HTMLAttributes, type ReactNode } from 'react';
import { canRefract, lensMap } from '@/lib/lensMap';
import { watchLight } from '@/lib/glassLight';
import './Glass.css';

type GlassProps = HTMLAttributes<HTMLElement> & {
  as?: ElementType;
  children?: ReactNode;
  /** corner radius in px; anything past half the height makes a pill */
  radius?: number;
  /** how wide the rounded edge is, in px */
  bezel?: number;
  /** how far the edge throws what is behind it, in px */
  bend?: number;
  /** frosting in px: more for panels that carry text */
  frost?: number;
};

const REMAP_DELAY = 90;            // while a pane is still changing size, stretch the old map

/* Liquid glass. The lens is its own layer, a sibling of the content, so that
   glass placed on glass still looks through to the page. */
export default function Glass({
  as: Tag = 'div', children, className = '', radius = 24, bezel = 20, bend = 34, frost = 3, style, ...rest
}: GlassProps) {
  const id = `lens-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const ref = useRef<HTMLElement>(null);
  const [refracts] = useState(canRefract);
  const [map, setMap] = useState('');
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watchLight(el);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !refracts) return;
    let timer = 0;
    const measure = (delay: number) => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w < 2 || h < 2) return;
      setSize({ w, h });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMap(lensMap(w, h, radius, bezel)), delay);
    };
    measure(0);
    const watcher = new ResizeObserver(() => measure(REMAP_DELAY));
    watcher.observe(el);
    return () => { window.clearTimeout(timer); watcher.disconnect(); };
  }, [refracts, radius, bezel]);

  const lens = refracts && map ? `blur(${frost}px) url(#${id}) saturate(1.5)` : undefined;
  // each colour bends a little differently, which is where the fringe comes from
  const channels = [
    { name: 'r', scale: bend * 2.12, keep: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0' },
    { name: 'g', scale: bend * 2, keep: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0' },
    { name: 'b', scale: bend * 1.88, keep: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0' },
  ];

  const content = [
    refracts && map && (
      <svg key="filter" className="lg__filter" aria-hidden="true">
        <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          {/* pixels, not percentages: in a backdrop filter those are measured against
                the SVG, not this pane, and the map lands in the wrong place */}
            <feImage href={map} x="0" y="0" width={size.w} height={size.h} preserveAspectRatio="none" result="map" />
          {channels.map(c => (
            <feDisplacementMap key={c.name} in="SourceGraphic" in2="map" scale={c.scale}
              xChannelSelector="R" yChannelSelector="G" result={`bent-${c.name}`} />
          ))}
          {channels.map(c => (
            <feColorMatrix key={c.name} in={`bent-${c.name}`} type="matrix" values={c.keep} result={c.name} />
          ))}
          <feBlend in="r" in2="g" mode="screen" result="rg" />
          <feBlend in="rg" in2="b" mode="screen" />
        </filter>
      </svg>
    ),
    <span key="lens" className="lg__lens" aria-hidden="true" style={lens ? { backdropFilter: lens } : undefined} />,
    children,
    <span key="rim" className="lg__rim" aria-hidden="true" />
  ];

  return (
    createElement(Tag, { ref, className: `lg ${className}`, style: { borderRadius: radius, ...style }, ...rest }, content)
  );
}
