import { memo } from 'react';

/** Compass rose of a portolan chart, drawn around the origin. `size` is the length of the north point. */
export function CompassRose({ size }: { readonly size: number }) {
  return (
    <>
      <circle r={size * 0.62} fill="#0d2a3d" opacity="0.35" />
      <circle r={size * 0.62} fill="none" stroke="#e9d9ad" strokeOpacity="0.6" strokeWidth={size * 0.025} />
      {[0, 90, 180, 270].map((deg) => (
        <g key={deg} transform={`rotate(${deg})`}>
          <polygon points={`0,${-size} ${size * 0.13},${-size * 0.16} 0,0`} fill="#efe1b8" />
          <polygon points={`0,${-size} ${-size * 0.13},${-size * 0.16} 0,0`} fill="#9c8455" />
        </g>
      ))}
      {[45, 135, 225, 315].map((deg) => (
        <g key={deg} transform={`rotate(${deg})`}>
          <polygon points={`0,${-size * 0.62} ${size * 0.09},${-size * 0.12} 0,0`} fill="#c9b27c" />
          <polygon points={`0,${-size * 0.62} ${-size * 0.09},${-size * 0.12} 0,0`} fill="#6e5b36" />
        </g>
      ))}
      <circle r={size * 0.08} fill="#a3122a" />
      <text
        y={-size * 1.18}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#efe1b8"
        fontSize={size * 0.34}
        fontWeight={700}
        fontFamily="'Cormorant Garamond', Georgia, serif"
      >
        N
      </text>
    </>
  );
}

const RHUMBS = Array.from({ length: 32 }, (_, i) => (i * Math.PI) / 16);

/**
 * The chart table of wide screens: open sea up to a walnut and brass frame, with the compass
 * rose in its corner. It stays put while the island is moved. The stylesheet shows it.
 */
export const ChartTable = memo(function ChartTable() {
  return (
    <>
      <div className="chart-sea" aria-hidden="true">
        <svg className="chart-rose" viewBox="-100 -100 200 200" pointerEvents="none">
          {RHUMBS.map((angle, i) => (
            <line
              key={angle}
              x1={Math.cos(angle) * 48}
              y1={Math.sin(angle) * 48}
              x2={Math.cos(angle) * 2400}
              y2={Math.sin(angle) * 2400}
              stroke={i % 2 === 0 ? '#e9d9ad' : '#9ec9c7'}
              strokeOpacity={i % 2 === 0 ? 0.14 : 0.08}
              strokeWidth="1"
            />
          ))}
          <CompassRose size={70} />
        </svg>
      </div>
      <div className="chart-frame" aria-hidden="true" />
    </>
  );
});
