import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { CAPTAIN_ORDER, CAPTAINS } from '../../core/captains.ts';
import {
  BANK_TRADE_RATIO,
  CITY_COST,
  DISCARD_HAND_LIMIT,
  LARGEST_ARMY_BONUS_VP,
  LARGEST_ARMY_MIN_KNIGHTS,
  LONGEST_ROAD_BONUS_VP,
  LONGEST_ROAD_MIN_LENGTH,
  MANEUVER_COST,
  MAX_CITIES_PER_PLAYER,
  MAX_ROADS_PER_PLAYER,
  MAX_SETTLEMENTS_PER_PLAYER,
  MAX_SHIPS_PER_PLAYER,
  ROAD_COST,
  SETTLEMENT_COST,
  SHIP_COST,
  TIDE_TRADE_COST,
} from '../../core/gameEngine.ts';
import type { ResourceCost } from '../../core/gameEngine.ts';
import { GRAND_FLEET_MIN_PLAYERS, SPECIAL_BUILD_SECONDS, VICTORY_TARGETS } from '../../core/gameOptions.ts';
import { ENCLAVE_TYPES, ENCLAVES, TIDE_CYCLE, TIDE_TURNS, TIDES } from '../../core/obsidianRules.ts';
import { getAllianceTarget } from '../../core/teams.ts';
import type { ResourceType } from '../../core/types.ts';
import { getMissingMedal } from '../../utils/achievements.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { CaptainEmblem } from '../CaptainEmblem.tsx';
import { GameIcon } from '../hud/GameIcons.tsx';
import type { GameIconName } from '../hud/GameIcons.tsx';
import { TIDE_ICONS } from '../hud/tideIcons.ts';
import { ResourceIcon } from '../ResourceIcon.tsx';
import { RESOURCE_META } from '../resourceMeta.ts';

type GuideTab = 'goal' | 'turn' | 'obsidian' | 'costs' | 'corsair' | 'captains';

const TABS: readonly { readonly id: GuideTab; readonly label: string; readonly icon: GameIconName }[] = [
  { id: 'goal', label: 'Meta', icon: 'trophy' },
  { id: 'turn', label: 'Turno', icon: 'dice' },
  { id: 'obsidian', label: 'Enclaves', icon: 'waves' },
  { id: 'costs', label: 'Costes', icon: 'port' },
  { id: 'corsair', label: 'Corsario', icon: 'corsair' },
  { id: 'captains', label: 'Capitanes', icon: 'helm' },
];

function Row({
  icon,
  title,
  aside,
  children,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly aside?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <li className="guide-row">
      <span className="guide-row-icon">{icon}</span>
      <div>
        <strong>{title}</strong>
        {children && <p>{children}</p>}
      </div>
      {aside && <span className="guide-row-aside">{aside}</span>}
    </li>
  );
}

function Cost({ cost }: { readonly cost: ResourceCost }) {
  return (
    <span className="guide-cost">
      {(Object.keys(cost) as ResourceType[]).map((res) => (
        <span key={res} title={RESOURCE_META[res].label}>
          {cost[res]}
          <ResourceIcon resource={res} size={16} />
        </span>
      ))}
    </span>
  );
}

