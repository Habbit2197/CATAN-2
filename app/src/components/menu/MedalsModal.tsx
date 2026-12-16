import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { getCaptainDef } from '../../core/captains.ts';
import { ACHIEVEMENTS, getCaptainUnlockedBy } from '../../utils/achievements.ts';
import type { AchievementDef, AchievementId } from '../../utils/achievements.ts';
import {
  cleanName,
  getWornTitle,
  readNavigatorData,
  readNavigatorProfile,
  writeNavigatorProfile,
} from '../../utils/navigatorProfile.ts';
import type { NavigatorProfile } from '../../utils/navigatorProfile.ts';
import {
  summarizeNavigator,
  TIER_LABELS,
  TIERS,
  TITLE_TIER,
  TROPHY_GROUPS,
} from '../../utils/trophies.ts';
import type { NavigatorSummary, TrophyId, TrophyStanding } from '../../utils/trophies.ts';
import { CaptainEmblem } from '../CaptainEmblem.tsx';
import { GameIcon } from '../hud/GameIcons.tsx';
import type { GameIconName } from '../hud/GameIcons.tsx';
import { KharosMark } from './KharosMark.tsx';
import { NavigatorCodePanel } from './NavigatorCodePanel.tsx';

const MEDAL_ICONS: Readonly<Partial<Record<AchievementId, GameIconName>>> = {
  dominion: 'shield',
  swift: 'hourglass',
  no_ports: 'anchor',
  beat_strategist: 'helm',
};

const TROPHY_ICONS: Readonly<Record<TrophyId, GameIconName>> = {
  enclaves: 'citadel',
  trio: 'market',
  summit: 'trophy',
  ships: 'ship',
  four_isles: 'compass',
  islets: 'spark',
  campaign: 'volcano',
  night: 'moon',
  alliance: 'hand',
  fleet: 'corsair',
};

const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
const numberFormat = new Intl.NumberFormat('es');

/** Struck metal disc with a rope edge; dull pewter until it is won. */
function Disc({ children }: { readonly children: ReactNode }) {
  return (
    <span className="medal-disc" aria-hidden="true">
      <svg viewBox="0 0 64 64" className="medal-rim">
        <circle cx="32" cy="32" r="29" className="medal-metal" />
        <circle cx="32" cy="32" r="29" className="medal-rope" />
        <circle cx="32" cy="32" r="23.5" className="medal-groove" />
      </svg>
      {children}
    </span>
  );
}

function Medal({ medal, wonAt }: { readonly medal: AchievementDef; readonly wonAt: number | undefined }) {
  const captainId = getCaptainUnlockedBy(medal.id);
  return (
    <li className={`medal ${wonAt !== undefined ? 'is-won' : ''}`}>
      <Disc>
        {medal.captainId ? (
          <CaptainEmblem captainId={medal.captainId} size={28} />
        ) : (
          <GameIcon name={MEDAL_ICONS[medal.id] ?? 'trophy'} size={25} />
        )}
      </Disc>
      <span>
        <strong>{medal.name}</strong>
        <span className="medal-goal">
          {medal.description}
          {captainId && ` Abre el paso a ${getCaptainDef(captainId).name}.`}
        </span>
        <small>{wonAt !== undefined ? `Conseguida el ${dateFormat.format(wonAt)}` : 'Por conseguir'}</small>
      </span>
    </li>
  );
}

function Trophy({ standing }: { readonly standing: TrophyStanding }) {
  const { trophy, value, tier, tierCount, next, hasTitle } = standing;
  return (
    <li
      className={`medal trophy ${tier ? 'is-won' : ''}`}
      data-trophy={trophy.id}
      data-tier={tier ?? undefined}
    >
      <Disc>
        <GameIcon name={TROPHY_ICONS[trophy.id]} size={25} />
      </Disc>
      <span>
        <span className="trophy-head">
          <strong>{trophy.name}</strong>
          {tier && <em>{TIER_LABELS[tier]}</em>}
        </span>
        <span className="medal-goal">{trophy.describe(next ? next.goal : trophy.goals[3])}</span>
        <span
          className="trophy-bar"
          role="progressbar"
          aria-label={next ? `Progreso hacia ${TIER_LABELS[next.tier]}` : 'Trofeo completo'}
          aria-valuemin={0}
          aria-valuemax={next?.goal ?? value}
          aria-valuenow={value}
        >
          <span style={{ width: `${next ? Math.min(100, (value / next.goal) * 100) : 100}%` }} />
        </span>
        <span className="trophy-foot">
          <small>
            {next
              ? `${numberFormat.format(value)} de ${numberFormat.format(next.goal)} para ${TIER_LABELS[next.tier]}`
              : `Completo: ${numberFormat.format(value)}`}
          </small>
          <span className="trophy-pips" aria-hidden="true">
            {TIERS.map((id, i) => (
              <i key={id} data-tier={i < tierCount ? id : undefined} />
            ))}
          </span>
        </span>
        <small className={hasTitle ? 'trophy-title is-open' : 'trophy-title'}>
          <GameIcon name={hasTitle ? 'check' : 'lock'} size={12} />
          {hasTitle ? `Título «${trophy.title}»` : `${TIER_LABELS[TITLE_TIER]} abre el título «${trophy.title}»`}
        </small>
      </span>
    </li>
  );
}

