import { useState } from 'react';
import { getCaptainDef } from '../../core/captains.ts';
import { ACHIEVEMENTS, readUnlockedAchievements } from '../../utils/achievements.ts';
import { getFavouriteCaptain, readPlayerRecord } from '../../utils/playerStats.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { CaptainEmblem } from '../CaptainEmblem.tsx';
import { GameIcon } from '../hud/GameIcons.tsx';

/** Local record of finished matches. The menu remounts after each one, so it stays fresh. */
export function PlayerStatsStrip({ onOpenMedals }: { readonly onOpenMedals: () => void }) {
  const [medalCount] = useState(() => Object.keys(readUnlockedAchievements()).length);
  const [record] = useState(readPlayerRecord);
  const favourite = getFavouriteCaptain(record);

  const medals = (
    <button
      type="button"
      className="medals-btn"
      onClick={() => {
        playUiTap();
        onOpenMedals();
      }}
    >
      <GameIcon name="trophy" size={17} />
      Medallas {medalCount} de {ACHIEVEMENTS.length}
    </button>
  );

  if (record.played === 0) {
    return (
      <>
        <p className="player-stats is-empty">Termina una partida para estrenar tu registro.</p>
        {medals}
      </>
    );
  }

  return (
    <>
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
      {medals}
    </>
  );
}
