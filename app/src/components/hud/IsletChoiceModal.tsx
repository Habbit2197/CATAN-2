import type { PlayerState, ResourceType } from '../../core/types.ts';
import { ResourceIcon } from '../ResourceIcon.tsx';
import { RESOURCE_META, RESOURCE_ORDER } from '../resourceMeta.ts';

/** Collects from an Islote de Obsidiana: one tap per resource owed. */
export function IsletChoiceModal({
  player,
  owed,
  onChoose,
}: {
  readonly player: PlayerState;
  readonly owed: number;
  readonly onChoose: (resource: ResourceType) => void;
}) {
  return (
    <div className="modal-backdrop">
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="islet-choice-title">
        <div className="modal-header">
          <h2 id="islet-choice-title">Islote de Obsidiana</h2>
        </div>
        <p className="modal-desc" aria-live="polite">
          {player.name}, ha salido el número de tu islote: elige{' '}
          {owed === 1 ? '1 recurso' : `${owed} recursos, uno a uno`}.
        </p>
        <div className="lookout-resources-grid">
          {RESOURCE_ORDER.map((res) => (
            <button
              key={res}
              type="button"
              className="trade-chip is-selected"
              data-islet-choice={res}
              onClick={() => onChoose(res)}
            >
              <ResourceIcon resource={res} size={18} />
              <span>{RESOURCE_META[res].shortLabel}</span>
              <small>Tienes {player.resources[res]}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
