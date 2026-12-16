/** The sea and the music go together; everything the players do sounds through the effects. */
export type SoundChannel = 'ambience' | 'effects';
export type SoundVolumes = Readonly<Record<SoundChannel, number>>;

export const DEFAULT_VOLUMES: SoundVolumes = { ambience: 1, effects: 1 };

function readVolume(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : fallback;
}

/** Reads what was stored, ignoring anything missing or damaged. */
export function parseVolumes(raw: string | null): SoundVolumes {
  try {
    const stored = JSON.parse(raw ?? 'null') as Partial<Record<SoundChannel, unknown>> | null;
    return {
      ambience: readVolume(stored?.ambience, DEFAULT_VOLUMES.ambience),
      effects: readVolume(stored?.effects, DEFAULT_VOLUMES.effects),
    };
  } catch {
    return DEFAULT_VOLUMES;
  }
}

/** The ear hears loudness on a curve: squared, half the slider sounds like about half. */
export function volumeToGain(volume: number): number {
  return readVolume(volume, 1) ** 2;
}