function GuideContent({ tab }: { readonly tab: GuideTab }) {
  switch (tab) {
    case 'goal':
      return (
        <>
          <p>
            Gana quien antes alcance los Puntos de Victoria pactados: {VICTORY_TARGETS.join(', ')}.
          </p>
          <ul>
            <Row icon={<GameIcon name="port" size={18} />} title="Puerto" aside="1 PV" />
            <Row icon={<GameIcon name="citadel" size={18} />} title="Ciudadela" aside="2 PV" />
            <Row icon={<GameIcon name="road" size={18} />} title="Gran Ruta Comercial" aside={`+${LONGEST_ROAD_BONUS_VP} PV`}>
              La ruta continua más larga, de {LONGEST_ROAD_MIN_LENGTH} tramos o más.
            </Row>
            <Row icon={<GameIcon name="shield" size={18} />} title="Mayor Ejército" aside={`+${LARGEST_ARMY_BONUS_VP} PV`}>
              Quien más Vigías ha jugado, con {LARGEST_ARMY_MIN_KNIGHTS} como mínimo.
            </Row>
            <Row icon={<GameIcon name="compass" size={18} />} title="Gran Expedición" aside="+1 PV">
              Carta de maniobra secreta.
            </Row>
          </ul>
        </>
      );
    case 'turn':
      return (
        <>
          <ol>
            <Row icon="1" title="Tira los dados">
              Las islas con ese número dan 1 recurso por puerto y 2 por ciudadela. Si no recibes nada,
              ganas 1 Ficha de Marea (salvo con un 7).
            </Row>
            <Row icon="2" title="Comercia">
              Haz ofertas a tus rivales o cambia con la banca a {BANK_TRADE_RATIO}:1. Los puertos
              comerciales lo mejoran a 3:1 o 2:1, y {TIDE_TRADE_COST} Fichas de Marea valen 1 recurso.
            </Row>
            <Row icon="3" title="Construye">
              Toca un punto del tablero y confirma. Entre dos puertos debe quedar al menos un vértice libre.
            </Row>
            <Row icon="4" title="Termina el turno">
              Puedes comerciar y construir en cualquier orden antes de ceder el timón.
            </Row>
          </ol>
          <ul>
            <Row icon={<GameIcon name="helm" size={18} />} title={`Gran Flota: ${GRAND_FLEET_MIN_PLAYERS} o 6 navegantes`}>
              Tras cada turno llega la Construcción Especial: por orden, los demás pueden construir o
              comprar cartas, pero no comerciar ni jugarlas. Quien no puede pagar nada se salta, y online hay{' '}
              {SPECIAL_BUILD_SECONDS} s por navegante. La victoria solo se reclama en el turno propio.
            </Row>
            <Row icon={<GameIcon name="shield" size={18} />} title="Alianzas: 2 contra 2 o 3 contra 3">
              Los equipos se turnan y suman sus puntos: gana el primero en llegar a{' '}
              {getAllianceTarget(4)} PV con 4 navegantes o a {getAllianceTarget(6)} PV con 6. En tu turno
              puedes ceder cartas a un aliado, o pedírselas, sin nada a cambio. Entre aliados no hay robos
              ni Monopolio, y sus puertos no cortan tus rutas.
            </Row>
            <Row icon={<GameIcon name="ship" size={18} />} title="Rutas y Corsarios: navíos">
              Con esta expansión todos empiezan en las islas principales. Los navíos van por aristas de
              agua y salen de un puerto o de otro navío tuyo; donde tocan tierra puedes fundar. Cuentan
              para la Gran Ruta, que solo pasa de ruta a navío por un puerto o ciudadela tuyos.
            </Row>
            <Row icon={<GameIcon name="hand" size={18} />} title="Rutas y Corsarios: Islotes de Obsidiana">
              Hay dos, en las islas exteriores. Cuando sale su número, cada puerto o ciudadela que los
              toca da 1 recurso a elección de su dueño.
            </Row>
          </ul>
        </>
      );
    case 'obsidian':
      return (
        <>
          <p>
            En el estilo «Islas de Obsidiana», al mejorar un puerto eliges qué será tu ciudadela. Las tres
            valen 2 PV, producen el doble y cuestan lo mismo.
          </p>
          <ul>
            {ENCLAVE_TYPES.map((id) => (
              <Row key={id} icon={<GameIcon name={id} size={18} />} title={ENCLAVES[id].name}>
                {ENCLAVES[id].effect}
              </Row>
            ))}
          </ul>
          <p>La marea cambia cada {TIDE_TURNS} turnos, contando los de todos, siempre en este orden:</p>
          <ul>
            {TIDE_CYCLE.map((id) => (
              <Row key={id} icon={<GameIcon name={TIDE_ICONS[id]} size={18} />} title={TIDES[id].name}>
                {TIDES[id].effect}
              </Row>
            ))}
          </ul>
          <p>«Travesía Clásica» se juega sin enclaves ni mareas.</p>
        </>
      );
    case 'costs':
      return (
        <ul>
          <Row icon={<GameIcon name="road" size={18} />} title="Ruta" aside={<Cost cost={ROAD_COST} />}>
            Hasta {MAX_ROADS_PER_PLAYER} por navegante.
          </Row>
          <Row icon={<GameIcon name="ship" size={18} />} title="Navío" aside={<Cost cost={SHIP_COST} />}>
            Hasta {MAX_SHIPS_PER_PLAYER}. Solo en «Rutas y Corsarios».
          </Row>
          <Row icon={<GameIcon name="port" size={18} />} title="Puerto" aside={<Cost cost={SETTLEMENT_COST} />}>
            Hasta {MAX_SETTLEMENTS_PER_PLAYER}, junto a tus rutas.
          </Row>
          <Row icon={<GameIcon name="citadel" size={18} />} title="Ciudadela" aside={<Cost cost={CITY_COST} />}>
            Hasta {MAX_CITIES_PER_PLAYER}. Mejora un puerto tuyo.
          </Row>
          <Row icon={<GameIcon name="card" size={18} />} title="Maniobra" aside={<Cost cost={MANEUVER_COST} />}>
            Una por turno, y nunca en el que la compras (salvo El Astrónomo).
          </Row>
          <li className="guide-legend">
            {(Object.keys(RESOURCE_META) as ResourceType[]).map((res) => (
              <span key={res}>
                <ResourceIcon resource={res} size={14} /> {RESOURCE_META[res].label}
              </span>
            ))}
          </li>
        </ul>
      );
    case 'corsair':
      return (
        <>
          <p>Al salir un 7 nadie produce y el Corsario entra en escena.</p>
          <ol>
            <Row icon="1" title="Descarte">
              Quien tenga más de {DISCARD_HAND_LIMIT} cartas pierde la mitad, redondeando hacia abajo.
            </Row>
            <Row icon="2" title="Bloqueo">
              Quien tiró mueve al Corsario. La isla que ocupa deja de producir.
            </Row>
            <Row icon="3" title="Abordaje">
              Roba 1 carta al azar a un rival con puerto o ciudadela en esa isla.
            </Row>
          </ol>
          <p>La carta de Vigía también mueve al Corsario, incluso antes de tirar los dados.</p>
          <p>
            En «Rutas y Corsarios» puedes mover en su lugar el Buque Corsario: nadie bota navíos en los
            bordes de sus aguas, y robas 1 carta a un rival que tenga un navío en ellos.
          </p>
        </>
      );
    case 'captains':
      return (
        <ul>
          {CAPTAIN_ORDER.map((id) => {
            const medal = getMissingMedal(id, {});
            return (
              <Row
                key={id}
                icon={<CaptainEmblem captainId={id} size={22} />}
                title={CAPTAINS[id].name}
              >
                {CAPTAINS[id].description}
                {medal && ` Se desbloquea con la medalla «${medal.name}».`}
              </Row>
            );
          })}
        </ul>
      );
  }
}

export function HowToPlayModal({
  onClose,
  onStartGuided,
}: {
  readonly onClose: () => void;
  readonly onStartGuided: () => void;
}) {
  const [tab, setTab] = useState<GuideTab>('goal');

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
        className="brass-panel guide-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="panel-head">
          <h2 id="guide-title">Cómo jugar</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar guía" autoFocus>
            <GameIcon name="close" size={18} />
          </button>
        </header>
        <div className="guide-tabs" role="tablist" aria-label="Secciones de la guía">
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`guide-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls="guide-panel"
              className={`guide-tab ${tab === t.id ? 'is-active' : ''}`}
              onClick={() => {
                playUiTap();
                setTab(t.id);
              }}
            >
              <GameIcon name={t.icon} size={18} />
              {t.label}
            </button>
          ))}
        </div>
        <div id="guide-panel" className="guide-body" role="tabpanel" aria-labelledby={`guide-tab-${tab}`}>
          <GuideContent tab={tab} />
        </div>
        <footer className="panel-foot">
          <button type="button" className="primary-cta-btn cta-roll" onClick={onStartGuided}>
            Partida guiada
          </button>
        </footer>
      </div>
    </div>
  );
}