function ProfileCard({
  profile,
  summary,
  onChange,
}: {
  readonly profile: NavigatorProfile;
  readonly summary: NavigatorSummary;
  readonly onChange: (next: NavigatorProfile) => void;
}) {
  const id = useId();
  const { xp, rank, nextRank } = summary;
  const title = getWornTitle(profile, summary);
  const titles = summary.trophies.filter(({ hasTitle }) => hasTitle);
  const progress = nextRank ? ((xp - rank.minXp) / (nextRank.minXp - rank.minXp)) * 100 : 100;
  return (
    <section className="navigator-card" aria-label="Tu perfil">
      <KharosMark size={78} />
      <div className="navigator-id">
        <input
          type="text"
          value={profile.name}
          placeholder="Tu nombre"
          aria-label="Tu nombre de navegante"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => onChange({ ...profile, name: cleanName(event.target.value) })}
        />
        <p className="navigator-title">{title ?? rank.name}</p>
      </div>
      <div className="navigator-rank">
        <p>
          <strong>{rank.name}</strong>
          <span>
            {numberFormat.format(xp)} XP
            {nextRank && ` · faltan ${numberFormat.format(nextRank.minXp - xp)} para ${nextRank.name}`}
          </span>
        </p>
        <span
          className="trophy-bar"
          role="progressbar"
          aria-label={nextRank ? `Progreso hacia ${nextRank.name}` : 'Rango máximo'}
          aria-valuemin={rank.minXp}
          aria-valuemax={nextRank?.minXp ?? xp}
          aria-valuenow={xp}
        >
          <span style={{ width: `${progress}%` }} />
        </span>
      </div>
      <div className="navigator-title-field">
        <label htmlFor={id}>Título bajo tu nombre</label>
        <select
          id={id}
          value={title ? (profile.titleId ?? '') : ''}
          disabled={titles.length === 0}
          onChange={(event) =>
            onChange({
              ...profile,
              titleId: titles.find(({ trophy }) => trophy.id === event.target.value)?.trophy.id ?? null,
            })
          }
        >
          <option value="">{titles.length === 0 ? 'Gana un trofeo de Plata para el primero' : 'Solo el rango'}</option>
          {titles.map(({ trophy }) => (
            <option key={trophy.id} value={trophy.id}>
              {trophy.title}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}

/** «La Vitrina del Navegante»: profile, trophies, medals and the code to take them elsewhere. */
export function MedalsModal({ onClose }: { readonly onClose: () => void }) {
  const [data, setData] = useState(readNavigatorData);
  const [profile, setProfile] = useState(readNavigatorProfile);
  const summary = summarizeNavigator(data);
  const { medals } = data;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="brass-panel guide-modal trophy-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="trophies-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="panel-head">
          <h2 id="trophies-title">Vitrina del Navegante</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar vitrina" autoFocus>
            <GameIcon name="close" size={18} />
          </button>
        </header>
        <div className="guide-body">
          <ProfileCard
            profile={profile}
            summary={summary}
            onChange={(next) => {
              setProfile(next);
              writeNavigatorProfile(next);
            }}
          />
          {TROPHY_GROUPS.map((group) => (
            <section key={group.id} aria-labelledby={`trophies-${group.id}`}>
              <h3 id={`trophies-${group.id}`}>{group.name}</h3>
              <ul className="medal-list">
                {summary.trophies
                  .filter(({ trophy }) => trophy.group === group.id)
                  .map((standing) => (
                    <Trophy key={standing.trophy.id} standing={standing} />
                  ))}
              </ul>
            </section>
          ))}
          <section aria-labelledby="medals-title">
            <h3 id="medals-title">
              Medallas náuticas · {Object.keys(medals).length} de {ACHIEVEMENTS.length}
            </h3>
            <ul className="medal-list">
              {ACHIEVEMENTS.map((medal) => (
                <Medal key={medal.id} medal={medal} wonAt={medals[medal.id]} />
              ))}
            </ul>
          </section>
          <p className="medal-note">
            Cuentan las partidas terminadas contra la IA, en la Campaña y en Online. Se guardan en este dispositivo.
          </p>
          <NavigatorCodePanel
            onImported={() => {
              setData(readNavigatorData());
              setProfile(readNavigatorProfile());
            }}
          />
        </div>
      </div>
    </div>
  );
}
