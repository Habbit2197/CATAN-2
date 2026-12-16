import { describe, expect, it } from 'vitest';
import { buildInviteUrl, readInviteCode } from './invite.ts';

describe('invitation links', () => {
  it('round-trips the room code and drops anything else in the address', () => {
    const url = buildInviteUrl('KRTZ', 'https://juego.example/?utm=x#algo');
    expect(url).toBe('https://juego.example/?room=KRTZ');
    expect(readInviteCode(new URL(url).search)).toBe('KRTZ');
  });

  it('accepts lower case and ignores malformed codes', () => {
    expect(readInviteCode('?room=krtz')).toBe('KRTZ');
    for (const search of ['', '?room=', '?room=ABC', '?room=ABCDE', '?room=AB1D', '?room=%3Cb%3E', '?sala=ABCD']) {
      expect(readInviteCode(search)).toBeNull();
    }
  });
});
