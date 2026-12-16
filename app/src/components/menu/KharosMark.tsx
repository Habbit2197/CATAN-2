/** Isotype: obsidian hexagon with amber veins inside a compass ring. Same drawing as public/favicon.svg. */
const FACETS: readonly (readonly [d: string, fill: string])[] = [
  ['M0-88 76-44V44L0 88-76 44V-44Z', '#15121c'],
  ['M0-88 76-44 20-15-23-27Z', '#3a3350'],
  ['M-76-44 0-88-23-27Z', '#5a5075'],
  ['M76-44V44L20-15Z', '#231e33'],
  ['M-76-44-23-27-30 27-76 44Z', '#2c2640'],
  ['M20-15 76 44 0 88-30 27Z', '#1b1728'],
  ['M-23-27 20-15-30 27Z', '#7a6e9c'],
];
const VEINS = 'M-38-66-23-27-30 27-6 85M-23-27 20-15 76-20M20-15 24 24 58 54M-30 27-76 18M20-15-30 27';

/** The stone alone, 88 units from its centre to the top. */
export function ObsidianStone() {
  return (
    <>
      {FACETS.map(([d, fill]) => (
        <path key={d} d={d} fill={fill} />
      ))}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={VEINS} stroke="#ff8a1f" strokeOpacity="0.35" strokeWidth="9" />
        <path d={VEINS} stroke="#ffae3b" strokeWidth="3.6" />
        <path d={VEINS} stroke="#ffe3a1" strokeWidth="1.2" />
      </g>
      <path d={FACETS[0][0]} fill="none" stroke="#e2c27a" strokeWidth="3" strokeLinejoin="round" />
    </>
  );
}

export function KharosMark({ size, className }: { readonly size: number; readonly className?: string }) {
  return (
    <svg viewBox="-130 -130 260 260" width={size} height={size} className={className} aria-hidden="true">
      <circle r="122" fill="#0d0b12" stroke="#c9a253" strokeWidth="6" />
      <circle r="97" fill="none" stroke="#c9a253" strokeWidth="1.6" />
      <g stroke="#c9a253" strokeWidth="2.4">
        {Array.from({ length: 36 }, (_, i) =>
          i % 9 === 0 ? null : (
            <path key={i} d={i % 6 === 0 ? 'M0-112V-100' : 'M0-112V-106'} transform={`rotate(${i * 10})`} />
          ),
        )}
      </g>
      {[0, 90, 180, 270].map((deg) => (
        <g key={deg} transform={`rotate(${deg})`}>
          <path d="M0-128 11-104 0-94Z" fill={deg === 0 ? '#ffd98a' : '#efe1b8'} />
          <path d="M0-128-11-104 0-94Z" fill={deg === 0 ? '#c9822e' : '#9c8455'} />
        </g>
      ))}
      <ObsidianStone />
    </svg>
  );
}
