import type { ResourceType } from '../core/types.ts';
import { RESOURCE_META } from './resourceMeta.ts';

export function ResourceIcon({
  resource,
  size = 18,
}: {
  readonly resource: ResourceType;
  readonly size?: number;
}) {
  const { color } = RESOURCE_META[resource];

  return (
    <svg
      width={size}
      height={size}
      viewBox="-14 -14 28 28"
      aria-hidden="true"
      className="resource-svg-icon"
    >
      {resource === 'wood' && (
        <g fill={color}>
          <polygon points="-9,6 -3,-6 3,6" opacity={0.78} />
          <polygon points="-1,7 5,-5 11,7" opacity={0.78} />
          <polygon points="-5,8 1,-10 7,8" />
          <rect x="-0.5" y="8" width="3" height="3.5" rx="0.8" fill="#14532d" />
        </g>
      )}

      {resource === 'brick' && (
        <g fill={color} stroke="#431407" strokeWidth="0.9">
          <rect x="-10" y="2" width="9.5" height="5" rx="1" />
          <rect x="0.5" y="2" width="9.5" height="5" rx="1" />
          <rect x="-4.8" y="-4" width="9.6" height="5" rx="1" />
          <rect x="-9" y="-9.5" width="8" height="4.5" rx="1" opacity={0.9} />
          <rect x="0.5" y="-9.5" width="8" height="4.5" rx="1" opacity={0.9} />
        </g>
      )}

      {resource === 'sheep' && (
        <g fill={color}>
          <circle cx="-4" cy="-1" r="4.2" />
          <circle cx="2" cy="-3" r="4.8" />
          <circle cx="6.5" cy="0" r="4" />
          <circle cx="1" cy="2" r="4.5" />
          <circle cx="-8.2" cy="1" r="2.5" fill="#1e293b" />
          <line
            x1="-2.5"
            y1="5"
            x2="-2.5"
            y2="9"
            stroke="#1e293b"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="4"
            y1="5"
            x2="4"
            y2="9"
            stroke="#1e293b"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      )}

      {resource === 'wheat' && (
        <g stroke={color} strokeWidth="1.7" strokeLinecap="round" fill={color}>
          <line x1="0" y1="9.5" x2="0" y2="-8.5" />
          <ellipse cx="-3.3" cy="-4" rx="2" ry="3.2" transform="rotate(-28 -3.3 -4)" />
          <ellipse cx="3.3" cy="-4" rx="2" ry="3.2" transform="rotate(28 3.3 -4)" />
          <ellipse cx="-3.6" cy="1.5" rx="2" ry="3.2" transform="rotate(-32 -3.6 1.5)" />
          <ellipse cx="3.6" cy="1.5" rx="2" ry="3.2" transform="rotate(32 3.6 1.5)" />
          <ellipse cx="0" cy="-9" rx="1.9" ry="3" />
        </g>
      )}

      {resource === 'ore' && (
        <g>
          <polygon points="-11,8 -2.5,-9 6,8" fill="#94a3b8" />
          <polygon points="-2.5,-9 1.2,-2 -1.8,-1 -4,-2.8 -6,-1.8" fill="#f8fafc" />
          <polygon points="-0.5,8 6,-5 12,8" fill="#cbd5e1" />
          <polygon points="6,-5 8.8,0 6.5,0.8 4.8,-0.6 3.5,0.2" fill="#ffffff" />
        </g>
      )}
    </svg>
  );
}
