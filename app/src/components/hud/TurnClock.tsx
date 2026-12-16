import { useEffect, useState } from 'react';
import { GameIcon } from './GameIcons.tsx';

const LOW_TIME_SECONDS = 10;

/** Countdown of an online turn. The server enforces it; this only shows it. */
export function TurnClock({ deadlineAt }: { readonly deadlineAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const seconds = Math.max(0, Math.ceil((deadlineAt - now) / 1000));
  const label = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <div
      className={`turn-clock ${seconds <= LOW_TIME_SECONDS ? 'is-low' : ''}`}
      role="timer"
      aria-label={`Quedan ${seconds} segundos de turno`}
    >
      <GameIcon name="hourglass" size={13} />
      {label}
    </div>
  );
}
