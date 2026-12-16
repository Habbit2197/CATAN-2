import { useEffect, useState } from 'react';
import { ObsidianStone } from './KharosMark.tsx';
import { useT } from '../../i18n/index.ts';

const PLAY_MS = 2500;
const LEAVE_MS = 420;

/**
 * Opening shot: the compass is drawn on the chart, an obsidian island rises and the
 * title appears. Any tap or key skips it; the menu is already mounted underneath.
 */
export function IntroSplash({ onDone }: { readonly onDone: () => void }) {
  const t = useT();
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
      aria-label={t.intro.label}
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

        {/* The animation moves the outer group, and the inner one sets the size */}
        <g className="intro-shard">
          <g transform="scale(0.54)">
            <ObsidianStone />
          </g>
        </g>
      </svg>

      <span className="intro-title">
        Kharos<small>{t.intro.subtitle}</small>
      </span>
      <span className="intro-hint">{t.intro.tap}</span>
    </button>
  );
}
