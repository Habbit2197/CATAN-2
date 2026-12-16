import { HEX50 } from './BiomeArt.tsx';

/** Shared <defs> for the scenario tiles. Rendered once per board. */
export function ScenarioDefs() {
  return (
    <>
      <radialGradient id="ob-lagoon" cx="50%" cy="45%" r="62%">
        <stop offset="0%" stopColor="#2b7482" />
        <stop offset="65%" stopColor="#226274" />
        <stop offset="100%" stopColor="#3f8f8c" />
      </radialGradient>
      <radialGradient id="ob-fog" cx="46%" cy="40%" r="68%">
        <stop offset="0%" stopColor="#d5dbd8" />
        <stop offset="55%" stopColor="#a3b1b5" />
        <stop offset="100%" stopColor="#6c7f8a" />
      </radialGradient>
      <radialGradient id="ob-islet" cx="42%" cy="36%" r="72%">
        <stop offset="0%" stopColor="#5d5478" />
        <stop offset="55%" stopColor="#322c47" />
        <stop offset="100%" stopColor="#171320" />
      </radialGradient>
    </>
  );
}

/** Open water between islands, level with the sea. Drawn in the normalized 50-radius space. */
export function SeaTileFace() {
  return (
    <g>
      <polygon points={HEX50} fill="url(#ob-lagoon)" stroke="#226274" strokeWidth="1.5" />
      <g fill="none" stroke="#e3f3f1" strokeLinecap="round" strokeWidth="1.5" strokeOpacity="0.5">
        <path d="M-24 -14q4.500 -4 9 0t9 0 M6 -22q4 -3.500 8 0t8 0" />
        <path d="M-10 4q5 -4.500 10 0t10 0 M-28 18q4 -3.500 8 0t8 0 M8 22q4.500 -4 9 0t9 0" />
      </g>
      <path d="M0 -33l1.800 4.600 4.600 1.800-4.600 1.800L0 -20.200l-1.800-4.600-4.600-1.800 4.600-1.800Z" fill="#e9d9ad" opacity="0.35" />
    </g>
  );
}

/** Islote de Obsidiana: shards of volcanic glass around a calm centre for the token. */
export function IsletTileFace() {
  return (
    <g>
      <polygon points={HEX50} fill="url(#ob-islet)" stroke="#0e0b15" strokeWidth="1" />
      <g stroke="#0e0b15" strokeWidth="0.900" strokeLinejoin="round">
        {[
          [-27, -8, 1],
          [27, -6, 1.1],
          [-22, 27, 0.9],
          [23, 27, 1],
        ].map(([x, y, scale]) => (
          <g key={`${x}:${y}`} transform={`translate(${x} ${y}) scale(${scale})`}>
            <path d="M-8 7 -5 -5 -1 7Z" fill="#6f648f" />
            <path d="M-2 7 1 -14 4 7Z" fill="#a69bcb" />
            <path d="M1 -14 8 7H4Z" fill="#453c61" />
          </g>
        ))}
      </g>
      {/* A resource of each kind: the owner picks one */}
      <g transform="translate(0 -30)" stroke="#171320" strokeWidth="0.800">
        {['#3d6b34', '#b8613a', '#b4cf78', '#f0cf72', '#a9a8a0'].map((color, i) => (
          <circle key={color} cx={(i - 2) * 7} cy={Math.abs(i - 2) * 1.500} r="3.200" fill={color} />
        ))}
      </g>
    </g>
  );
}

/** Uncharted tile: banks of mist and a blank cartouche where the chart ends. */
export function FogTileFace() {
  return (
    <g>
      <g clipPath="url(#ob-hex-clip)">
        <polygon points={HEX50} fill="url(#ob-fog)" />
        <g fill="#eef1ec">
          <path d="M-46 -12c5-12 18-13 23-5 5-9 21-9 25 1 7-6 19-2 19 8Z" opacity="0.55" />
          <path d="M-30 22c4-12 17-13 23-6 6-9 22-8 25 3 8-4 18 0 20 9H-36c-2-2 2-6 6-6Z" opacity="0.5" />
        </g>
        <g fill="none" stroke="#51636d" strokeWidth="1.6" strokeLinecap="round" opacity="0.5">
          <path d="M-32 -24c10-7 18 5 29-1s15-2 23-2" />
          <path d="M-36 34c12-6 20 5 33-1s20-1 28-2" />
        </g>
      </g>
      <polygon points={HEX50} fill="none" stroke="#3c4c55" strokeOpacity="0.6" strokeWidth="1" strokeDasharray="4 3" />
      <circle r="12.500" fill="#eef1ec" fillOpacity="0.55" stroke="#51636d" strokeWidth="1.200" />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fill="#33434c"
        fontSize="18"
        fontWeight={700}
        fontFamily="'Cormorant Garamond', Georgia, serif"
      >
        ?
      </text>
    </g>
  );
}

/** Brass plaque on a tile that pays double. */
export function RichPlaque() {
  return (
    <g transform="translate(0 -29)">
      <rect x="-12" y="-7.500" width="24" height="15" rx="4" fill="#e2c27a" stroke="#3b2a10" strokeWidth="1.300" />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fill="#2a1a08"
        fontSize="11.500"
        fontWeight={800}
      >
        ×2
      </text>
    </g>
  );
}
