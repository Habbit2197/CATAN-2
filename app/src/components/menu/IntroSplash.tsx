import { useEffect, useState } from 'react';

const PLAY_MS = 2500;
const LEAVE_MS = 420;

/**
 * Opening shot: the compass is drawn on the chart, an obsidian island rises and the
 * title appears. Any tap or key skips it; the menu is already mounted underneath.
 */
export function IntroSplash({ onDone }: { readonly onDone: () => void }) {
  const [isLeaving, setIsLeaving] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(
      isLeaving ? onDone : () => setIsLeaving(true),
      isLeaving ? LEAVE_MS : PLAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [isLeaving, onDone]);

  useEffect(() => {
    const skip = () => setIsLeaving(true);
    window.addEventListener('keydown', skip);
    return () => window.removeEventListener('keydown', skip);
  }, []);

  return (
    <button
      type="button"
      className={`intro-splash ${isLeaving ? 'is-leaving' : ''}`}
      onClick={() => setIsLeaving(true)}
      aria-label="Islas de Obsidiana. Saltar introducción"
    >
      <svg viewBox="-160 -160 320 320" className="intro-chart" aria-hidden="true">
        <g className="intro-rhumbs" stroke="#e9d9ad" strokeWidth="0.6">
          {Array.from({ length: 16 }, (_, i) => (
            <line key={i} x1="0" y1="0" x2="900" y2="0" pathLength="1" transform={`rotate(${i * 22.5})`} />
          ))}
        </g>

        <circle r="118" className="intro-ring" pathLength="1" transform="rotate(-90)" />
        <circle r="108" className="intro-ring is-thin" pathLength="1" transform="rotate(90)" />

        <g className="intro-rose">
          {Array.from({ length: 72 }, (_, i) => (
            <line
              key={i}
              x1="0"
              x2="0"
              y1="-117"
              y2={i % 6 === 0 ? -104 : -111}
              stroke="#c9a253"
              strokeWidth={i % 6 === 0 ? 1.6 : 0.7}
              transform={`rotate(${i * 5})`}
            />
          ))}
          {[45, 135, 225, 315].map((deg) => (
            <g key={deg} transform={`rotate(${deg})`}>
              <polygon points="0,-84 9,-20 0,0" fill="#8d7440" />
              <polygon points="0,-84 -9,-20 0,0" fill="#574522" />
            </g>
          ))}
          {[0, 90, 180, 270].map((deg) => (
            <g key={deg} transform={`rotate(${deg})`}>
              <polygon points="0,-102 14,-20 0,0" fill="#efe1b8" />
              <polygon points="0,-102 -14,-20 0,0" fill="#9c8455" />
            </g>
          ))}
        </g>

        {/* Faceted obsidian hexagon */}
        <g className="intro-shard" stroke="#e2c27a" strokeWidth="1.2" strokeLinejoin="round">
          <polygon points="0,-46 40,-23 40,23 0,46 -40,23 -40,-23" fill="#15121c" />
          <polygon points="0,-46 40,-23 10,-8 -12,-14" fill="#3a3350" />
          <polygon points="-40,-23 0,-46 -12,-14" fill="#5a5075" />
          <polygon points="40,-23 40,23 10,-8" fill="#231e33" />
          <polygon points="-40,-23 -12,-14 -16,14 -40,23" fill="#2c2640" />
          <polygon points="10,-8 40,23 0,46 -16,14" fill="#1b1728" />
          <polygon points="-12,-14 10,-8 -16,14" fill="#7a6e9c" />
        </g>
      </svg>

      <span className="intro-title">Islas de Obsidiana</span>
      <span className="intro-hint">Toca para zarpar</span>
    </button>
  );
}
