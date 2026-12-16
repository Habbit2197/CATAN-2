import type { CaptainId } from '../core/captains.ts';

/** Engraved captain emblems: 64×64 line art, stroke = currentColor. */
export function CaptainEmblem({
  captainId,
  size = 24,
}: {
  readonly captainId: CaptainId;
  readonly size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {captainId === 'cartographer' && (
        <>
          {/* Chart dividers stepping along a plotted route */}
          <path d="M32 8V3" />
          <circle cx="32" cy="12" r="4" />
          <path d="M30 16 18 44l-2 8 M34 16l12 28 2 8" />
          <path d="M23 33c5 4 13 4 18 0" />
          <path d="M5 57c8-5 15-5 22-1s18 5 32-2" strokeDasharray="4 5" />
        </>
      )}
      {captainId === 'merchant' && (
        <>
          {/* Balance scale weighing coins */}
          <path d="M32 7v46 M21 57h22 M26 53h12" />
          <circle cx="32" cy="7" r="2.5" />
          <path d="M11 17c14-5 28-5 42 0" />
          <path d="M11 17 4 36 M11 17l8 19 M53 17l-8 19 M53 17l7 19" />
          <path d="M3 36h17c0 10-17 10-17 0Z M44 36h17c0 10-17 10-17 0Z" />
          <path d="M7 31h9 M8 26.500h7" />
        </>
      )}
      {captainId === 'forger' && (
        <>
          {/* Obsidian shard on the anvil */}
          <path d="M6 34h50c-2 8-9 8-15 9-4 1-4 4-3 6l6 4v5H20v-5l6-4c1-2 1-5-3-6-8-1-15-3-17-9Z" />
          <path d="M32 4l8 10-3 15H26l-3-15Z" />
          <path d="M32 4l-1 13-5 12 M23 14l8 3 9-3 M31 17l6 12" strokeWidth="1.8" />
          <path d="M11 10l5 4 M8 22h6 M53 10l-5 4 M56 22h-6" />
        </>
      )}
      {captainId === 'lookout' && (
        <>
          {/* All-seeing eye with a compass star for a pupil */}
          <path d="M4 34c14-21 42-21 56 0-14 21-42 21-56 0Z" />
          <circle cx="32" cy="34" r="12" />
          <path d="M32 26l2.200 5.800L40 34l-5.800 2.200L32 42l-2.200-5.800L24 34l5.800-2.200Z" fill="currentColor" strokeWidth="1" />
          <path d="M32 11V4 M17 15l-4-6 M47 15l4-6" />
        </>
      )}
    </svg>
  );
}
