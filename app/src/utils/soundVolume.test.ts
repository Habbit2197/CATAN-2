import { describe, expect, it } from 'vitest';
import { DEFAULT_VOLUMES, parseVolumes, volumeToGain } from './soundVolume.ts';

describe('parseVolumes', () => {
  it('uses the defaults when nothing valid is stored', () => {
    for (const raw of [null, '', 'no es json', 'null', '7', '{}', '{"ambience":"alto"}']) {
      expect(parseVolumes(raw)).toEqual(DEFAULT_VOLUMES);
    }
  });

  it('keeps each channel on its own and within range', () => {
    expect(parseVolumes('{"ambience":0.3,"effects":0}')).toEqual({ ambience: 0.3, effects: 0 });
    expect(parseVolumes('{"ambience":-2,"effects":9}')).toEqual({ ambience: 0, effects: 1 });
    expect(parseVolumes('{"ambience":0.5}')).toEqual({ ambience: 0.5, effects: 1 });
  });
});

describe('volumeToGain', () => {
  it('goes from silence to full, rising slowly at first', () => {
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(0.5)).toBe(0.25);
    expect(volumeToGain(1)).toBe(1);
  });
});
