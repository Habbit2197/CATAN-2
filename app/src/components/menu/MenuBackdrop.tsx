import { memo, useState } from 'react';
import { generateBoard } from '../../core/hexMath.ts';
import { HexBoard } from '../HexBoard.tsx';

function Ship({ className }: { readonly className: string }) {
  return (
    <svg viewBox="-40 -40 80 70" className={`menu-ship ${className}`}>
      <path d="M-38 20q9-5 18 0t18 0 18 0 18 0" fill="none" stroke="#cfe9ea" strokeWidth="1.6" strokeLinecap="round" opacity="0.6" />
      <path d="M-24 6h48l-8 12h-32Z" fill="#5b3a1e" stroke="#2a1a0c" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M-24 6h48l-2 3h-44Z" fill="#c9a253" />
      <path d="M0 6v-40M-14 6v-28" stroke="#2a1a0c" strokeWidth="2" />
      <path d="M2-32q20 14 16 34H2Z" fill="#f3e6c4" stroke="#2a1a0c" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M-12-20q10 10 8 22h-8Z" fill="#d8c08d" stroke="#2a1a0c" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M0-38l-10 3 10 3Z" fill="#a3122a" />
    </svg>
  );
}

/** Living archipelago behind the menus: a real board adrift, ships and cloud shadows. */
export const MenuBackdrop = memo(function MenuBackdrop() {
  const [board] = useState(() => generateBoard(Math.random, 'balanced'));
  return (
    <div className="menu-backdrop" aria-hidden="true" inert>
      <div className="menu-drift">
        <HexBoard board={board} enableNavigation={false} />
        <Ship className="is-north" />
        <Ship className="is-south" />
      </div>
      <div className="menu-cloud" />
      <div className="menu-cloud is-second" />
    </div>
  );
});
