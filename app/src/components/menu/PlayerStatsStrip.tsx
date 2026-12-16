import { useState } from 'react';
import { getCaptainDef } from '../../core/captains.ts';
import { getFavouriteCaptain, readPlayerRecord } from '../../utils/playerStats.ts';
import { CaptainEmblem } from '../CaptainEmblem.tsx';

/** Local record of finished matches. The menu remounts after each one, so it stays fresh. */
export function PlayerStatsStrip() {
  const [record] = useState(readPlayerRecord);
  const favourite = getFavouriteCaptain(record);

  if (record.played === 0) {
    return <p className="player-stats is-empty">Termina una partida para estrenar tu registro.</p>;
  }

  return (
    <dl className="player-stats" aria-label="Tu registro">
      <div>
        <dt>Partidas</dt>
        <dd>{record.played}</dd>
      </div>
      <div>
        <dt>Victorias</dt>
        <dd>{record.wins}</dd>
      </div>
      {favourite && (
        <div>
          <dt>Más usado</dt>
          <dd className="player-stats-captain">
            <CaptainEmblem captainId={favourite} size={20} />
            {getCaptainDef(favourite).name.replace(/^(La|El) /, '')}
          </dd>
        </div>
      )}
    </dl>
  );
}
