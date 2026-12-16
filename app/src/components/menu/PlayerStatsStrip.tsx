import { useState } from 'react';
import { getCaptainDef } from '../../core/captains.ts';
import { getWornTitle, readNavigatorData, readNavigatorProfile } from '../../utils/navigatorProfile.ts';
import { getFavouriteCaptain } from '../../utils/playerStats.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { summarizeNavigator, TIERS } from '../../utils/trophies.ts';
import { CaptainEmblem } from '../CaptainEmblem.tsx';
import { GameIcon } from '../hud/GameIcons.tsx';

/**
 * Who sails on this device, and the way into their trophies. The menu remounts after each
 * match, and the trophies remount it on closing, so it stays fresh.
 */
export function PlayerStatsStrip({ onOpenTrophies }: { readonly onOpenTrophies: () => void }) {
  const [profile] = useState(readNavigatorProfile);
  const [data] = useState(readNavigatorData);
  const summary = summarizeNavigator(data);
  const { record } = data;
  const favourite = getFavouriteCaptain(record);
  const title = getWornTitle(profile, summary);

  return (
    <>
      <button
        type="button"
        className="navigator-btn"
        onClick={() => {
          playUiTap();
          onOpenTrophies();
        }}
      >
        <GameIcon name="trophy" size={24} />
        <span>
          <strong>{profile.name || 'Vitrina del Navegante'}</strong>
          <small>{title ? `${title} · ${summary.rank.name}` : summary.rank.name}</small>
        </span>
        <span className="navigator-tally">
          <strong>
            {summary.tierTotal}/{summary.trophies.length * TIERS.length}
          </strong>
          <small>trofeos</small>
        </span>
      </button>
      {record.played === 0 ? (
        <p className="player-stats is-empty">Termina una partida para estrenar tu registro.</p>
      ) : (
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
      )}
    </>
  );
}
