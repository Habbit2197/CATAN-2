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
      {/* Teca (Selva tropical) */}
      {resource === 'wood' && (
        <g>
          <path
            d="M 0 -10 C 6 -7, 9 -1, 5 5 C 2 7, -2 7, -5 5 C -9 -1, -6 -7, 0 -10 Z"
            fill={color}
          />
          <path
            d="M -6 1 C -9 -2, -11 2, -8 6 L -2 5 Z"
            fill="#10b981"
            opacity={0.85}
          />
          <path
            d="M 6 1 C 9 -2, 11 2, 8 6 L 2 5 Z"
            fill="#10b981"
            opacity={0.85}
          />
          <rect x="-1.4" y="4" width="2.8" height="7" rx="1" fill="#064e3b" />
        </g>
      )}

      {/* Piedra Volcánica (Cantera terracota/cobre) */}
      {resource === 'brick' && (
        <g>
          <polygon
            points="-10,6 -7,-5 1,-9 9,-4 10,6 2,9 -6,9"
            fill={color}
            stroke="#7c2d12"
            strokeWidth="1.1"
          />
          <polygon points="-7,-5 1,-9 2,-1 -5,1" fill="#fed7aa" opacity={0.45} />
          <path
            d="M -3 5 L 1 0 L 6 3"
            fill="none"
            stroke="#fb7185"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Cáñamo (Pradera / Fibra botánica) */}
      {resource === 'sheep' && (
        <g fill={color}>
          <line
            x1="0"
            y1="10"
            x2="0"
            y2="-4"
            stroke="#365314"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <ellipse cx="0" cy="-6" rx="2.1" ry="5" />
          <ellipse cx="-5" cy="-2.5" rx="1.9" ry="4.5" transform="rotate(-48 -5 -2.5)" />
          <ellipse cx="5" cy="-2.5" rx="1.9" ry="4.5" transform="rotate(48 5 -2.5)" />
          <ellipse cx="-6.2" cy="3" rx="1.6" ry="3.8" transform="rotate(-76 -6.2 3)" />
          <ellipse cx="6.2" cy="3" rx="1.6" ry="3.8" transform="rotate(76 6.2 3)" />
        </g>
      )}

      {/* Especias (Plantación dorada / Ámbar) */}
      {resource === 'wheat' && (
        <g>
          <circle cx="0" cy="0" r="3" fill="#fde68a" />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-6.8"
              rx="2.2"
              ry="4.2"
              fill={color}
              stroke="#92400e"
              strokeWidth="0.7"
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
      )}

      {/* Obsidiana (Cristal volcánico gris pizarra/violeta) */}
      {resource === 'ore' && (
        <g>
          <polygon
            points="-6,9 -9,-1 -2,-10 5,-3 4,9"
            fill="#6d28d9"
            stroke="#ddd6fe"
            strokeWidth="1"
          />
          <polygon points="-2,-10 -5,0 0,9 4,9 5,-3" fill="#475569" opacity={0.78} />
          <polygon points="-2,-10 1,-2 -4,-1" fill="#ede9fe" opacity={0.7} />
          <polygon
            points="2,9 5,-1 10,-5 11,6 6,9"
            fill={color}
            opacity={0.85}
          />
        </g>
      )}
    </svg>
  );
}
