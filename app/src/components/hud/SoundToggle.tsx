import { useEffect, useId, useRef, useState } from 'react';
import { getSoundVolume, playUiTap, setSoundVolume } from '../../utils/soundEffects.ts';
import type { SoundChannel } from '../../utils/soundVolume.ts';
import { LanguageToggle } from '../LanguageToggle.tsx';
import { GameIcon } from './GameIcons.tsx';
import { getT, useT } from '../../i18n/index.ts';

const CHANNELS: readonly {
  readonly id: SoundChannel;
  readonly name: string;
  readonly hint: string;
}[] = [
  { id: 'ambience', get name() { return getT().sound.ambience; }, get hint() { return getT().sound.ambienceHint; } },
  { id: 'effects', get name() { return getT().sound.effects; }, get hint() { return getT().sound.effectsHint; } },
];

function VolumeSlider({
  channel,
  isMuted,
}: {
  readonly channel: (typeof CHANNELS)[number];
  readonly isMuted: boolean;
}) {
  const id = useId();
  const [percent, setPercent] = useState(() => Math.round(getSoundVolume(channel.id) * 100));
  return (
    <div className="sound-channel">
      <label htmlFor={id}>
        <strong>{channel.name}</strong>
        <small>{channel.hint}</small>
      </label>
      <output htmlFor={id}>{percent}%</output>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={5}
        value={percent}
        disabled={isMuted}
        aria-valuetext={`${percent} %`}
        data-volume={channel.id}
        onChange={(event) => {
          const next = Number(event.target.value);
          setPercent(next);
          setSoundVolume(channel.id, next / 100);
        }}
        // The sea is always heard; effects need one to judge the new volume by
        onPointerUp={channel.id === 'effects' ? playUiTap : undefined}
      />
    </div>
  );
}

/** Sound menu: silence everything, set the volume of the ambience and the effects, or change the language. */
export function SoundToggle({
  isMuted,
  onToggle,
}: {
  readonly isMuted: boolean;
  readonly onToggle: () => void;
}) {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return (
    <div className="sound-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`top-btn ${isMuted ? '' : 'is-active'}`}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={isMuted ? t.sound.muted : t.app.settings}
        title={t.app.settings}
      >
        <GameIcon name={isMuted ? 'muted' : 'sound'} />
      </button>
      {isOpen && (
        <div className="sound-popover" role="dialog" aria-label={t.app.settings}>
          <button type="button" className="sound-mute-btn" aria-pressed={isMuted} onClick={onToggle}>
            <GameIcon name={isMuted ? 'sound' : 'muted'} size={17} />
            {isMuted ? t.sound.unmute : t.sound.mute}
          </button>
          {CHANNELS.map((channel) => (
            <VolumeSlider key={channel.id} channel={channel} isMuted={isMuted} />
          ))}
          <div className="sound-language">
            <strong>{t.app.language}</strong>
            <LanguageToggle />
          </div>
        </div>
      )}
    </div>
  );
}
