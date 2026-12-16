import { GameIcon } from './GameIcons.tsx';

/** Mutes effects and the ocean ambience alike. */
export function SoundToggle({
  isMuted,
  onToggle,
}: {
  readonly isMuted: boolean;
  readonly onToggle: () => void;
}) {
  const label = isMuted ? 'Activar sonido' : 'Silenciar sonido';
  return (
    <button
      type="button"
      className={`top-btn ${isMuted ? '' : 'is-active'}`}
      onClick={onToggle}
      aria-label={label}
      title={label}
    >
      <GameIcon name={isMuted ? 'muted' : 'sound'} />
    </button>
  );
}
