import { describe, expect, it } from 'vitest';
import { getNextPendingBotDiscarder, respondBotDiscard, stepBot } from '../../core/botPlayer.ts';
import { createGameState, SEAT_PRESETS } from '../../core/gameEngine.ts';
import { getBoardSize, MAP_MODES } from '../../core/gameOptions.ts';
import { generateBoard } from '../../core/hexMath.ts';
import { getLogCategory } from './logCategory.ts';

describe('voyage log', () => {
  it('classifies the trickier engine messages', () => {
    expect(getLogCategory('Tiró 7 (3 + 4). Debe mover el corsario.')).toBe('roll');
    expect(getLogCategory('Jugó Vigía. Debe mover el corsario.')).toBe('card');
    expect(getLogCategory('Descartó 4 carta(s). El corsario puede zarpar.')).toBe('corsair');
    expect(getLogCategory('El Vigía robó 1 Teca a Mateo.')).toBe('corsair');
    expect(getLogCategory('Reclama la Ruta Comercial Más Larga (5 tramos, +2 PV).')).toBe('honour');
    expect(getLogCategory('Aceptó el intercambio con Elena (1 Teca ↔ 1 Especias).')).toBe('trade');
    expect(getLogCategory('Descubrió Volcán (8) entre la niebla. Recibió Obsidiana.')).toBe('build');
    expect(getLogCategory('Terminó su turno. Turno de Mateo.')).toBeNull();
  });

  it('leaves nothing but turn changes unclassified in real matches', () => {
    const unknown = new Set<string>();
    for (let match = 0; match < 12; match++) {
      const seats = match % 2 === 0 ? 4 : 6;
      let state = createGameState(
        generateBoard(Math.random, MAP_MODES[(match >> 1) % MAP_MODES.length], getBoardSize(seats)),
        SEAT_PRESETS.slice(0, seats).map((p) => ({ ...p, isBot: true })),
        10,
      );
      for (let i = 0; i < 4000 && state.phase !== 'GAME_OVER'; i++) {
        const bot = getNextPendingBotDiscarder(state);
        state = bot ? respondBotDiscard(state, bot.id) : stepBot(state);
        for (const { message } of state.logs.slice(0, 4)) {
          if (getLogCategory(message) === null && !/^(Terminó su turno|Dejó las herramientas|Comienza la)/.test(message)) {
            unknown.add(message);
          }
        }
      }
    }
    expect([...unknown]).toEqual([]);
  });
});
