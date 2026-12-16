import { useEffect } from 'react';
import { getActivePlayer } from '../../core/gameEngine.ts';
import {
  ENCLAVE_TYPES,
  ENCLAVES,
  hasEnclave,
  isCoastalHex,
  isHexFortified,
} from '../../core/obsidianRules.ts';
import type { EnclaveType, GameState } from '../../core/types.ts';
import { Enclave3D } from '../board/BoardPieces.tsx';
import { GameIcon } from './GameIcons.tsx';

/** What the enclave would do on that very port, so that the spot weighs in the choice. */
function describeSite(state: GameState, vertexId: string, enclave: EnclaveType): string {
  const playerId = getActivePlayer(state).id;
  const hexIds = (state.board.verticesById[vertexId]?.adjacentHexIds ?? []).filter(
    (id) => !state.board.hexesById[id].isSea,
  );
  const tiles = (count: number) => (count === 1 ? '1 loseta' : `${count} losetas`);
  switch (enclave) {
    case 'market':
      return hasEnclave(state, playerId, 'market') ? 'Ya tienes una: otra no mejora el cambio' : 'Vale para toda la partida';
    case 'fortress': {
      const open = hexIds.filter((id) => !isHexFortified(state, id)).length;
      return open === 0 ? 'Aquí ya está todo protegido' : `Aquí protege ${tiles(open)}`;
    }
    case 'shipyard': {
      const coast = hexIds.filter(
        (id) => isCoastalHex(state.board, id) && state.board.hexesById[id].numberToken !== null,
      ).length;
      if (coast > 0) return `Aquí mejora ${tiles(coast)}`;
      return hasEnclave(state, playerId, 'shipyard')
        ? 'Aquí no hay costa: no aportaría nada'
        : 'Aquí no hay costa: solo abarata rutas';
    }
  }
}

/** «Islas de Obsidiana»: takes the place of the confirm bar when a port becomes a citadel. */
export function EnclavePicker({
  state,
  vertexId,
  color,
  onChoose,
  onCancel,
}: {
  readonly state: GameState;
  readonly vertexId: string;
  readonly color: string;
  readonly onChoose: (enclave: EnclaveType) => void;
  readonly onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <section className="enclave-picker" role="dialog" aria-labelledby="enclave-picker-title">
      <div className="modal-header">
        <h2 id="enclave-picker-title">Especializa tu ciudadela</h2>
        <button type="button" className="log-close-btn" onClick={onCancel} aria-label="Cancelar mejora">
          <GameIcon name="close" size={16} />
        </button>
      </div>
      <div className="enclave-options">
        {ENCLAVE_TYPES.map((enclave) => (
          <button
            key={enclave}
            type="button"
            className="enclave-option"
            data-enclave={enclave}
            onClick={() => onChoose(enclave)}
          >
            <svg viewBox="-19 -28 38 42" width="54" height="60" aria-hidden="true">
              <Enclave3D enclave={enclave} color={color} hexSize={64} ghost />
            </svg>
            <span className="enclave-text">
              <strong>{ENCLAVES[enclave].name}</strong>
              <span>{ENCLAVES[enclave].effect}</span>
              <small>{describeSite(state, vertexId, enclave)}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
